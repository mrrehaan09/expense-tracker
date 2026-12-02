import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import express from 'express';

import app from '../server.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import AuditLog from '../models/AuditLog.js';
import LoginHistory from '../models/LoginHistory.js';
import { registerEmailTransport } from '../services/emailService.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { updateAdminUserStatus, resetAdminUserPassword } from '../controllers/adminController.js';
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

async function runTests() {
  console.log('\n======================================================');
  console.log('    FinTrack Phase 3.1 Security Remediation Suite     ');
  console.log('       (HTTP Integration & Security Controls)         ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_p3_1_key';

  const testPrefix = `p3_1_test_${Date.now()}`;
  const createdUserIds = [];
  let server;
  let baseUrl;

  // Save original SMTP env vars so we can restore cleanly
  const originalSmtp = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };

  try {
    ({ server, baseUrl } = await startEphemeralServer(app));

    // ── Test 1: Test DB Isolation & Express Proxy Config ───────────────────
    console.log('[1/7] Verifying Test DB Isolation & Express Trust Proxy...');
    assert(
      dbName.toLowerCase().includes('test') && dbName !== 'expense_tracker',
      `Test DB ("${dbName}") is strictly isolated from production/dev database`
    );
    assert(
      app.get('trust proxy') === 1,
      'Express app configures trust proxy = 1 for reverse proxy IP accuracy'
    );

    // Seed test Super Admin and target user
    const hashedPwd = await bcrypt.hash('OldPassword123!', 12);
    const superAdmin = await User.create({
      name: 'P3.1 Super Admin',
      email: `${testPrefix}_super@example.com`,
      password: hashedPwd,
      role: 'superadmin',
      status: 'active',
      tokenVersion: 0,
    });
    createdUserIds.push(superAdmin._id);

    const targetUser = await User.create({
      name: 'P3.1 Target User',
      email: `${testPrefix}_target@example.com`,
      password: hashedPwd,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
    });
    createdUserIds.push(targetUser._id);

    await Expense.create({
      user: targetUser._id,
      title: 'Test Audit Expense',
      amount: 1200,
      type: 'expense',
      category: 'Utilities',
    });

    const superToken = jwt.sign(
      { id: superAdmin._id, role: superAdmin.role, tokenVersion: superAdmin.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const staleTargetJwt = jwt.sign(
      { id: targetUser._id, role: targetUser.role, tokenVersion: targetUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // ── Test 2: Password Reset Initiation (Unconfigured vs Configured SMTP) ─
    console.log('\n[2/7] Testing Admin Password Reset Initiation (HTTP)...');
    {
      // 2a. Unconfigured SMTP must NOT pretend email was sent
      delete process.env.SMTP_HOST;
      delete process.env.SMTP_USER;
      delete process.env.SMTP_PASS;
      registerEmailTransport(null);

      const unconfRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superToken}`,
        },
        body: JSON.stringify({ reason: 'Testing unconfigured SMTP honesty' }),
      });
      const unconfBody = await unconfRes.json();

      assert(unconfRes.status === 200, 'Reset initiation returns 200 when generating token');
      assert(
        unconfBody.emailDispatched === false && unconfBody.emailStatus === 'EMAIL_SERVICE_NOT_CONFIGURED',
        'Unconfigured SMTP reports emailDispatched: false honestly'
      );
      assert(
        !unconfBody.message.toLowerCase().includes('dispatched to the user'),
        'Response message does not pretend an email was delivered when SMTP is missing'
      );
      assert(
        unconfBody.temporaryPassword === undefined &&
        unconfBody.resetToken === undefined &&
        unconfBody.token === undefined,
        'API response NEVER leaks temporaryPassword or raw reset token'
      );

      // 2b. Configured SMTP with registered transport delivers link containing raw token
      process.env.SMTP_HOST = 'smtp.test.local';
      process.env.SMTP_USER = 'mailer@test.local';
      process.env.SMTP_PASS = 'secret';
      let capturedEmail = null;
      registerEmailTransport(async (mail) => {
        capturedEmail = mail;
      });

      const resetRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superToken}`,
        },
        body: JSON.stringify({ reason: 'User locked out' }),
      });
      const resetBody = await resetRes.json();

      assert(resetRes.status === 200 && resetBody.emailDispatched === true, 'Configured transport dispatches reset email');
      assert(capturedEmail !== null && capturedEmail.to === targetUser.email, 'Transport received email for target user');
      assert(
        resetBody.temporaryPassword === undefined && resetBody.resetToken === undefined,
        'API response still NEVER exposes raw token or password even when SMTP succeeds'
      );

      // Extract raw token from emailed link
      const match = capturedEmail.text.match(/token=([a-f0-9]+)/i);
      const rawToken = match ? match[1] : null;
      assert(rawToken && rawToken.length === 64, '64-hex-char cryptographic reset token sent in email link');

      // Verify DB stores ONLY SHA-256 hash
      const refreshedTarget = await User.findById(targetUser._id);
      const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      assert(
        refreshedTarget.resetPasswordToken === expectedHash && refreshedTarget.resetPasswordToken !== rawToken,
        'MongoDB stores SHA-256 hash of reset token, never plaintext token'
      );
      const msUntilExpiry = refreshedTarget.resetPasswordExpires.getTime() - Date.now();
      assert(
        msUntilExpiry > 13 * 60 * 1000 && msUntilExpiry <= 15 * 60 * 1000 + 5000,
        'Reset token expiration is configured for ~15 minutes'
      );

      // Verify previous user JWT is immediately rejected
      const staleCheckRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${staleTargetJwt}` },
      });
      assert(staleCheckRes.status === 401, 'Old user JWT rejected immediately with 401 after reset initiation');

      // ── Test 3: Public One-Time Password Reset Completion ────────────────
      console.log('\n[3/7] Testing POST /api/auth/reset-password Lifecycle (HTTP)...');

      // 3a. Weak password rejected
      const weakRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken, newPassword: 'weak' }),
      });
      assert(weakRes.status === 400, 'Weak password rejected with HTTP 400');

      // 3b. Invalid token rejected
      const badTokenRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: '0'.repeat(64), newPassword: 'NewStrongPassword1' }),
      });
      assert(badTokenRes.status === 400, 'Invalid reset token rejected with HTTP 400');

      // 3c. Valid token completes reset
      const completeRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken, newPassword: 'NewStrongPassword1' }),
      });
      const completeBody = await completeRes.json();
      assert(completeRes.status === 200 && completeBody.success === true, 'Valid reset token updates password (200 OK)');

      const postResetUser = await User.findById(targetUser._id);
      assert(
        postResetUser.resetPasswordToken === null && postResetUser.resetPasswordExpires === null,
        'Reset token and expiration cleared after successful single-use reset'
      );
      assert(
        postResetUser.tokenVersion === refreshedTarget.tokenVersion + 1,
        'tokenVersion incremented again upon password reset completion'
      );

      const completeAudit = await AuditLog.findOne({
        action: 'COMPLETE_PASSWORD_RESET',
        targetUser: targetUser._id,
      });
      assert(completeAudit !== null, 'COMPLETE_PASSWORD_RESET action recorded in AuditLog');

      // 3d. Reusing the same token must fail
      const reuseRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken, newPassword: 'AnotherPassword2' }),
      });
      assert(reuseRes.status === 400, 'Reusing single-use reset token rejected with HTTP 400');

      // 3e. Expired token must fail
      const expiredRaw = crypto.randomBytes(32).toString('hex');
      const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
      await User.findByIdAndUpdate(targetUser._id, {
        $set: {
          resetPasswordToken: expiredHash,
          resetPasswordExpires: new Date(Date.now() - 60 * 1000),
        },
      });
      const expiredRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: expiredRaw, newPassword: 'ExpiredTestPassword1' }),
      });
      assert(expiredRes.status === 400, 'Expired reset token rejected with HTTP 400');

      // 3f. Login succeeds with new password
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetUser.email, password: 'NewStrongPassword1' }),
      });
      assert(loginRes.status === 200, 'User can log in with newly reset password');
    }

    // ── Test 4: Dossier Audit Logging (GET /api/admin/users/:id) ───────────
    console.log('\n[4/7] Testing GET /api/admin/users/:id Audit Logging (HTTP)...');
    {
      const dossierRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}`, {
        headers: { Authorization: `Bearer ${superToken}` },
      });
      const dossierBody = await dossierRes.json();

      assert(dossierRes.status === 200 && dossierBody.success === true, 'Admin dossier endpoint returns 200 OK');
      assert(
        Array.isArray(dossierBody.user.recentTransactions) && dossierBody.user.recentTransactions.length === 1,
        'Dossier returns recent transactions as expected'
      );

      const viewAudit = await AuditLog.findOne({
        action: 'VIEW_USER_DOSSIER',
        targetUser: targetUser._id,
        admin: superAdmin._id,
      });
      assert(
        viewAudit !== null && viewAudit.details?.includedRecentTransactions === true,
        'Dossier inspection creates VIEW_USER_DOSSIER entry in AuditLog'
      );
    }

    // ── Test 5: Sole Active Super Admin, Concurrency & Self-Disable Guards ─
    console.log('\n[5/7] Testing Sole Active Super Admin, Concurrency & Self-Disable...');
    {
      // 5a. Self-disable via HTTP blocked
      const selfRes = await fetch(`${baseUrl}/api/admin/users/${superAdmin._id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${superToken}`,
        },
        body: JSON.stringify({ status: 'disabled' }),
      });
      assert(selfRes.status === 400, 'Super Admin self-disable blocked via HTTP with 400');

      // 5b. Sole active superadmin guard verified when only 1 active superadmin exists
      const activeSupersBefore = await User.countDocuments({ role: 'superadmin', status: 'active' });
      if (activeSupersBefore === 1) {
        const fakeOtherAdminReq = {
          params: { id: superAdmin._id.toString() },
          body: { status: 'suspended' },
          user: { _id: targetUser._id, id: targetUser._id.toString() },
          headers: {},
          socket: { remoteAddress: '127.0.0.1' },
        };
        let statusCode = 200;
        let payload = null;
        const mockRes = {
          status(c) { statusCode = c; return this; },
          json(d) { payload = d; return this; },
        };
        await updateAdminUserStatus(fakeOtherAdminReq, mockRes);
        assert(
          statusCode === 400 && payload?.message?.includes('sole active Super Administrator'),
          'Sole active Super Admin suspension is blocked by transaction guard'
        );

        // 5c. Create a second active Super Admin to test sequential & concurrent deactivation
        const superAdmin2 = await User.create({
          name: 'P3.1 Super Admin Two',
          email: `${testPrefix}_super2@example.com`,
          password: hashedPwd,
          role: 'superadmin',
          status: 'active',
          tokenVersion: 0,
        });
        createdUserIds.push(superAdmin2._id);

        const superToken2 = jwt.sign(
          { id: superAdmin2._id, role: superAdmin2.role, tokenVersion: superAdmin2.tokenVersion },
          process.env.JWT_SECRET,
          { expiresIn: '1h' }
        );

        // 5c-i. Sequential: suspending one of two active Super Admins succeeds
        const suspendTwoRes = await fetch(`${baseUrl}/api/admin/users/${superAdmin2._id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${superToken}`,
          },
          body: JSON.stringify({ status: 'suspended', reason: 'Sequential 1-of-2 suspension' }),
        });
        assert(
          suspendTwoRes.status === 200,
          'Suspending 1 of 2 active Super Admins succeeds with HTTP 200'
        );

        // Re-activate superAdmin2 for the concurrent mutual-disable race test
        const reactivateRes = await fetch(`${baseUrl}/api/admin/users/${superAdmin2._id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${superToken}`,
          },
          body: JSON.stringify({ status: 'active', reason: 'Reactivate for concurrency test' }),
        });
        assert(reactivateRes.status === 200, 'Second Super Admin reactivated for concurrency test');

        // Re-sign superToken2 with the updated tokenVersion after suspend + reactivate
        const refreshedAdmin2 = await User.findById(superAdmin2._id).select('role tokenVersion');
        const superToken2Fresh = jwt.sign(
          {
            id: refreshedAdmin2._id,
            role: refreshedAdmin2.role,
            tokenVersion: refreshedAdmin2.tokenVersion,
          },
          process.env.JWT_SECRET,
          { expiresIn: '1h' }
        );

        // 5c-ii. Concurrent mutual disable: A disables B while B disables A simultaneously
        const [raceResA, raceResB] = await Promise.all([
          fetch(`${baseUrl}/api/admin/users/${superAdmin2._id}/status`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${superToken}`,
            },
            body: JSON.stringify({ status: 'disabled', reason: 'Concurrent disable B' }),
          }),
          fetch(`${baseUrl}/api/admin/users/${superAdmin._id}/status`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${superToken2Fresh}`,
            },
            body: JSON.stringify({ status: 'disabled', reason: 'Concurrent disable A' }),
          }),
        ]);

        const statuses = [raceResA.status, raceResB.status].sort((a, b) => a - b);
        const remainingActiveSupers = await User.countDocuments({
          role: 'superadmin',
          status: 'active',
        });

        assert(
          statuses[0] === 200 && [400, 401, 403].includes(statuses[1]),
          `Concurrent mutual Super Admin disable serialized safely (HTTP statuses: ${raceResA.status}, ${raceResB.status})`
        );
        assert(
          remainingActiveSupers === 1,
          `At least one active Super Admin remains after concurrent race (active count: ${remainingActiveSupers})`
        );

        // Ensure primary superAdmin is active for subsequent tests in case superAdmin2 won the race
        if (raceResB.status === 200) {
          await fetch(`${baseUrl}/api/admin/users/${superAdmin._id}/status`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${superToken2Fresh}`,
            },
            body: JSON.stringify({ status: 'active', reason: 'Restore primary test superadmin' }),
          });
        }
      } else {
        console.log(`  ℹ Skipping sole-superadmin count=1 assertion (found ${activeSupersBefore} active superadmins in test DB)`);
      }
    }

    // ── Test 6: Proxy Trust & Spoofed X-Forwarded-For Rate Limit Isolation ──
    console.log('\n[6/7] Testing Trust Proxy & Rate Limiter Spoof Resistance...');
    {
      const proxyTestApp = express();
      proxyTestApp.set('trust proxy', 1);
      const strictLimiter = createRateLimiter({ windowMs: 60000, max: 2 });
      proxyTestApp.get('/limited', strictLimiter, (req, res) => {
        res.status(200).json({ ip: req.ip });
      });

      const { server: proxySrv, baseUrl: proxyUrl } = await startEphemeralServer(proxyTestApp);
      try {
        // Client attempts to spoof left-most X-Forwarded-For entry across requests
        // With trust proxy = 1, Express extracts the rightmost proxy-appended IP (203.0.113.9)
        const r1 = await fetch(`${proxyUrl}/limited`, {
          headers: { 'X-Forwarded-For': '10.0.0.1, 203.0.113.9' },
        });
        const b1 = await r1.json();
        const r2 = await fetch(`${proxyUrl}/limited`, {
          headers: { 'X-Forwarded-For': '192.168.99.99, 203.0.113.9' },
        });
        const r3 = await fetch(`${proxyUrl}/limited`, {
          headers: { 'X-Forwarded-For': '172.16.0.5, 203.0.113.9' },
        });

        assert(
          b1.ip === '203.0.113.9',
          'Express trust proxy=1 uses trusted proxy hop (203.0.113.9), ignoring spoofed leftmost IP'
        );
        assert(
          r1.status === 200 && r2.status === 200 && r3.status === 429,
          'Rate limiter blocks 3rd request despite spoofed leftmost X-Forwarded-For rotation'
        );
      } finally {
        await new Promise((res) => proxySrv.close(res));
      }
    }

    // ── Test 7: Atomic tokenVersion Increment Under Concurrency ────────────
    console.log('\n[7/7] Testing Atomic tokenVersion Updates Under Concurrency...');
    {
      const beforeUser = await User.findById(targetUser._id);
      const startVersion = beforeUser.tokenVersion;

      const makeMockRes = () => ({
        status() { return this; },
        json() { return this; },
      });

      await Promise.all([
        updateAdminUserStatus(
          {
            params: { id: targetUser._id.toString() },
            body: { status: 'suspended', reason: 'Concurrent test 1' },
            user: { _id: superAdmin._id, id: superAdmin._id.toString() },
            headers: {},
            ip: '127.0.0.1',
          },
          makeMockRes()
        ),
        resetAdminUserPassword(
          {
            params: { id: targetUser._id.toString() },
            body: { reason: 'Concurrent test 2' },
            user: { _id: superAdmin._id, id: superAdmin._id.toString() },
            headers: {},
            ip: '127.0.0.1',
          },
          makeMockRes()
        ),
      ]);

      const afterUser = await User.findById(targetUser._id);
      assert(
        afterUser.tokenVersion === startVersion + 2,
        `Atomic $inc prevented lost updates under concurrency (version ${startVersion} -> ${afterUser.tokenVersion})`
      );
    }
  } finally {
    // Restore SMTP env vars & transport
    registerEmailTransport(null);
    for (const [k, v] of Object.entries(originalSmtp)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }

    if (server) {
      await new Promise((res) => server.close(res));
    }

    // Strictly delete ONLY records created by this test suite
    if (createdUserIds.length > 0) {
      await Expense.deleteMany({ user: { $in: createdUserIds } });
      await LoginHistory.deleteMany({ user: { $in: createdUserIds } });
      await AuditLog.deleteMany({
        $or: [
          { targetUser: { $in: createdUserIds } },
          { admin: { $in: createdUserIds } },
        ],
      });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await disconnectTestDb();
  }

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(async (err) => {
  console.error('Test execution error:', err);
  await disconnectTestDb();
  process.exit(1);
});
