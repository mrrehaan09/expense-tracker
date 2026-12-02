import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import app from '../server.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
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
  console.log('      FinTrack Phase 4.3 Audit Logs API Suite         ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_p4_3_key';

  const testPrefix = `p4_3_test_${Date.now()}`;
  const createdUserIds = [];
  const createdAuditIds = [];
  let server;
  let baseUrl;

  try {
    ({ server, baseUrl } = await startEphemeralServer(app));

    const hashedPwd = await bcrypt.hash('TestPass123!', 10);
    const superAdmin = await User.create({
      name: 'P4.3 Super Admin',
      email: `${testPrefix}_super@example.com`,
      password: hashedPwd,
      role: 'superadmin',
      status: 'active',
      tokenVersion: 0,
    });
    createdUserIds.push(superAdmin._id);

    const normalUser = await User.create({
      name: 'P4.3 Normal User',
      email: `${testPrefix}_user@example.com`,
      password: hashedPwd,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
    });
    createdUserIds.push(normalUser._id);

    const superToken = jwt.sign(
      { id: superAdmin._id, role: 'superadmin', tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const userToken = jwt.sign(
      { id: normalUser._id, role: 'user', tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const log1 = await AuditLog.create({
      admin: superAdmin._id,
      action: 'UPDATE_USER_STATUS',
      targetUser: normalUser._id,
      targetEmail: normalUser.email,
      details: {
        previousStatus: 'active',
        newStatus: 'suspended',
        password: 'should_never_leak',
        resetToken: 'should_never_leak',
      },
      ipAddress: '127.0.0.1',
    });
    const log2 = await AuditLog.create({
      admin: superAdmin._id,
      action: 'INITIATE_PASSWORD_RESET',
      targetUser: normalUser._id,
      targetEmail: normalUser.email,
      details: { reason: 'Forgot password', sessionsRevoked: true },
      ipAddress: '127.0.0.1',
    });
    createdAuditIds.push(log1._id, log2._id);

    // 1. Authorization enforcement
    console.log('[1/3] Testing Super Admin Authorization on GET /api/admin/audit-logs...');
    const unauthRes = await fetch(`${baseUrl}/api/admin/audit-logs`);
    assert(unauthRes.status === 401, 'Unauthenticated request rejected with 401');

    const normalRes = await fetch(`${baseUrl}/api/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(normalRes.status === 403, 'Normal user rejected with 403 Forbidden');

    // 2. Listing, filtering, pagination & safe metadata
    console.log('\n[2/3] Testing Audit Log Filtering, Pagination & Secret Scrubbing...');
    const listRes = await fetch(
      `${baseUrl}/api/admin/audit-logs?action=UPDATE_USER_STATUS&targetUser=${normalUser._id}&page=1&limit=10`,
      { headers: { Authorization: `Bearer ${superToken}` } }
    );
    const listBody = await listRes.json();

    assert(listRes.status === 200 && listBody.success === true, 'GET /api/admin/audit-logs returns 200 OK');
    assert(listBody.auditLogs.length >= 1, 'Filtered audit logs returned');
    const matched = listBody.auditLogs.find((l) => l._id === log1._id.toString());
    assert(Boolean(matched), 'Expected AuditLog entry found by action and targetUser');
    assert(
      matched?.admin?.password === undefined && matched?.targetUser?.password === undefined,
      'Populated admin and targetUser exclude password hashes'
    );
    assert(
      matched?.details?.password === undefined && matched?.details?.resetToken === undefined,
      'Sensitive keys (password, resetToken) scrubbed from audit details'
    );
    assert(
      matched?.details?.newStatus === 'suspended',
      'Safe audit metadata (newStatus) preserved'
    );

    // 3. Date range & invalid targetUser validation
    console.log('\n[3/3] Testing Date Range Filter & Input Validation...');
    const badTargetRes = await fetch(`${baseUrl}/api/admin/audit-logs?targetUser=not-an-objectid`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert(badTargetRes.status === 400, 'Invalid targetUser ObjectId rejected with 400');

    const today = new Date().toISOString().slice(0, 10);
    const dateRes = await fetch(
      `${baseUrl}/api/admin/audit-logs?startDate=${today}&endDate=${today}&search=${encodeURIComponent(testPrefix)}`,
      { headers: { Authorization: `Bearer ${superToken}` } }
    );
    const dateBody = await dateRes.json();
    assert(
      dateRes.status === 200 && dateBody.auditLogs.length === 2,
      'Date range and search filter return exact matching test logs'
    );
  } finally {
    if (server) {
      await new Promise((res) => server.close(res));
    }
    if (createdAuditIds.length > 0) {
      await AuditLog.deleteMany({ _id: { $in: createdAuditIds } });
    }
    if (createdUserIds.length > 0) {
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
