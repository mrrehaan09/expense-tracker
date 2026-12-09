import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

import app from '../server.js';
import User from '../models/User.js';
import PendingAuthLink from '../models/PendingAuthLink.js';
import LoginHistory from '../models/LoginHistory.js';
import AuditLog from '../models/AuditLog.js';
import { resetAllAuthLimiters } from '../middleware/rateLimiter.js';
import { registerGoogleTestClient } from '../services/googleAuthService.js';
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
  console.log('   FinTrack Auth Rate-Limiter Security Test Suite     ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_rate_limiter';
  process.env.GOOGLE_CLIENT_ID = 'test-rate-limit-client.apps.googleusercontent.com';
  process.env.NODE_ENV = 'test';

  const prefix = `rl_${Date.now()}`;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const createdEmails = [];
  const createdUserIds = [];
  let server;

  try {
    await Promise.all([User.syncIndexes(), PendingAuthLink.syncIndexes()]);

    const tokenMap = new Map();
    registerGoogleTestClient({
      async verifyIdToken({ idToken }) {
        const entry = tokenMap.get(idToken);
        if (!entry) throw new Error('Invalid Google ID token');
        return { getPayload: () => entry };
      },
    });

    const { server: httpServer, baseUrl } = await startEphemeralServer(app);
    server = httpServer;
    resetAllAuthLimiters();

    // Seed two disposable local users
    const emailA = `${prefix}_userA@example.com`;
    const emailB = `${prefix}_userB@example.com`;
    const emailNew = `${prefix}_brandnew@example.com`;
    const pass = 'RateLimitPass1!';
    createdEmails.push(emailA, emailB, emailNew);

    const passwordHash = await bcrypt.hash(pass, 10);
    const [userA, userB] = await User.create([
      {
        name: 'Rate Limit User A',
        email: emailA,
        password: passwordHash,
        role: 'user',
        status: 'active',
        authProviders: ['local'],
        hasPassword: true,
      },
      {
        name: 'Rate Limit User B',
        email: emailB,
        password: passwordHash,
        googleId: `${prefix}_sub_b`,
        googleEmail: emailB,
        role: 'user',
        status: 'active',
        authProviders: ['local', 'google'],
        hasPassword: true,
        emailVerified: true,
      },
    ]);
    createdUserIds.push(userA._id, userB._id);

    // ── 1. Successful logins do NOT exhaust quota & do NOT block new signup ──
    console.log('[1/7] Testing Successful Logins & Independent Registration Quota...');
    {
      resetAllAuthLimiters();
      let all200 = true;
      for (let i = 0; i < 20; i++) {
        const r = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailA, password: pass }),
        });
        if (r.status !== 200) all200 = false;
      }
      assert(all200, '20 consecutive successful logins from same IP all return HTTP 200');

      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'New User', email: emailNew, password: pass }),
      });
      const regBody = await regRes.json();
      if (regBody.user?.id) createdUserIds.push(regBody.user.id);
      assert(
        regRes.status === 201 && Boolean(regBody.token),
        'Brand new user registers (HTTP 201) cleanly after 20 logins on same shared IP'
      );

      // User A still has full 10 failed-attempt quota untouched after 20 valid logins
      const wrong1 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, password: 'WrongPassword!' }),
      });
      assert(
        wrong1.status === 401 && wrong1.headers.get('ratelimit-remaining') === '9',
        'Failed-attempt quota starts full (remaining=9 after 1st failure) despite prior valid logins'
      );
    }

    // ── 2. Account-targeted brute force & non-enumeration ─────────────────────
    console.log('\n[2/7] Testing Account-Targeted Limit & Email Enumeration Resistance...');
    {
      resetAllAuthLimiters();
      for (let i = 1; i <= 10; i++) {
        const r = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: `  ${emailA.toUpperCase()} `, password: 'WrongPassword!' }),
        });
        assert(r.status === 401, `Existing account wrong attempt #${i}/10 returns 401`);
      }

      const lockedRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, password: 'WrongPassword!' }),
      });
      const retryAfter = Number(lockedRes.headers.get('retry-after'));
      const limitHdr = Number(lockedRes.headers.get('ratelimit-limit'));
      const remHdr = Number(lockedRes.headers.get('ratelimit-remaining'));
      const resetHdr = Number(lockedRes.headers.get('ratelimit-reset'));
      assert(
        lockedRes.status === 429 && limitHdr === 10 && remHdr === 0 && retryAfter > 0 && resetHdr > 0,
        `11th wrong attempt on same normalized email triggers 429 with valid RateLimit/Retry-After headers`
      );

      // User B on the EXACT SAME localhost IP can still log in cleanly!
      const userBLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailB, password: pass }),
      });
      assert(
        userBLogin.status === 200,
        'Different user (User B) on same shared IP is NOT locked out when User A hits account limit'
      );

      // Unknown email follows identical 10-failure -> 429 curve (no existence oracle)
      const nonexistentEmail = `${prefix}_nonexistent@example.com`;
      createdEmails.push(nonexistentEmail);
      for (let i = 1; i <= 10; i++) {
        await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: nonexistentEmail, password: 'WrongPassword!' }),
        });
      }
      const unknownLocked = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: nonexistentEmail, password: 'WrongPassword!' }),
      });
      assert(
        unknownLocked.status === 429,
        'Nonexistent email produces identical 401x10 -> 429 response (prevents account enumeration)'
      );
    }

    // ── 3. Rotating emails cannot bypass independent IP ceiling ──────────────
    console.log('\n[3/7] Testing Independent IP Ceiling Against Email Rotation...');
    {
      resetAllAuthLimiters();
      let all401 = true;
      for (let i = 1; i <= 30; i++) {
        const sprayEmail = `${prefix}_spray_${i}@example.com`;
        createdEmails.push(sprayEmail);
        const r = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: sprayEmail, password: 'WrongPassword!' }),
        });
        if (r.status !== 401) all401 = false;
      }
      assert(all401, 'First 30 rotated-email failures reach login handler (401)');

      const sprayBlocked = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `${prefix}_spray_31@example.com`, password: 'WrongPassword!' }),
      });
      assert(
        sprayBlocked.status === 429 && sprayBlocked.headers.get('ratelimit-limit') === '30',
        '31st wrong attempt with new email hits independent IP ceiling (HTTP 429, limit=30)'
      );
    }

    // ── 4. Independence of Google Auth & Register + 409 Refund Check ─────────
    console.log('\n[4/7] Testing Google Auth Isolation & Legitimate 409/200 Exemption...');
    {
      // Note: loginIpLimiter is currently exhausted (429) on this IP!
      // Verify /api/auth/google and /api/auth/register remain completely unaffected.
      tokenMap.set('tok_user_b', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_sub_b`,
        email: emailB,
        email_verified: true,
      });
      const googleOk = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: 'tok_user_b' }),
      });
      assert(
        googleOk.status === 200,
        'Google login remains available even while password login IP ceiling is tripped'
      );

      // 409 ACCOUNT_LINK_REQUIRED challenges must NOT consume failed Google verification quota
      tokenMap.set('tok_conflict_a', {
        aud: clientId,
        iss: 'https://accounts.google.com',
        exp: futureExp,
        sub: `${prefix}_sub_conflict_a`,
        email: emailA,
        email_verified: true,
      });
      let all409 = true;
      for (let i = 0; i < 18; i++) {
        const r = await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: 'tok_conflict_a' }),
        });
        if (r.status !== 409) all409 = false;
      }
      assert(all409, '18 legitimate 409 ACCOUNT_LINK_REQUIRED challenges do not trigger Google 429 lockout');

      // Exhaust Google failure limit (15 bad tokens) -> 16th returns 429 without blocking /register
      for (let i = 1; i <= 15; i++) {
        await fetch(`${baseUrl}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: 'invalid-tok' }),
        });
      }
      const googleLocked = await fetch(`${baseUrl}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: 'invalid-tok' }),
      });
      assert(googleLocked.status === 429, '16th invalid Google token returns HTTP 429');

      // Registration quota is still intact
      const isolatedReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Isolated Signup',
          email: `${prefix}_isolated@example.com`,
          password: pass,
        }),
      });
      const isolatedBody = await isolatedReg.json();
      createdEmails.push(`${prefix}_isolated@example.com`);
      if (isolatedBody.user?.id) createdUserIds.push(isolatedBody.user.id);
      assert(
        isolatedReg.status === 201,
        'New registration succeeds (201) even when both login & Google limiters are tripped'
      );
    }

    // ── 5. Authenticated Account-Security Routes (protect before user+IP) ────
    console.log('\n[5/7] Testing Authenticated Account-Security User+IP Isolation...');
    {
      resetAllAuthLimiters();

      // Unauthenticated call returns 401 from protect cleanly
      const unauthSec = await fetch(`${baseUrl}/api/auth/set-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: 'StrongPassword1!' }),
      });
      assert(unauthSec.status === 401, 'protect rejects unauthenticated security request with HTTP 401');

      const loginARes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, password: pass }),
      });
      const tokenA = (await loginARes.json()).token;

      const loginBRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailB, password: pass }),
      });
      const tokenB = (await loginBRes.json()).token;

      // Exhaust User A's security verification attempts (10 wrong-password link attempts)
      for (let i = 1; i <= 10; i++) {
        await fetch(`${baseUrl}/api/auth/google/link`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({ credential: 'tok_conflict_a', password: 'WrongPassword!' }),
        });
      }
      const userALocked = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ credential: 'tok_conflict_a', password: 'WrongPassword!' }),
      });
      assert(
        userALocked.status === 429,
        'User A locked at 11th failed authenticated security attempt (HTTP 429)'
      );

      // User B on the exact same IP still unlinks cleanly with valid password!
      const userBUnlink = await fetch(`${baseUrl}/api/auth/google/link`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({ password: pass }),
      });
      assert(
        userBUnlink.status === 200,
        'User B on same IP succeeds on DELETE /api/auth/google/link (user+IP isolation works)'
      );
    }

    // ── 6. Concurrent Burst Protection ───────────────────────────────────────
    console.log('\n[6/7] Testing Concurrent Burst Protection (Promise.all)...');
    {
      resetAllAuthLimiters();
      const burstEmail = `${prefix}_burst@example.com`;
      createdEmails.push(burstEmail);

      const responses = await Promise.all(
        Array.from({ length: 20 }, () =>
          fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: burstEmail, password: 'WrongPassword!' }),
          })
        )
      );

      const count401 = responses.filter((r) => r.status === 401).length;
      const count429 = responses.filter((r) => r.status === 429).length;
      assert(
        count401 === 10 && count429 === 10,
        `20 simultaneous failed requests strictly capped at max=10 allowed (401=${count401}, 429=${count429})`
      );
    }

    // ── 7. CORS Preflight Exemption ──────────────────────────────────────────
    console.log('\n[7/7] Testing CORS OPTIONS Preflight Resilience Under Lockout...');
    {
      // Even while burstEmail / IP limiters are active, OPTIONS preflight returns 204 untouched
      for (const path of ['/api/auth/login', '/api/auth/register', '/api/auth/google']) {
        const pre = await fetch(`${baseUrl}${path}`, {
          method: 'OPTIONS',
          headers: {
            Origin: 'http://localhost:5173',
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'Content-Type, Authorization',
          },
        });
        assert(
          pre.status === 204 && pre.headers.get('ratelimit-limit') === null,
          `OPTIONS ${path} returns HTTP 204 cleanly without touching rate-limit headers`
        );
      }
    }
  } finally {
    if (process.env.NODE_ENV === 'test') {
      registerGoogleTestClient(null);
    }
    resetAllAuthLimiters();

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }

    if (mongoose.connection.readyState === 1) {
      await PendingAuthLink.deleteMany({ userId: { $in: createdUserIds } });
      await LoginHistory.deleteMany({
        $or: [{ user: { $in: createdUserIds } }, { email: { $in: createdEmails } }],
      });
      await AuditLog.deleteMany({
        $or: [{ targetUser: { $in: createdUserIds } }, { targetEmail: { $in: createdEmails } }],
      });
      await User.deleteMany({
        $or: [{ _id: { $in: createdUserIds } }, { email: { $in: createdEmails } }],
      });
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
  console.error('Rate limiter test suite error:', err);
  process.exit(1);
});
