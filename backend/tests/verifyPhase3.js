import mongoose from 'mongoose';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

import User from '../models/User.js';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import AuditLog from '../models/AuditLog.js';
import LoginHistory from '../models/LoginHistory.js';
import Feedback from '../models/Feedback.js';

import {
  getAdminMetrics,
  getAdminUsers,
  getAdminUserById,
  getAdminUserTransactions,
  updateAdminUserStatus,
  resetAdminUserPassword,
  getAdminFeedback,
  updateAdminFeedback,
} from '../controllers/adminController.js';

import { requireSuperAdmin } from '../middleware/adminMiddleware.js';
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

// Mock Express req, res helpers
function createMockReqRes({
  query = {},
  params = {},
  body = {},
  user = null,
  ip = '127.0.0.1',
  headers = {},
} = {}) {
  const req = {
    query,
    params,
    body,
    user,
    ip,
    headers,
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
  console.log('       FinTrack Phase 3 Verification Test Suite       ');
  console.log('       (Secure Admin API Suite & Analytics)           ');
  console.log('======================================================\n');

  const dbName = await connectTestDb();
  console.log(`Connected safely to isolated test database: ${dbName}\n`);

  const testPrefix = `p3_test_${Date.now()}`;
  let superAdminUser;
  let normalUser;
  let targetUser;
  let testGroup;
  let testFeedback;

  try {
    // ── Setup Test Data in MongoDB ──────────────────────────────────────────
    const hashedPwd = await bcrypt.hash('Password123!', 10);

    superAdminUser = await User.create({
      name: 'Super Admin Test',
      email: `${testPrefix}_super@example.com`,
      password: hashedPwd,
      role: 'superadmin',
      status: 'active',
      tokenVersion: 0,
    });

    normalUser = await User.create({
      name: 'Normal User Test',
      email: `${testPrefix}_normal@example.com`,
      password: hashedPwd,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
    });

    targetUser = await User.create({
      name: 'Target Account',
      email: `${testPrefix}_target@example.com`,
      password: hashedPwd,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
    });

    testGroup = await Group.create({
      user: targetUser._id,
      title: 'Target Group Trip',
      color: '#4f46e5',
    });

    await Expense.create([
      {
        user: targetUser._id,
        group: testGroup._id,
        title: 'Flight Ticket',
        amount: 8500,
        type: 'expense',
        category: 'Travel & Transport',
      },
      {
        user: targetUser._id,
        title: 'Monthly Salary',
        amount: 50000,
        type: 'income',
        category: 'Salary',
      },
    ]);

    await LoginHistory.create({
      user: targetUser._id,
      email: targetUser.email,
      status: 'success',
      reason: 'Test Login',
      ipAddress: '127.0.0.1',
    });

    testFeedback = await Feedback.create({
      user: targetUser._id,
      name: targetUser.name,
      email: targetUser.email,
      type: 'bug',
      subject: 'Sample Bug Report',
      message: 'This is a test bug report message for admin triage.',
      status: 'open',
      priority: 'high',
    });

    // ── Test 1: requireSuperAdmin Gatekeeper ────────────────────────────────
    console.log('[1/8] Testing requireSuperAdmin Gatekeeper Protection...');
    {
      const normalCtx = createMockReqRes({ user: normalUser });
      requireSuperAdmin(normalCtx.req, normalCtx.res, normalCtx.next);
      assert(
        normalCtx.res.statusCode === 403 && !normalCtx.wasNextCalled(),
        'Normal user blocked from Super Admin route with 403 Forbidden'
      );

      const superCtx = createMockReqRes({ user: superAdminUser });
      requireSuperAdmin(superCtx.req, superCtx.res, superCtx.next);
      assert(
        superCtx.wasNextCalled(),
        'Super Admin authorized through requireSuperAdmin'
      );
    }

    // ── Test 2: GET /api/admin/metrics ──────────────────────────────────────
    console.log('\n[2/8] Testing GET /api/admin/metrics Aggregations...');
    {
      const { req, res } = createMockReqRes({ user: superAdminUser });
      await getAdminMetrics(req, res);

      assert(res.statusCode === 200, 'getAdminMetrics returns HTTP 200');
      assert(res.jsonData.success === true, 'Response carries success: true');
      const m = res.jsonData.metrics;

      assert(m.users.total >= 3, 'Metrics reports total users accurately');
      assert(typeof m.users.byStatus.active === 'number', 'Metrics breaks down users by status');
      assert(typeof m.users.byRole.superadmin === 'number', 'Metrics breaks down users by role');
      assert(Array.isArray(m.users.monthlyRegistrations), 'Monthly registration trends provided');
      assert(m.financials.totalTransactions >= 2, 'Financial metrics aggregates transaction count');
      assert(m.financials.totalIncome >= 50000, 'Financial metrics calculates total income');
      assert(m.financials.totalExpense >= 8500, 'Financial metrics calculates total expense');
      assert(
        m.financials.netBalance === m.financials.totalIncome - m.financials.totalExpense,
        'Net balance accurately reflects income minus expense'
      );
      assert(Array.isArray(m.activity.dailyLogins), 'Daily login activity telemetry aggregated');
    }

    // ── Test 3: GET /api/admin/users Directory & Password Exclusion ─────────
    console.log('\n[3/8] Testing GET /api/admin/users Directory & Password Safety...');
    {
      const { req, res } = createMockReqRes({
        user: superAdminUser,
        query: { search: testPrefix, page: 1, limit: 10 },
      });
      await getAdminUsers(req, res);

      assert(res.statusCode === 200, 'getAdminUsers returns HTTP 200');
      assert(res.jsonData.pagination.total >= 3, 'Pagination total reflects filtered count');
      assert(Array.isArray(res.jsonData.users), 'Users directory returned as array');

      // Verify strict password hash exclusion
      const hasPasswordLeaked = res.jsonData.users.some((u) => u.password !== undefined);
      assert(!hasPasswordLeaked, 'CRITICAL: Password and password hashes are strictly excluded from user list');

      // Verify per-user transaction and group counts
      const foundTarget = res.jsonData.users.find((u) => u._id.toString() === targetUser._id.toString());
      assert(foundTarget && foundTarget.transactionCount === 2, 'Per-user transaction count accurately aggregated');
      assert(foundTarget && foundTarget.groupCount === 1, 'Per-user group count accurately aggregated');
    }

    // ── Test 4: GET /api/admin/users/:id Dossier ────────────────────────────
    console.log('\n[4/8] Testing GET /api/admin/users/:id User Dossier...');
    {
      // 4.1 Invalid ID check
      const badIdCtx = createMockReqRes({ user: superAdminUser, params: { id: 'invalid-id' } });
      await getAdminUserById(badIdCtx.req, badIdCtx.res);
      assert(badIdCtx.res.statusCode === 400, 'Invalid user ID format rejected with 400 Bad Request');

      // 4.2 Valid user dossier lookup
      const { req, res } = createMockReqRes({
        user: superAdminUser,
        params: { id: targetUser._id.toString() },
      });
      await getAdminUserById(req, res);

      assert(res.statusCode === 200, 'getAdminUserById returns HTTP 200');
      assert(res.jsonData.user.password === undefined, 'Password strictly excluded from user dossier');
      assert(res.jsonData.user.financialSummary.totalIncome === 50000, 'Dossier financial summary calculated correctly');
      assert(res.jsonData.user.financialSummary.totalExpense === 8500, 'Dossier total expense calculated correctly');
      assert(res.jsonData.user.groups.length === 1, 'Dossier groups loaded');
      assert(res.jsonData.user.recentLogins.length >= 1, 'Dossier recent login telemetry attached');
    }

    // ── Test 5: GET /api/admin/users/:id/transactions with AuditLog ────────
    console.log('\n[5/8] Testing GET /api/admin/users/:id/transactions & AuditLog Tracking...');
    {
      const { req, res } = createMockReqRes({
        user: superAdminUser,
        params: { id: targetUser._id.toString() },
        query: { limit: 10 },
      });
      await getAdminUserTransactions(req, res);

      assert(res.statusCode === 200, 'getAdminUserTransactions returns HTTP 200');
      assert(res.jsonData.transactions.length === 2, 'Individual transaction history returned');

      // Verify AuditLog record was created for sensitive ledger inspection
      const auditEntry = await AuditLog.findOne({
        action: 'VIEW_USER_TRANSACTIONS',
        targetUser: targetUser._id,
      });
      assert(auditEntry !== null, 'Sensitive ledger access recorded in AuditLog');
      assert(
        auditEntry.admin.toString() === superAdminUser._id.toString(),
        'AuditLog correctly identifies the acting Super Admin'
      );
    }

    // ── Test 6: PATCH /api/admin/users/:id/status & Token Revocation ────────
    console.log('\n[6/8] Testing PATCH /api/admin/users/:id/status & Token Revocation...');
    {
      // 6.1 Super Admin cannot suspend themselves
      const selfSuspendCtx = createMockReqRes({
        user: superAdminUser,
        params: { id: superAdminUser._id.toString() },
        body: { status: 'suspended' },
      });
      await updateAdminUserStatus(selfSuspendCtx.req, selfSuspendCtx.res);
      assert(
        selfSuspendCtx.res.statusCode === 400,
        'Super Admin self-suspension prevented with 400 Bad Request'
      );

      // 6.2 Suspend target user and revoke active tokens
      const initialTokenVersion = targetUser.tokenVersion || 0;
      const suspendCtx = createMockReqRes({
        user: superAdminUser,
        params: { id: targetUser._id.toString() },
        body: { status: 'suspended', reason: 'Security review' },
      });
      await updateAdminUserStatus(suspendCtx.req, suspendCtx.res);

      assert(suspendCtx.res.statusCode === 200, 'updateAdminUserStatus returns HTTP 200');

      // Verify DB updates
      const updatedUser = await User.findById(targetUser._id);
      assert(updatedUser.status === 'suspended', 'User status updated to suspended');
      assert(
        updatedUser.tokenVersion === initialTokenVersion + 1,
        'tokenVersion incremented to immediately revoke active sessions'
      );

      // Verify AuditLog
      const statusAudit = await AuditLog.findOne({
        action: 'UPDATE_USER_STATUS',
        targetUser: targetUser._id,
      });
      assert(statusAudit !== null, 'Status update logged in AuditLog');
      assert(statusAudit.details.newStatus === 'suspended', 'AuditLog records target status');
    }

    // ── Test 7: POST /api/admin/users/:id/reset-password ───────────────────
    console.log('\n[7/8] Testing POST /api/admin/users/:id/reset-password (Token Flow)...');
    {
      const prevTokenVersion = (await User.findById(targetUser._id)).tokenVersion;
      const resetCtx = createMockReqRes({
        user: superAdminUser,
        params: { id: targetUser._id.toString() },
        body: { reason: 'User forgot password' },
      });
      await resetAdminUserPassword(resetCtx.req, resetCtx.res);

      assert(resetCtx.res.statusCode === 200, 'resetAdminUserPassword returns HTTP 200');
      assert(
        resetCtx.res.jsonData.temporaryPassword === undefined &&
          resetCtx.res.jsonData.resetToken === undefined &&
          resetCtx.res.jsonData.token === undefined,
        'CRITICAL: Response NEVER returns temporaryPassword or raw reset token'
      );

      // Verify token hash stored, 15m expiry set, and tokenVersion incremented atomically
      const passUpdatedUser = await User.findById(targetUser._id);
      assert(
        typeof passUpdatedUser.resetPasswordToken === 'string' &&
          /^[a-f0-9]{64}$/.test(passUpdatedUser.resetPasswordToken),
        'User stores 64-char SHA-256 resetPasswordToken hash in DB'
      );
      assert(
        passUpdatedUser.resetPasswordExpires instanceof Date &&
          passUpdatedUser.resetPasswordExpires.getTime() > Date.now(),
        'User stores future resetPasswordExpires timestamp'
      );
      assert(
        passUpdatedUser.tokenVersion === prevTokenVersion + 1,
        'tokenVersion incremented on password reset initiation to disconnect existing sessions'
      );

      // Verify AuditLog NEVER leaks password or raw token
      const resetAudit = await AuditLog.findOne({
        action: 'INITIATE_PASSWORD_RESET',
        targetUser: targetUser._id,
      });
      assert(resetAudit !== null, 'Password reset initiation recorded in AuditLog');
      assert(
        resetAudit.details.password === undefined &&
          resetAudit.details.hash === undefined &&
          resetAudit.details.token === undefined,
        'CRITICAL: AuditLog NEVER contains plaintext password, hash, or reset token'
      );
    }

    // ── Test 8: GET & PATCH /api/admin/feedback ────────────────────────────
    console.log('\n[8/8] Testing Feedback Triage & Resolution APIs...');
    {
      // 8.1 List feedback
      const listFeedbackCtx = createMockReqRes({
        user: superAdminUser,
        query: { status: 'open', search: testPrefix },
      });
      await getAdminFeedback(listFeedbackCtx.req, listFeedbackCtx.res);
      assert(listFeedbackCtx.res.statusCode === 200, 'getAdminFeedback returns HTTP 200');
      assert(listFeedbackCtx.res.jsonData.feedback.length >= 1, 'Feedback list retrieved successfully');

      // 8.2 Update feedback status to resolved
      const updateFeedbackCtx = createMockReqRes({
        user: superAdminUser,
        params: { id: testFeedback._id.toString() },
        body: { status: 'resolved', adminNotes: 'Addressed in update' },
      });
      await updateAdminFeedback(updateFeedbackCtx.req, updateFeedbackCtx.res);
      assert(updateFeedbackCtx.res.statusCode === 200, 'updateAdminFeedback returns HTTP 200');

      const updatedFb = await Feedback.findById(testFeedback._id);
      assert(updatedFb.status === 'resolved', 'Feedback status updated to resolved');
      assert(
        updatedFb.resolvedBy.toString() === superAdminUser._id.toString(),
        'resolvedBy set to acting Super Admin'
      );
      assert(updatedFb.resolvedAt !== null, 'resolvedAt timestamp recorded');

      const fbAudit = await AuditLog.findOne({
        action: 'UPDATE_FEEDBACK',
        'details.feedbackId': testFeedback._id,
      });
      assert(fbAudit !== null, 'Feedback update action recorded in AuditLog');
    }

  } finally {
    // ── Cleanup Test Documents ─────────────────────────────────────────────
    console.log('\nCleaning up test records from database...');
    if (superAdminUser?._id) await User.deleteOne({ _id: superAdminUser._id });
    if (normalUser?._id) await User.deleteOne({ _id: normalUser._id });
    if (targetUser?._id) {
      await Expense.deleteMany({ user: targetUser._id });
      await Group.deleteMany({ user: targetUser._id });
      await LoginHistory.deleteMany({ user: targetUser._id });
      await Feedback.deleteMany({ user: targetUser._id });
      await AuditLog.deleteMany({ targetUser: targetUser._id });
      await User.deleteOne({ _id: targetUser._id });
    }
    if (testFeedback?._id) {
      await AuditLog.deleteMany({ 'details.feedbackId': testFeedback._id });
    }
    await AuditLog.deleteMany({ targetEmail: { $regex: `^${testPrefix}` } });
    await disconnectTestDb();
    console.log('Database connection closed cleanly.');
  }

  // ── Summary ──────────────────────────────────────────────────────────────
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
  if (mongoose.connection.readyState !== 0) {
    mongoose.disconnect();
  }
  process.exit(1);
});
