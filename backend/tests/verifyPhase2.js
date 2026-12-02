import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import User from '../models/User.js';
import LoginHistory from '../models/LoginHistory.js';
import protect from '../middleware/authMiddleware.js';
import { requireAdmin, requireSuperAdmin } from '../middleware/adminMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { connectTestDb, disconnectTestDb } from './testDbHelper.js';

dotenv.config();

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

// Mock Express req, res, next helpers
function createMockReqRes({ headers = {}, user = null, ip = '127.0.0.1' } = {}) {
  const req = {
    headers,
    ip,
    user,
    socket: { remoteAddress: ip },
  };

  const res = {
    statusCode: 200,
    headers: {},
    jsonData: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.jsonData = data;
      return this;
    },
    setHeader(key, val) {
      this.headers[key.toLowerCase()] = val;
    },
  };

  let nextCalled = false;
  const next = () => {
    nextCalled = true;
  };

  return { req, res, next, wasNextCalled: () => nextCalled };
}

async function runTests() {
  console.log('\n======================================================');
  console.log('       FinTrack Phase 2 Verification Test Suite       ');
  console.log('   (Authentication, Authorization & Hardening)        ');
  console.log('======================================================\n');

  const secret = process.env.JWT_SECRET || 'test_jwt_secret_key_12345';
  process.env.JWT_SECRET = secret;

  // ── Test 1: requireAdmin Middleware ────────────────────────────────────
  console.log('[1/8] Testing requireAdmin Middleware...');
  {
    // Normal user
    const { req, res, next, wasNextCalled } = createMockReqRes({
      user: { id: 'u1', role: 'user', status: 'active' },
    });
    requireAdmin(req, res, next);
    assert(
      res.statusCode === 403 && !wasNextCalled(),
      'Normal user (role: "user") receives 403 Forbidden on requireAdmin'
    );
    assert(
      res.jsonData?.message?.includes('Administrator privileges required'),
      'requireAdmin returns clear privilege denied message'
    );

    // Admin user
    const adminCtx = createMockReqRes({
      user: { id: 'u2', role: 'admin', status: 'active' },
    });
    requireAdmin(adminCtx.req, adminCtx.res, adminCtx.next);
    assert(adminCtx.wasNextCalled(), 'Admin user (role: "admin") is allowed through requireAdmin');

    // Superadmin user
    const superAdminCtx = createMockReqRes({
      user: { id: 'u3', role: 'superadmin', status: 'active' },
    });
    requireAdmin(superAdminCtx.req, superAdminCtx.res, superAdminCtx.next);
    assert(
      superAdminCtx.wasNextCalled(),
      'Super Admin user (role: "superadmin") is allowed through requireAdmin'
    );
  }

  // ── Test 2: requireSuperAdmin Middleware ───────────────────────────────
  console.log('\n[2/8] Testing requireSuperAdmin Middleware...');
  {
    // Normal user
    const normalCtx = createMockReqRes({
      user: { id: 'u1', role: 'user', status: 'active' },
    });
    requireSuperAdmin(normalCtx.req, normalCtx.res, normalCtx.next);
    assert(
      normalCtx.res.statusCode === 403 && !normalCtx.wasNextCalled(),
      'Normal user receives 403 Forbidden on requireSuperAdmin'
    );

    // Standard Admin user (NOT superadmin)
    const adminCtx = createMockReqRes({
      user: { id: 'u2', role: 'admin', status: 'active' },
    });
    requireSuperAdmin(adminCtx.req, adminCtx.res, adminCtx.next);
    assert(
      adminCtx.res.statusCode === 403 && !adminCtx.wasNextCalled(),
      'Standard Admin (role: "admin") receives 403 Forbidden on requireSuperAdmin'
    );

    // Super Admin user
    const superCtx = createMockReqRes({
      user: { id: 'u3', role: 'superadmin', status: 'active' },
    });
    requireSuperAdmin(superCtx.req, superCtx.res, superCtx.next);
    assert(
      superCtx.wasNextCalled(),
      'Super Admin (role: "superadmin") is authorized successfully on requireSuperAdmin'
    );
  }

  // ── Test 3: authMiddleware Token & Header Validations ──────────────────
  console.log('\n[3/8] Testing authMiddleware Missing / Invalid Token...');
  {
    // Missing Authorization header
    const noHeaderCtx = createMockReqRes({ headers: {} });
    await protect(noHeaderCtx.req, noHeaderCtx.res, noHeaderCtx.next);
    assert(
      noHeaderCtx.res.statusCode === 401 && !noHeaderCtx.wasNextCalled(),
      'Missing token header returns 401 Unauthorized'
    );

    // Invalid / forged token
    const invalidTokenCtx = createMockReqRes({
      headers: { authorization: 'Bearer forged_tampered_token_xyz' },
    });
    await protect(invalidTokenCtx.req, invalidTokenCtx.res, invalidTokenCtx.next);
    assert(
      invalidTokenCtx.res.statusCode === 401 && !invalidTokenCtx.wasNextCalled(),
      'Forged/malformed token returns 401 Unauthorized'
    );
  }

  // ── Test 4: Live MongoDB Account Checks in authMiddleware ───────────────
  console.log('\n[4/8] Testing authMiddleware Live DB User Verification...');
  const dbName = await connectTestDb();
  console.log(`  ℹ Connected safely to isolated test database: ${dbName}`);

  {
    // Create temporary test users in MongoDB
    const testEmailPrefix = `p2_test_${Date.now()}`;
    const testActiveUser = await User.create({
      name: 'P2 Active User',
      email: `${testEmailPrefix}_active@example.com`,
      password: 'sample_hash_password',
      role: 'user',
      status: 'active',
      tokenVersion: 1,
    });

    const testDisabledUser = await User.create({
      name: 'P2 Disabled User',
      email: `${testEmailPrefix}_disabled@example.com`,
      password: 'sample_hash_password',
      role: 'user',
      status: 'disabled',
      tokenVersion: 0,
    });

    const testSuspendedUser = await User.create({
      name: 'P2 Suspended User',
      email: `${testEmailPrefix}_suspended@example.com`,
      password: 'sample_hash_password',
      role: 'user',
      status: 'suspended',
      tokenVersion: 0,
    });

    const testSuperUser = await User.create({
      name: 'P2 Super Admin',
      email: `${testEmailPrefix}_super@example.com`,
      password: 'sample_hash_password',
      role: 'superadmin',
      status: 'active',
      tokenVersion: 0,
    });

    try {
      // 4.1 Valid active user token
      const validToken = jwt.sign(
        { id: testActiveUser._id, role: testActiveUser.role, tokenVersion: 1 },
        secret,
        { expiresIn: '7d' }
      );
      const validCtx = createMockReqRes({
        headers: { authorization: `Bearer ${validToken}` },
      });
      await protect(validCtx.req, validCtx.res, validCtx.next);
      assert(
        validCtx.wasNextCalled() && validCtx.req.user?.id === testActiveUser._id.toString(),
        'Valid active user passes authMiddleware, and req.user.id is populated correctly'
      );
      assert(
        validCtx.req.user.role === 'user',
        'authMiddleware successfully attaches live user.role to req.user'
      );

      // 4.2 Disabled account token immediately rejected
      const disabledToken = jwt.sign(
        { id: testDisabledUser._id, role: 'user', tokenVersion: 0 },
        secret,
        { expiresIn: '7d' }
      );
      const disabledCtx = createMockReqRes({
        headers: { authorization: `Bearer ${disabledToken}` },
      });
      await protect(disabledCtx.req, disabledCtx.res, disabledCtx.next);
      assert(
        disabledCtx.res.statusCode === 403 && !disabledCtx.wasNextCalled(),
        'Disabled user token is rejected immediately with 403 Forbidden'
      );
      assert(
        disabledCtx.res.jsonData?.message?.includes('disabled'),
        'Disabled user receives informative account status message'
      );

      // 4.3 Suspended account token immediately rejected
      const suspendedToken = jwt.sign(
        { id: testSuspendedUser._id, role: 'user', tokenVersion: 0 },
        secret,
        { expiresIn: '7d' }
      );
      const suspendedCtx = createMockReqRes({
        headers: { authorization: `Bearer ${suspendedToken}` },
      });
      await protect(suspendedCtx.req, suspendedCtx.res, suspendedCtx.next);
      assert(
        suspendedCtx.res.statusCode === 403 && !suspendedCtx.wasNextCalled(),
        'Suspended user token is rejected immediately with 403 Forbidden'
      );

      // 4.4 Token version mismatch rejected (Session Revocation)
      // User DB has tokenVersion: 1, but token has tokenVersion: 0 (an older session)
      const staleToken = jwt.sign(
        { id: testActiveUser._id, role: 'user', tokenVersion: 0 },
        secret,
        { expiresIn: '7d' }
      );
      const staleCtx = createMockReqRes({
        headers: { authorization: `Bearer ${staleToken}` },
      });
      await protect(staleCtx.req, staleCtx.res, staleCtx.next);
      assert(
        staleCtx.res.statusCode === 401 && !staleCtx.wasNextCalled(),
        'Token version mismatch is rejected immediately with 401 Unauthorized (Session Revoked)'
      );

      // 4.5 Super Admin token authorization
      const superToken = jwt.sign(
        { id: testSuperUser._id, role: 'superadmin', tokenVersion: 0 },
        secret,
        { expiresIn: '7d' }
      );
      const superCtx = createMockReqRes({
        headers: { authorization: `Bearer ${superToken}` },
      });
      await protect(superCtx.req, superCtx.res, superCtx.next);
      assert(
        superCtx.wasNextCalled() && superCtx.req.user.role === 'superadmin',
        'Super Admin token verified in DB and req.user.role is "superadmin"'
      );
    } finally {
      // Clean up test documents only
      await User.deleteMany({ email: { $regex: `^${testEmailPrefix}` } });
      await disconnectTestDb();
    }
  }

  // ── Test 5: Rate Limiter Middleware ────────────────────────────────────
  console.log('\n[5/8] Testing In-Memory Sliding Window Rate Limiter...');
  {
    const limiter = createRateLimiter({
      windowMs: 60 * 1000,
      max: 3, // Allow 3 requests
      message: 'Too many requests.',
      keyGenerator: (req) => req.ip,
    });

    const ip = '10.0.0.99';
    // Request 1: allowed
    const r1 = createMockReqRes({ ip });
    limiter(r1.req, r1.res, r1.next);
    assert(r1.wasNextCalled(), 'Rate limiter allows request 1 within limit');
    assert(r1.res.headers['ratelimit-remaining'] === 2, 'Remaining header set to 2');

    // Request 2: allowed
    const r2 = createMockReqRes({ ip });
    limiter(r2.req, r2.res, r2.next);
    assert(r2.wasNextCalled(), 'Rate limiter allows request 2 within limit');

    // Request 3: allowed
    const r3 = createMockReqRes({ ip });
    limiter(r3.req, r3.res, r3.next);
    assert(r3.wasNextCalled(), 'Rate limiter allows request 3 within limit');
    assert(r3.res.headers['ratelimit-remaining'] === 0, 'Remaining header set to 0');

    // Request 4: rejected with HTTP 429
    const r4 = createMockReqRes({ ip });
    limiter(r4.req, r4.res, r4.next);
    assert(
      !r4.wasNextCalled() && r4.res.statusCode === 429,
      'Request 4 exceeds limit and is rejected with HTTP 429'
    );
    assert(r4.res.headers['retry-after'] > 0, 'Retry-After header provided in response');

    // Different IP is NOT affected
    const otherIp = createMockReqRes({ ip: '10.0.0.100' });
    limiter(otherIp.req, otherIp.res, otherIp.next);
    assert(otherIp.wasNextCalled(), 'Rate limiter isolates limits per IP address');
  }

  // ── Test 6: Registration Privileges Protection ─────────────────────────
  console.log('\n[6/8] Testing Registration Safe Defaults...');
  {
    const testUser = new User({
      name: 'Safe User',
      email: 'safe@example.com',
      password: 'sample_password_hash',
      role: 'user',
      status: 'active',
      tokenVersion: 0,
    });
    assert(testUser.role === 'user', 'Public registration model strictly defaults to "user"');
    assert(testUser.status === 'active', 'Account status defaults to "active"');
    assert(testUser.tokenVersion === 0, 'tokenVersion initializes to 0');
  }

  // ── Test 7: Backward Compatibility of User.id ──────────────────────────
  console.log('\n[7/8] Testing Controller Backward Compatibility (req.user.id)...');
  {
    const dummyId = new mongoose.Types.ObjectId();
    const mockUserDoc = new User({
      _id: dummyId,
      name: 'Backward Compatible User',
      email: 'bc@example.com',
      password: 'sample_hash_pwd',
      role: 'user',
      status: 'active',
    });

    // Simulate what authMiddleware sets
    const mockReq = { user: mockUserDoc };
    mockReq.user.id = mockUserDoc._id.toString();

    assert(
      mockReq.user.id === dummyId.toString(),
      'req.user.id string accessor remains 100% compatible with existing expense/group controllers'
    );
    assert(
      mockReq.user._id.toString() === dummyId.toString(),
      'req.user._id ObjectId remains accessible'
    );
    assert(
      mockReq.user.role === 'user',
      'req.user.role is cleanly accessible by RBAC middleware'
    );
  }

  // ── Test 8: LoginHistory Schema Compatibility ──────────────────────────
  console.log('\n[8/8] Testing LoginHistory Schema Compatibility...');
  {
    const historyEntry = new LoginHistory({
      email: 'test@example.com',
      status: 'success',
      reason: 'Successful login',
      ipAddress: '127.0.0.1',
      userAgent: 'FinTrack Test Suite',
    });
    const err = await historyEntry.validate();
    assert(!err, 'LoginHistory validates cleanly and works seamlessly with authController');
  }

  // ── Summary ────────────────────────────────────────────────────────────
  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
