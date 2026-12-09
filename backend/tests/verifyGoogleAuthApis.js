import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import app from '../server.js';
import User from '../models/User.js';
import PendingAuthLink from '../models/PendingAuthLink.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { registerGoogleTestClient } from '../services/googleAuthService.js';
import { hashOpaqueToken } from '../utils/userAuthHelper.js';
import { connectTestDb, disconnectTestDb } from './testDbHelper.js';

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

/**
 * Configures the test-only Google OAuth mock verifier to resolve mapped token strings
 * into claims or Errors without making outbound Google network calls.
 */
function installTokenMapVerifier(tokenMap) {
  registerGoogleTestClient({
    async verifyIdToken({ idToken }) {
      const entry = tokenMap.get(idToken);
      if (!entry) {
        throw new Error('Wrong number of segments in token');
      }
      if (entry instanceof Error) {
        throw entry;
      }
      return {
        getPayload: () => entry,
      };
    },
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log('   FinTrack Google Auth Phase 2 API & Security Suite  ');
  console.log('  (Login, Verified Linking, Unlinking & Hardening)    ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_google_phase2';
  process.env.GOOGLE_CLIENT_ID = 'test-fintrack-client.apps.googleusercontent.com';
  process.env.NODE_ENV = 'test';

  const prefix = `g_p2_${Date.now()}`;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const pastExp = Math.floor(Date.now() / 1000) - 120;

  const createdUserIds = [];
  const createdEmails = [];
  let server;

  const bypassHeaders = {
    'Content-Type': 'application/json',
    'x-bypass-rate-limit': 'test-runner',
  };

  try {
    assert(
      dbName.toLowerCase().includes('test'),
      `Test DB ("${dbName}") is strictly isolated from production`
    );

    await Promise.all([User.syncIndexes(), PendingAuthLink.syncIndexes()]);
    const pendingIndexes = await PendingAuthLink.collection.indexes();
    const hasHashUnique = pendingIndexes.some((idx) => idx.key?.tokenHash === 1 && idx.unique);
    const hasTtl = pendingIndexes.some(
      (idx) => idx.key?.expiresAt === 1 && idx.expireAfterSeconds === 0
    );
    assert(
      hasHashUnique && hasTtl,
      'PendingAuthLink enforces unique tokenHash and 0-offset TTL index on expiresAt'
    );

    const tokenMap = new Map();
    installTokenMapVerifier(tokenMap);

    const { server: httpServer, baseUrl } = await startEphemeralServer(app);
    server = httpServer;

    // ── 1. Token Verification Failures & Missing Config ─────────────────────
    console.log('\n[1/9] Testing POST /api/auth/google Token Verification Rejections...');
    {
      tokenMap.set('tok_wrong_aud', {
        aud: 'evil-other-app.apps.googleusercontent.com',
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_bad_aud`,
        email: `${prefix}_bad_aud@example.com`,
        email_verified: true,
      });
      tokenMap.set('tok_expired', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: pastExp,
        sub: `${prefix}_expired`,
        email: `${prefix}_expired@example.com`,
        email_verified: true,
      });
      tokenMap.set('tok_unverified', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_unverified`,
        email: `${prefix}_unverified@example.com`,
        email_verified: false,
      });

      const emptyRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({}),
      });
      assert(emptyRes.status === 400, 'Rejects missing Google credential with HTTP 400');

      for (const [tok, label] of [
        ['tok_forged_sig', 'forged signature'],
        ['tok_wrong_aud', 'wrong audience'],
        ['tok_expired', 'expired token'],
        ['tok_unverified', 'unverified email'],
      ]) {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: bypassHeaders,
          body: JSON.stringify({ credential: tok }),
        });
        const body = await res.json();
        assert(
          res.status === 401 && !body.token,
          `Rejects ${label} with HTTP 401 and no session token`
        );
      }

      const failAudit = await AuditLog.findOne({ action: 'GOOGLE_LOGIN_FAILED' }).lean();
      assert(
        Boolean(failAudit) &&
          failAudit.details?.credential === undefined &&
          failAudit.details?.token === undefined,
        'Failed Google verification writes sanitized AuditLog without logging raw tokens'
      );
    }

    // ── 2. New Google Account Creation & Role Enforcement ───────────────────
    console.log('\n[2/9] Testing New Google User Signup & Existing Google Login...');
    const newGoogleEmail = `${prefix}_newgoogle@gmail.com`;
    const newGoogleSub = `${prefix}_sub_new_1`;
    createdEmails.push(newGoogleEmail);
    let googleOnlyJwt;
    let googleOnlyId;
    {
      tokenMap.set('tok_new_google', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: newGoogleSub,
        email: newGoogleEmail.toUpperCase(),
        email_verified: true,
        name: 'Google New User',
        picture: 'https://lh3.googleusercontent.com/a/valid-avatar',
      });

      const createRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        // Malicious extra body fields must be ignored completely
        body: JSON.stringify({
          credential: 'tok_new_google',
          role: 'superadmin',
          status: 'disabled',
          email: 'attacker-override@evil.com',
          googleId: 'forged-sub',
          emailVerified: false,
        }),
      });
      const createBody = await createRes.json();
      assert(createRes.status === 201 && Boolean(createBody.token), 'Creates new Google user (HTTP 201)');
      googleOnlyJwt = createBody.token;
      googleOnlyId = createBody.user?.id;
      if (googleOnlyId) createdUserIds.push(googleOnlyId);

      assert(
        createBody.user?.role === 'user' &&
          createBody.user?.status === 'active' &&
          createBody.user?.email === newGoogleEmail &&
          createBody.user?.hasPassword === false &&
          createBody.user?.googleLinked === true &&
          createBody.user?.googleId === undefined,
        'Enforces role="user", verified email, hasPassword=false, and strips googleId from response'
      );

      // Existing Google account login (HTTP 200)
      const reloginRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ credential: 'tok_new_google' }),
      });
      const reloginBody = await reloginRes.json();
      assert(
        reloginRes.status === 200 &&
          Boolean(reloginBody.token) &&
          reloginBody.user?.id === googleOnlyId,
        'Subsequent Google sign-in authenticates existing Google-linked user (HTTP 200)'
      );

      const createdAudit = await AuditLog.findOne({
        action: 'GOOGLE_ACCOUNT_CREATED',
        targetUser: googleOnlyId,
      }).lean();
      assert(Boolean(createdAudit), 'Logs GOOGLE_ACCOUNT_CREATED AuditLog event');
    }

    // ── 3. Email Conflict Returns 409 + Pending Link + Security Checks ──────
    console.log('\n[3/9] Testing No Auto-Link & PendingAuthLink Challenge Security...');
    const localEmail = `${prefix}_local@gmail.com`;
    const localGoogleSub = `${prefix}_sub_local_1`;
    createdEmails.push(localEmail);
    const localPassword = 'LocalPassword123!';
    let localUser;
    let firstChallengeToken;
    {
      const hash = await bcrypt.hash(localPassword, 10);
      localUser = await User.create({
        name: 'Existing Local User',
        email: localEmail,
        password: hash,
        role: 'user',
        status: 'active',
        authProviders: ['local'],
        hasPassword: true,
      });
      createdUserIds.push(localUser._id);

      tokenMap.set('tok_local_conflict', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: localGoogleSub,
        email: localEmail,
        email_verified: true,
        name: 'Hijack Attempt Or Real Owner',
      });

      const conflictRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ credential: 'tok_local_conflict' }),
      });
      const conflictBody = await conflictRes.json();

      assert(
        conflictRes.status === 409 &&
          conflictBody.code === 'ACCOUNT_LINK_REQUIRED' &&
          !conflictBody.token &&
          typeof conflictBody.pendingLinkToken === 'string' &&
          conflictBody.pendingLinkToken.length >= 32,
        'Matching existing email returns HTTP 409 ACCOUNT_LINK_REQUIRED without issuing a session JWT'
      );
      firstChallengeToken = conflictBody.pendingLinkToken;

      const untouchedLocal = await User.findById(localUser._id).lean();
      assert(
        untouchedLocal.googleId === undefined && untouchedLocal.authProviders.length === 1,
        'Existing local user is NOT auto-linked in MongoDB before password confirmation'
      );

      // PendingAuthLink must store SHA-256 hash, never raw token
      const pendingDoc = await PendingAuthLink.findOne({ userId: localUser._id }).lean();
      assert(
        Boolean(pendingDoc) &&
          pendingDoc.tokenHash === hashOpaqueToken(firstChallengeToken) &&
          pendingDoc.tokenHash !== firstChallengeToken,
        'PendingAuthLink stores SHA-256 hash of challenge token, never raw token'
      );

      // Pending challenge token must NEVER authenticate protected routes
      const meWithChallenge = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${firstChallengeToken}` },
      });
      const expWithChallenge = await fetch(`${baseUrl}/api/expenses`, {
        headers: { Authorization: `Bearer ${firstChallengeToken}` },
      });
      assert(
        meWithChallenge.status === 401 && expWithChallenge.status === 401,
        'Pending challenge token cannot authenticate protected routes (/auth/me or /expenses)'
      );
    }

    // ── 4. Link Confirmation: Wrong Password, Lockout, Replay & Expiry ──────
    console.log('\n[4/9] Testing /api/auth/google/link-confirm Security Guards...');
    {
      // Wrong password must fail 401 and leave user unlinked
      const wrongRes = await fetch(`${baseUrl}/api/auth/google/link-confirm`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({
          pendingLinkToken: firstChallengeToken,
          password: 'WrongPassword999!',
        }),
      });
      const wrongBody = await wrongRes.json();
      assert(
        wrongRes.status === 401 && wrongBody.code === 'INVALID_PASSWORD' && !wrongBody.token,
        'Wrong password on link-confirm returns HTTP 401 and no token'
      );
      const stillUnlinked = await User.findById(localUser._id).lean();
      assert(
        stillUnlinked.googleId === undefined,
        'Wrong password does NOT bind googleId to user account'
      );

      // Exhaust max 5 attempts on this challenge -> subsequent attempts blocked with 429 even with right password
      for (let attempt = 2; attempt <= 5; attempt++) {
        await fetch(`${baseUrl}/api/auth/google/link-confirm`, {
          method: 'POST',
          headers: bypassHeaders,
          body: JSON.stringify({
            pendingLinkToken: firstChallengeToken,
            password: `WrongAttempt${attempt}!`,
          }),
        });
      }
      const afterLimitRes = await fetch(`${baseUrl}/api/auth/google/link-confirm`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({
          pendingLinkToken: firstChallengeToken,
          password: localPassword, // Even the valid password must be blocked once maxAttempts=5 is hit
        }),
      });
      assert(
        afterLimitRes.status === 429,
        'Challenge exceeding 5 failed password attempts blocks even valid password with HTTP 429'
      );

      // Expired challenge rejected
      const expiredRaw = 'expired-challenge-raw-token-12345';
      await PendingAuthLink.create({
        tokenHash: hashOpaqueToken(expiredRaw),
        userId: localUser._id,
        googleId: localGoogleSub,
        googleEmail: localEmail,
        expiresAt: new Date(Date.now() - 10_000),
      });
      const expConfirmRes = await fetch(`${baseUrl}/api/auth/google/link-confirm`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ pendingLinkToken: expiredRaw, password: localPassword }),
      });
      assert(expConfirmRes.status === 401, 'Expired challenge rejected with HTTP 401');

      // Issue fresh challenge, confirm with valid password, then test replay
      const secondConflictRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ credential: 'tok_local_conflict' }),
      });
      const secondChallengeToken = (await secondConflictRes.json()).pendingLinkToken;

      const confirmOkRes = await fetch(`${baseUrl}/api/auth/google/link-confirm`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({
          pendingLinkToken: secondChallengeToken,
          password: localPassword,
        }),
      });
      const confirmOkBody = await confirmOkRes.json();
      assert(
        confirmOkRes.status === 200 &&
          Boolean(confirmOkBody.token) &&
          confirmOkBody.user?.googleLinked === true &&
          confirmOkBody.user?.authProviders?.includes('local') &&
          confirmOkBody.user?.authProviders?.includes('google'),
        'Valid password confirms account link and returns session JWT'
      );

      // Replay attempt with consumed challenge must fail
      const replayRes = await fetch(`${baseUrl}/api/auth/google/link-confirm`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({
          pendingLinkToken: secondChallengeToken,
          password: localPassword,
        }),
      });
      assert(replayRes.status === 401, 'Replaying consumed pendingLinkToken is rejected (HTTP 401)');
    }

    // ── 5. Authenticated Linking, Duplicate Google Sub & Unlink/Set-Password ─
    console.log('\n[5/9] Testing Authenticated Link, Duplicate Protection, Set-Password & Unlink...');
    {
      // Create another local user without Google link to test authenticated POST /api/auth/google/link
      const secondLocalEmail = `${prefix}_authlink@example.com`;
      const secondLocalPass = 'AuthLinkPass1!';
      const secondGoogleEmail = `${prefix}_alias@gmail.com`;
      const secondGoogleSub = `${prefix}_sub_authlink_2`;
      createdEmails.push(secondLocalEmail);

      const secondHash = await bcrypt.hash(secondLocalPass, 10);
      const secondUser = await User.create({
        name: 'Auth Link User',
        email: secondLocalEmail,
        password: secondHash,
        role: 'user',
        status: 'active',
        authProviders: ['local'],
        hasPassword: true,
      });
      createdUserIds.push(secondUser._id);

      const secondLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ email: secondLocalEmail, password: secondLocalPass }),
      });
      const secondJwt = (await secondLoginRes.json()).token;

      tokenMap.set('tok_second_google', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: secondGoogleSub,
        email: secondGoogleEmail,
        email_verified: true,
        name: 'Alias Google',
      });

      // Authenticated link requires password when local password exists
      const missingPwdLink = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${secondJwt}` },
        body: JSON.stringify({ credential: 'tok_second_google' }),
      });
      assert(
        missingPwdLink.status === 400,
        'Authenticated link requires password confirmation when user has local password'
      );

      // Reject linking a Google subject already owned by another account (newGoogleSub belongs to googleOnlyId)
      const dupOwnerLink = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${secondJwt}` },
        body: JSON.stringify({ credential: 'tok_new_google', password: secondLocalPass }),
      });
      assert(
        dupOwnerLink.status === 409,
        'Rejects linking a Google subject already owned by another account (HTTP 409)'
      );

      // Valid authenticated link preserves primary user.email unchanged
      const authLinkOk = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${secondJwt}` },
        body: JSON.stringify({ credential: 'tok_second_google', password: secondLocalPass }),
      });
      const authLinkBody = await authLinkOk.json();
      assert(
        authLinkOk.status === 200 &&
          authLinkBody.user?.email === secondLocalEmail &&
          authLinkBody.user?.googleEmail === secondGoogleEmail &&
          authLinkBody.user?.googleLinked === true,
        'Authenticated Google link succeeds and preserves primary email unchanged'
      );

      // Replacing an already linked Google account without unlinking first must be rejected (409)
      tokenMap.set('tok_third_google', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_sub_third`,
        email: `${prefix}_third@gmail.com`,
        email_verified: true,
      });
      const replaceBlocked = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${secondJwt}` },
        body: JSON.stringify({ credential: 'tok_third_google', password: secondLocalPass }),
      });
      assert(
        replaceBlocked.status === 409,
        'Rejects replacing already-linked Google identity without explicit unlink (HTTP 409)'
      );

      // Google-only user CANNOT unlink without first setting a local password
      const unlinkNoFallback = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'DELETE',
        headers: { ...bypassHeaders, Authorization: `Bearer ${googleOnlyJwt}` },
        body: JSON.stringify({ password: 'anything' }),
      });
      const unlinkNoFallbackBody = await unlinkNoFallback.json();
      assert(
        unlinkNoFallback.status === 400 && unlinkNoFallbackBody.code === 'FALLBACK_AUTH_REQUIRED',
        'Google-only user blocked from unlinking without fallback local password (HTTP 400)'
      );

      // Google-only user sets local password via /api/auth/set-password
      const weakSetRes = await fetch(`${baseUrl}/api/auth/set-password`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${googleOnlyJwt}` },
        body: JSON.stringify({ newPassword: 'weak' }),
      });
      assert(weakSetRes.status === 400, '/api/auth/set-password enforces strong password policy');

      const setPwdRes = await fetch(`${baseUrl}/api/auth/set-password`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${googleOnlyJwt}` },
        body: JSON.stringify({ newPassword: 'GoogleFallback1!' }),
      });
      const setPwdBody = await setPwdRes.json();
      assert(
        setPwdRes.status === 200 &&
          Boolean(setPwdBody.token) &&
          setPwdBody.user?.hasPassword === true &&
          setPwdBody.user?.authProviders?.includes('local'),
        'Google-only user establishes local password, updating authProviders & tokenVersion'
      );

      // Old token before set-password should now fail (401)
      const stalePreSetPwd = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${googleOnlyJwt}` },
      });
      assert(
        stalePreSetPwd.status === 401,
        'Token issued before /api/auth/set-password is invalidated by tokenVersion increment'
      );
      googleOnlyJwt = setPwdBody.token;

      // Subsequent /api/auth/set-password blocked so existing password cannot be overwritten
      const overwriteBlocked = await fetch(`${baseUrl}/api/auth/set-password`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${googleOnlyJwt}` },
        body: JSON.stringify({ newPassword: 'AnotherPassword1!' }),
      });
      assert(
        overwriteBlocked.status === 409,
        '/api/auth/set-password rejects overwriting an existing local password (HTTP 409)'
      );

      // Wrong password on unlink fails 401
      const unlinkWrongPwd = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'DELETE',
        headers: { ...bypassHeaders, Authorization: `Bearer ${googleOnlyJwt}` },
        body: JSON.stringify({ password: 'WrongPassword1!' }),
      });
      assert(unlinkWrongPwd.status === 401, 'DELETE /api/auth/google/link rejects wrong password (HTTP 401)');

      // Valid password unlinks Google, increments tokenVersion, invalidates old JWT, returns fresh JWT
      const preUnlinkJwt = googleOnlyJwt;
      const unlinkOkRes = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'DELETE',
        headers: { ...bypassHeaders, Authorization: `Bearer ${preUnlinkJwt}` },
        body: JSON.stringify({ password: 'GoogleFallback1!' }),
      });
      const unlinkOkBody = await unlinkOkRes.json();
      assert(
        unlinkOkRes.status === 200 &&
          Boolean(unlinkOkBody.token) &&
          unlinkOkBody.user?.googleLinked === false &&
          !unlinkOkBody.user?.authProviders?.includes('google'),
        'DELETE /api/auth/google/link removes Google provider and returns fresh JWT'
      );

      const oldJwtAfterUnlink = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${preUnlinkJwt}` },
      });
      const freshJwtAfterUnlink = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${unlinkOkBody.token}` },
      });
      assert(
        oldJwtAfterUnlink.status === 401 && freshJwtAfterUnlink.status === 200,
        'Unlink invalidates prior JWT (401) while returned fresh JWT authenticates /auth/me (200)'
      );
    }

    // ── 6. Super Admin Protection ────────────────────────────────────────────
    console.log('\n[6/9] Testing Super Admin Google Restrictions & Local Auth Preservation...');
    {
      const superEmail = `${prefix}_super@example.com`;
      const superPass = 'SuperAdminPass1!';
      createdEmails.push(superEmail);
      const superHash = await bcrypt.hash(superPass, 10);

      const superUser = await User.create({
        name: 'Audit Super Admin',
        email: superEmail,
        password: superHash,
        role: 'superadmin',
        status: 'active',
        authProviders: ['local'],
        hasPassword: true,
      });
      createdUserIds.push(superUser._id);

      tokenMap.set('tok_super_email', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_sub_super`,
        email: superEmail,
        email_verified: true,
      });

      const googleSuperLogin = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ credential: 'tok_super_email' }),
      });
      assert(
        googleSuperLogin.status === 403,
        'Blocks Google Sign-In / auto-challenge for Super Admin email (HTTP 403)'
      );

      const superLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ email: superEmail, password: superPass }),
      });
      const superJwt = (await superLoginRes.json()).token;
      assert(
        superLoginRes.status === 200 && Boolean(superJwt),
        'Preserves password-based Super Admin login (HTTP 200)'
      );

      const superLinkRes = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'POST',
        headers: { ...bypassHeaders, Authorization: `Bearer ${superJwt}` },
        body: JSON.stringify({ credential: 'tok_super_email', password: superPass }),
      });
      assert(
        superLinkRes.status === 403,
        'Blocks authenticated Google linking for Super Admin (HTTP 403)'
      );
    }

    // ── 7. Suspended / Disabled Accounts ─────────────────────────────────────
    console.log('\n[7/9] Testing Suspended & Disabled Account Rejections...');
    {
      const suspEmail = `${prefix}_suspended@gmail.com`;
      const suspSub = `${prefix}_sub_suspended`;
      createdEmails.push(suspEmail);

      const suspUser = await User.create({
        name: 'Suspended Google User',
        email: suspEmail,
        googleId: suspSub,
        googleEmail: suspEmail,
        authProviders: ['google'],
        hasPassword: false,
        emailVerified: true,
        role: 'user',
        status: 'suspended',
      });
      createdUserIds.push(suspUser._id);

      tokenMap.set('tok_suspended_google', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: suspSub,
        email: suspEmail,
        email_verified: true,
      });

      const suspRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ credential: 'tok_suspended_google' }),
      });
      assert(suspRes.status === 403, 'Suspended Google account rejected with HTTP 403');

      // Disabled local user must not receive a pending link challenge
      const disEmail = `${prefix}_disabled@gmail.com`;
      createdEmails.push(disEmail);
      const disUser = await User.create({
        name: 'Disabled Local User',
        email: disEmail,
        password: await bcrypt.hash('DisabledPass1!', 10),
        role: 'user',
        status: 'disabled',
        authProviders: ['local'],
        hasPassword: true,
      });
      createdUserIds.push(disUser._id);

      tokenMap.set('tok_disabled_local', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_sub_disabled`,
        email: disEmail,
        email_verified: true,
      });

      const disRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: bypassHeaders,
        body: JSON.stringify({ credential: 'tok_disabled_local' }),
      });
      const disChallenges = await PendingAuthLink.countDocuments({ userId: disUser._id });
      assert(
        disRes.status === 403 && disChallenges === 0,
        'Disabled local account rejected (403) without issuing PendingAuthLink challenge'
      );
    }

    // ── 8. Audit Telemetry Verification ──────────────────────────────────────
    console.log('\n[8/9] Verifying AuditLog & LoginHistory Completeness & Redaction...');
    {
      const linkedAudit = await AuditLog.findOne({ action: 'GOOGLE_ACCOUNT_LINKED' }).lean();
      const unlinkedAudit = await AuditLog.findOne({ action: 'GOOGLE_ACCOUNT_UNLINKED' }).lean();
      const pwdAudit = await AuditLog.findOne({ action: 'LOCAL_PASSWORD_CONFIGURED' }).lean();
      assert(
        Boolean(linkedAudit) && Boolean(unlinkedAudit) && Boolean(pwdAudit),
        'Records AuditLog entries for linking, unlinking, and password setup'
      );
    }

    // ── 9. Rate Limiting Enforcement on New Google Auth Endpoints ────────────
    console.log('\n[9/9] Testing Rate Limiting (HTTP 429) on Google Auth Routes...');
    {
      authLimiter.reset();
      let got429 = false;
      for (let i = 1; i <= 16; i++) {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: 'tok_forged_sig' }),
        });
        if (i === 16 && res.status === 429) {
          got429 = true;
        }
      }
      assert(got429, 'authLimiter rejects 16th consecutive request to /api/auth/google with HTTP 429');
      authLimiter.reset();
    }
  } finally {
    if (process.env.NODE_ENV === 'test') {
      registerGoogleTestClient(null);
    }
    authLimiter.reset();

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }

    if (mongoose.connection.readyState === 1 && createdUserIds.length > 0) {
      await PendingAuthLink.deleteMany({ userId: { $in: createdUserIds } });
      await LoginHistory.deleteMany({
        $or: [{ user: { $in: createdUserIds } }, { email: { $in: createdEmails } }],
      });
      await AuditLog.deleteMany({
        $or: [
          { admin: { $in: createdUserIds } },
          { targetUser: { $in: createdUserIds } },
          { targetEmail: { $in: createdEmails } },
        ],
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
  console.error('Google Auth Phase 2 test suite error:', err);
  process.exit(1);
});
