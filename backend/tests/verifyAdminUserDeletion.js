import bcrypt from 'bcryptjs';
import app from '../server.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import Group from '../models/Group.js';
import PendingAuthLink from '../models/PendingAuthLink.js';
import LoginHistory from '../models/LoginHistory.js';
import Feedback from '../models/Feedback.js';
import AuditLog from '../models/AuditLog.js';
import { generateAuthToken } from '../utils/userAuthHelper.js';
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
  let server;
  try {
    await connectTestDb();
    const started = await startEphemeralServer(app);
    server = started.server;
    const baseUrl = started.baseUrl;

    const hash = await bcrypt.hash('Password123!', 10);
    const unique = Date.now();

    const superAdmin = await User.create({
      name: 'Super Admin',
      email: `sa_del_${unique}@example.com`,
      password: hash,
      role: 'superadmin',
      status: 'active',
      hasPassword: true,
      authProviders: ['local'],
    });
    const normalUser = await User.create({
      name: 'Normal User',
      email: `norm_del_${unique}@example.com`,
      password: hash,
      role: 'user',
      status: 'active',
      hasPassword: true,
      authProviders: ['local'],
    });
    const targetUser = await User.create({
      name: 'Target User',
      email: `target_del_${unique}@example.com`,
      password: hash,
      role: 'user',
      status: 'active',
      hasPassword: true,
      authProviders: ['local'],
    });

    const saToken = generateAuthToken(superAdmin._id, 'superadmin', 0);
    const normToken = generateAuthToken(normalUser._id, 'user', 0);
    const targetToken = generateAuthToken(targetUser._id, 'user', 0);

    // Seed targetUser data + normalUser data (must remain intact)
    const targetGroup = await Group.create({ user: targetUser._id, title: 'Target Group' });
    await Expense.create({
      user: targetUser._id,
      group: targetGroup._id,
      title: 'Target Expense',
      amount: 500,
      type: 'expense',
      category: 'Food & Dining',
    });
    await PendingAuthLink.create({
      tokenHash: `hash_${unique}`,
      userId: targetUser._id,
      googleId: `g_${unique}`,
      googleEmail: targetUser.email,
      expiresAt: new Date(Date.now() + 60000),
    });
    await LoginHistory.create({ user: targetUser._id, email: targetUser.email, status: 'success' });
    await Feedback.create({ user: targetUser._id, subject: 'Hi', message: 'Test' });

    const otherGroup = await Group.create({ user: normalUser._id, title: 'Other Group' });
    await Expense.create({
      user: normalUser._id,
      group: otherGroup._id,
      title: 'Other Expense',
      amount: 900,
      type: 'expense',
      category: 'Other',
    });

    // 1. Unauthenticated rejected
    const unauthRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}`, { method: 'DELETE' });
    assert(unauthRes.status === 401, 'Unauthenticated delete rejected with 401');

    // 2. Normal user rejected
    const normRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${normToken}` },
    });
    assert(normRes.status === 403, 'Normal user delete rejected with 403');

    // 3. Self-deletion blocked
    const selfRes = await fetch(`${baseUrl}/api/admin/users/${superAdmin._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${saToken}` },
    });
    assert(selfRes.status === 400, 'Self-deletion blocked with 400');

    // 4. Superadmin deletes targetUser
    const delRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${saToken}` },
    });
    assert(delRes.status === 200, 'Superadmin deletes eligible user with 200');

    // 5. Cascade deletion & other user preservation
    assert((await User.findById(targetUser._id)) === null, 'Target user deleted');
    assert((await Expense.countDocuments({ user: targetUser._id })) === 0, 'Target expenses deleted');
    assert((await Group.countDocuments({ user: targetUser._id })) === 0, 'Target groups deleted');
    assert((await PendingAuthLink.countDocuments({ userId: targetUser._id })) === 0, 'Target auth links deleted');
    assert((await LoginHistory.countDocuments({ user: targetUser._id })) === 0, 'Target login history deleted');
    assert((await Feedback.countDocuments({ user: targetUser._id })) === 0, 'Target feedback deleted');

    assert((await Expense.countDocuments({ user: normalUser._id })) === 1, 'Other user expenses intact');
    assert((await Group.countDocuments({ user: normalUser._id })) === 1, 'Other user groups intact');

    // 6. Deleted user token & login rejected
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${targetToken}` },
    });
    assert(meRes.status === 401, 'Deleted user JWT rejected with 401');

    // 7. AuditLog recorded
    const audit = await AuditLog.findOne({ targetUser: targetUser._id, action: 'DELETE_USER' }).lean();
    assert(Boolean(audit), 'AuditLog records DELETE_USER');

    // 8. Repeated deletion returns 404
    const repeatRes = await fetch(`${baseUrl}/api/admin/users/${targetUser._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${saToken}` },
    });
    assert(repeatRes.status === 404, 'Repeated deletion returns 404');

    // Cleanup
    await Expense.deleteMany({ user: normalUser._id });
    await Group.deleteMany({ user: normalUser._id });
    await AuditLog.deleteMany({ targetUser: targetUser._id });
    await User.deleteMany({ _id: { $in: [superAdmin._id, normalUser._id] } });

    console.log(`\nResults: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('Test suite error:', err);
    process.exitCode = 1;
  } finally {
    if (server) server.close();
    await disconnectTestDb();
  }
}

runTests();
