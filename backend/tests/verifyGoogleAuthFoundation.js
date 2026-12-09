import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import app from '../server.js';
import User from '../models/User.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';
import { connectTestDb, disconnectTestDb } from './testDbHelper.js';
import {
  GoogleAuthVerificationError,
  verifyGoogleIdToken,
} from '../services/googleAuthService.js';
import { buildUserAuthBackfillUpdate } from '../scripts/backfillUserAuthFields.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function startEphemeralServer(expressApp) {
  return new Promise((resolve) => {
    const server = expressApp.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function createMockGoogleClient(payloadOrError) {
  return {
    async verifyIdToken() {
      if (payloadOrError instanceof Error) {
        throw payloadOrError;
      }
      return {
        getPayload: () => payloadOrError,
      };
    },
  };
}

async function expectVerificationError(fn, expectedCode, expectedStatus, label) {
  try {
    await fn();
    assert(false, `${label} (expected error ${expectedCode}, but succeeded)`);
  } catch (err) {
    const matches =
      err instanceof GoogleAuthVerificationError &&
      err.code === expectedCode &&
      err.statusCode === expectedStatus;
    assert(matches, `${label} (got ${err?.code || err?.message}, HTTP ${err?.statusCode})`);
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   FinTrack Google Auth Phase 1 Verification Suite    ');
  console.log('   (Schema, Verification Service, Auth & Sanitization) ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_google_phase1';
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';

  const prefix = `g_p1_${Date.now()}`;
  const createdUserIds = [];
  const createdEmails = [];
  let server;

  try {
    assert(
      dbName.toLowerCase().includes('test'),
      `Test DB ("${dbName}") is strictly isolated from production`
    );

    // Ensure schema indexes (specifically partial unique index on googleId) exist in test DB
    await User.syncIndexes();
    const indexes = await User.collection.indexes();
    const googleIdIndex = indexes.find((idx) => idx.key && idx.key.googleId === 1);
    assert(
      Boolean(googleIdIndex) &&
        googleIdIndex.unique === true &&
        googleIdIndex.partialFilterExpression?.googleId?.$type === 'string' &&
        !googleIdIndex.sparse,
      'User collection enforces partial unique index on googleId ($type: "string", non-sparse)'
    );

    const { server: httpServer, baseUrl } = await startEphemeralServer(app);
    server = httpServer;

    // ── 1. Google Verification Service Security Checks (Mocked Client) ───────
    console.log('\n[1/7] Testing googleAuthService Token & Config Security...');
    {
      const mockClientId = 'mock-client-id.apps.googleusercontent.com';
      const futureExpSec = Math.floor(Date.now() / 1000) + 3600;
      const pastExpSec = Math.floor(Date.now() / 1000) - 60;

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('dummy.token.value', {
            client: createMockGoogleClient({
              aud: mockClientId,
              iss: 'https://accounts.google.com',
              exp: futureExpSec,
              sub: 'sub-1',
              email: 'user@example.com',
              email_verified: true,
            }),
            env: {},
          }),
        'GOOGLE_AUTH_NOT_CONFIGURED',
        503,
        'Fails securely with HTTP 503 when GOOGLE_CLIENT_ID is missing'
      );

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('   ', {
            client: createMockGoogleClient({}),
            clientId: mockClientId,
          }),
        'INVALID_GOOGLE_TOKEN',
        401,
        'Rejects empty Google ID token'
      );

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('invalid.signature.token', {
            client: createMockGoogleClient(new Error('Wrong number of segments in token')),
            clientId: mockClientId,
          }),
        'INVALID_GOOGLE_TOKEN',
        401,
        'Rejects invalid signature / malformed token without leaking raw details'
      );

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('wrong.aud.token', {
            client: createMockGoogleClient({
              aud: 'attacker-client-id.apps.googleusercontent.com',
              iss: 'https://accounts.google.com',
              exp: futureExpSec,
              sub: 'sub-2',
              email: 'user@example.com',
              email_verified: true,
            }),
            clientId: mockClientId,
          }),
        'GOOGLE_AUDIENCE_MISMATCH',
        401,
        'Rejects Google ID token with mismatched audience (aud)'
      );

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('bad.iss.token', {
            client: createMockGoogleClient({
              aud: mockClientId,
              iss: 'https://evil-issuer.example.com',
              exp: futureExpSec,
              sub: 'sub-3',
              email: 'user@example.com',
              email_verified: true,
            }),
            clientId: mockClientId,
          }),
        'GOOGLE_INVALID_ISSUER',
        401,
        'Rejects untrusted Google token issuer (iss)'
      );

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('expired.token', {
            client: createMockGoogleClient({
              aud: mockClientId,
              iss: 'https://accounts.google.com',
              exp: pastExpSec,
              sub: 'sub-4',
              email: 'user@example.com',
              email_verified: true,
            }),
            clientId: mockClientId,
          }),
        'GOOGLE_TOKEN_EXPIRED',
        401,
        'Rejects expired Google ID token'
      );

      await expectVerificationError(
        () =>
          verifyGoogleIdToken('unverified.email.token', {
            client: createMockGoogleClient({
              aud: mockClientId,
              iss: 'https://accounts.google.com',
              exp: futureExpSec,
              sub: 'sub-5',
              email: 'unverified@example.com',
              email_verified: false,
            }),
            clientId: mockClientId,
          }),
        'GOOGLE_EMAIL_NOT_VERIFIED',
        401,
        'Rejects Google account where email_verified !== true'
      );

      const verifiedProfile = await verifyGoogleIdToken('valid.google.token', {
        client: createMockGoogleClient({
          aud: mockClientId,
          iss: 'accounts.google.com',
          exp: futureExpSec,
          sub: '  google-sub-999  ',
          email: '  Jane.Doe@Gmail.COM ',
          email_verified: true,
          name: '  Jane Doe ',
          picture: 'javascript:alert(1)',
        }),
        clientId: mockClientId,
      });

      assert(
        verifiedProfile.googleId === 'google-sub-999' &&
          verifiedProfile.email === 'jane.doe@gmail.com' &&
          verifiedProfile.emailVerified === true &&
          verifiedProfile.name === 'Jane Doe' &&
          verifiedProfile.avatarUrl === null,
        'Extracts normalized verified profile and strips non-HTTPS avatar URLs'
      );
    }

    // ── 2. Existing Legacy Users Without New Fields ──────────────────────────
    console.log('\n[2/7] Testing Backward Compatibility for Legacy Users...');
    let legacyUserId;
    const legacyEmail = `${prefix}_legacy@example.com`;
    const legacyEmail2 = `${prefix}_legacy2@example.com`;
    createdEmails.push(legacyEmail, legacyEmail2);

    {
      const legacyPasswordHash = await bcrypt.hash('LegacyPass123!', 10);
      const insert1 = await User.collection.insertOne({
        name: 'Legacy One',
        email: legacyEmail,
        password: legacyPasswordHash,
        role: 'user',
        status: 'active',
        tokenVersion: 0,
        lastLoginAt: null,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      legacyUserId = insert1.insertedId;
      createdUserIds.push(legacyUserId);

      // Second legacy user without googleId must NOT trigger duplicate key error
      const insert2 = await User.collection.insertOne({
        name: 'Legacy Two',
        email: legacyEmail2,
        password: legacyPasswordHash,
        role: 'user',
        status: 'active',
        tokenVersion: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      createdUserIds.push(insert2.insertedId);
      assert(
        Boolean(insert2.insertedId),
        'Multiple legacy users without googleId coexist cleanly with partial unique index'
      );

      // Dry-run backfill computation check BEFORE login mutates/saves the legacy document
      const rawLegacyDoc = await User.collection.findOne({ _id: legacyUserId });
      const backfillUpdate = buildUserAuthBackfillUpdate(rawLegacyDoc);
      assert(
        Array.isArray(backfillUpdate.$set?.authProviders) &&
          backfillUpdate.$set.authProviders[0] === 'local' &&
          backfillUpdate.$set?.hasPassword === true &&
          backfillUpdate.$set?.emailVerified === false &&
          !('googleId' in rawLegacyDoc),
        'Backfill helper computes non-destructive metadata defaults for legacy docs'
      );

      // Legacy user login & /api/auth/me compatibility
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: legacyEmail, password: 'LegacyPass123!' }),
      });
      const loginBody = await loginRes.json();

      assert(loginRes.status === 200 && Boolean(loginBody.token), 'Legacy user logs in successfully');
      assert(
        Array.isArray(loginBody.user?.authProviders) &&
          loginBody.user.authProviders.length === 1 &&
          loginBody.user.authProviders[0] === 'local' &&
          loginBody.user.hasPassword === true &&
          loginBody.user.googleLinked === false,
        'Legacy user without new DB fields resolves to authProviders=["local"] & hasPassword=true'
      );

      const postLoginRawDoc = await User.collection.findOne({ _id: legacyUserId });
      assert(
        !Object.prototype.hasOwnProperty.call(postLoginRawDoc, 'googleId'),
        'Legacy user retains absent googleId field after login save'
      );

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${loginBody.token}` },
      });
      const meBody = await meRes.json();
      assert(
        meRes.status === 200 &&
          meBody.user?.email === legacyEmail &&
          meBody.user?.password === undefined &&
          meBody.user?.googleId === undefined &&
          meBody.user?.resetPasswordToken === undefined,
        '/api/auth/me works for legacy user and strips sensitive auth fields'
      );
    }

    // ── 3. New Local Registration Defaults & Regression ──────────────────────
    console.log('\n[3/7] Testing New Local User Defaults (/api/auth/register)...');
    const regEmail = `${prefix}_localreg@example.com`;
    createdEmails.push(regEmail);
    {
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Local Registered User',
          email: regEmail,
          password: 'Password123!',
          role: 'superadmin',
          googleId: 'forged-google-id',
          emailVerified: true,
        }),
      });
      const regBody = await regRes.json();
      assert(regRes.status === 201 && Boolean(regBody.token), 'New local registration returns HTTP 201');
      if (regBody.user?.id) createdUserIds.push(regBody.user.id);

      const savedLocal = await User.findOne({ email: regEmail }).lean();
      assert(
        savedLocal.role === 'user' &&
          savedLocal.status === 'active' &&
          Array.isArray(savedLocal.authProviders) &&
          savedLocal.authProviders.length === 1 &&
          savedLocal.authProviders[0] === 'local' &&
          savedLocal.hasPassword === true &&
          savedLocal.emailVerified === false &&
          savedLocal.googleId === undefined,
        'New local registration sets safe defaults and ignores forged body fields (role/googleId/emailVerified)'
      );
    }

    // ── 4. Google-Only User Without Password & Duplicate googleId Rejection ──
    console.log('\n[4/7] Testing Google-Only User Schema & Duplicate Google ID Rejection...');
    const googleOnlyEmail = `${prefix}_googleonly@example.com`;
    const duplicateGoogleEmail = `${prefix}_googledup@example.com`;
    const sharedGoogleSub = `${prefix}_sub_12345`;
    createdEmails.push(googleOnlyEmail, duplicateGoogleEmail);

    let googleOnlyUser;
    {
      googleOnlyUser = await User.create({
        name: 'Google Only User',
        email: googleOnlyEmail,
        googleId: sharedGoogleSub,
        googleEmail: googleOnlyEmail,
        authProviders: ['google'],
        emailVerified: true,
        avatarUrl: 'https://lh3.googleusercontent.com/a/example',
      });
      createdUserIds.push(googleOnlyUser._id);

      assert(
        googleOnlyUser.hasPassword === false &&
          googleOnlyUser.password === undefined &&
          googleOnlyUser.authProviders.length === 1 &&
          googleOnlyUser.authProviders[0] === 'google',
        'Google-only user persists cleanly without password and defaults hasPassword=false'
      );

      // Attempt to save another user with the same googleId -> must throw E11000
      let dupError = null;
      try {
        const dup = await User.create({
          name: 'Duplicate Google User',
          email: duplicateGoogleEmail,
          googleId: sharedGoogleSub,
          googleEmail: duplicateGoogleEmail,
          authProviders: ['google'],
          emailVerified: true,
        });
        createdUserIds.push(dup._id);
      } catch (err) {
        dupError = err;
      }

      assert(
        dupError !== null && dupError.code === 11000,
        'Partial unique index rejects duplicate googleId across distinct accounts (E11000)'
      );
    }

    // ── 5. Password Login Guard Against Google-Only Account ──────────────────
    console.log('\n[5/7] Testing Password Login Guard for Google-Only Account...');
    {
      const gLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: googleOnlyEmail, password: 'AttemptedPassword123!' }),
      });
      const gLoginBody = await gLoginRes.json();

      assert(
        gLoginRes.status === 401 && !gLoginBody.token,
        'Password login on Google-only account returns HTTP 401 cleanly (no bcrypt crash / HTTP 500)'
      );

      const failHistory = await LoginHistory.findOne({
        user: googleOnlyUser._id,
        status: 'failed',
      }).lean();
      assert(Boolean(failHistory), 'Failed password attempt against Google-only account is logged');
    }

    // ── 6. Admin Response Sanitization Check ─────────────────────────────────
    console.log('\n[6/7] Testing Admin User Directory & Dossier Sanitization...');
    let superAdminUser;
    const superAdminEmail = `${prefix}_super@example.com`;
    createdEmails.push(superAdminEmail);
    {
      const adminHash = await bcrypt.hash('SuperAdminPass1!', 10);
      superAdminUser = await User.create({
        name: 'Audit Super Admin',
        email: superAdminEmail,
        password: adminHash,
        role: 'superadmin',
        status: 'active',
        tokenVersion: 0,
      });
      createdUserIds.push(superAdminUser._id);

      // Attach a synthetic reset token hash on googleOnlyUser temporarily to assert admin sanitization
      await User.findByIdAndUpdate(googleOnlyUser._id, {
        $set: {
          resetPasswordToken: crypto.createHash('sha256').update('secret-reset-raw').digest('hex'),
          resetPasswordExpires: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      const superJwt = jwt.sign(
        { id: superAdminUser._id, role: 'superadmin', tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h' }
      );

      const listRes = await fetch(
        `${baseUrl}/api/admin/users?search=${encodeURIComponent(prefix)}&limit=50`,
        { headers: { Authorization: `Bearer ${superJwt}` } }
      );
      const listBody = await listRes.json();
      const listedGoogleUser = listBody.users?.find(
        (u) => u._id.toString() === googleOnlyUser._id.toString()
      );

      assert(
        listRes.status === 200 &&
          Boolean(listedGoogleUser) &&
          listedGoogleUser.googleId === undefined &&
          listedGoogleUser.password === undefined &&
          listedGoogleUser.resetPasswordToken === undefined &&
          listedGoogleUser.resetPasswordExpires === undefined &&
          listedGoogleUser.googleLinked === true &&
          listedGoogleUser.hasPassword === false,
        'GET /api/admin/users exposes safe auth metadata while stripping googleId, password, and reset tokens'
      );

      const dossierRes = await fetch(`${baseUrl}/api/admin/users/${googleOnlyUser._id}`, {
        headers: { Authorization: `Bearer ${superJwt}` },
      });
      const dossierBody = await dossierRes.json();

      assert(
        dossierRes.status === 200 &&
          dossierBody.user?.googleId === undefined &&
          dossierBody.user?.password === undefined &&
          dossierBody.user?.resetPasswordToken === undefined &&
          dossierBody.user?.resetPasswordExpires === undefined &&
          dossierBody.user?.googleLinked === true &&
          dossierBody.user?.hasPassword === false,
        'GET /api/admin/users/:id exposes safe dossier metadata while stripping sensitive auth fields'
      );
    }

    // ── 7. Password Reset Completion Updates Google-Only User Providers ──────
    console.log('\n[7/7] Testing Password Reset Provider Compatibility on Google-Only Account...');
    {
      const rawResetToken = 'google-only-reset-token-123';
      const hashedResetToken = crypto.createHash('sha256').update(rawResetToken).digest('hex');

      await User.findByIdAndUpdate(googleOnlyUser._id, {
        $set: {
          resetPasswordToken: hashedResetToken,
          resetPasswordExpires: new Date(Date.now() + 10 * 60 * 1000),
        },
      });

      const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawResetToken,
          newPassword: 'StrongLocalPassword1',
        }),
      });
      assert(resetRes.status === 200, 'Google-only user can complete one-time password reset');

      const postReset = await User.findById(googleOnlyUser._id).lean();
      assert(
        postReset.hasPassword === true &&
          postReset.authProviders.includes('google') &&
          postReset.authProviders.includes('local') &&
          postReset.tokenVersion === 1,
        'Password reset adds "local" to authProviders, sets hasPassword=true, and increments tokenVersion'
      );

      const localLoginAfterReset = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: googleOnlyEmail,
          password: 'StrongLocalPassword1',
        }),
      });
      assert(
        localLoginAfterReset.status === 200,
        'Previously Google-only user can sign in with local password after password reset'
      );
    }
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }

    if (mongoose.connection.readyState === 1 && createdUserIds.length > 0) {
      await LoginHistory.deleteMany({
        $or: [{ user: { $in: createdUserIds } }, { email: { $in: createdEmails } }],
      });
      await AuditLog.deleteMany({
        $or: [{ admin: { $in: createdUserIds } }, { targetUser: { $in: createdUserIds } }],
      });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }

    await disconnectTestDb();
  }

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Google Auth Phase 1 test suite error:', err);
  process.exit(1);
});
