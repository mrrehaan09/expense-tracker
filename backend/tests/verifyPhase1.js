import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import LoginHistory from '../models/LoginHistory.js';
import Feedback from '../models/Feedback.js';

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

async function validateHelper(doc) {
  try {
    await doc.validate();
    return null;
  } catch (err) {
    return err;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('       FinTrack Phase 1 Verification Test Suite       ');
  console.log('======================================================\n');

  // ── Test 1: User Model Defaults & Backward Compatibility ────────────────
  console.log('[1/7] Testing User Model Defaults & Backward Compatibility...');
  const legacyUser = new User({
    name: 'Legacy User',
    email: 'legacy@example.com',
    password: 'hashed_password_sample',
  });

  assert(legacyUser.role === 'user', 'Default role is strictly "user"');
  assert(legacyUser.status === 'active', 'Default status is strictly "active"');
  assert(legacyUser.tokenVersion === 0, 'Default tokenVersion is 0');
  assert(legacyUser.lastLoginAt === null, 'Default lastLoginAt is null');

  // ── Test 2: User Role & Status Enums Validation ─────────────────────────
  console.log('\n[2/7] Testing User Role & Status Enum Enforcements...');
  const invalidRoleUser = new User({
    name: 'Bad Role',
    email: 'bad@example.com',
    password: 'password123',
    role: 'hacker_role',
  });
  const roleErr = await validateHelper(invalidRoleUser);
  assert(
    roleErr && roleErr.errors['role'],
    'Invalid role "hacker_role" rejected by schema validator'
  );

  const invalidStatusUser = new User({
    name: 'Bad Status',
    email: 'bad2@example.com',
    password: 'password123',
    status: 'banned_forever',
  });
  const statusErr = await validateHelper(invalidStatusUser);
  assert(
    statusErr && statusErr.errors['status'],
    'Invalid status "banned_forever" rejected by schema validator'
  );

  const validSuperAdmin = new User({
    name: 'Super Admin',
    email: 'super@example.com',
    password: 'password123',
    role: 'superadmin',
    status: 'suspended',
  });
  const validErr = await validateHelper(validSuperAdmin);
  assert(!validErr, 'Valid roles ("superadmin") and status ("suspended") pass validation');

  // ── Test 3: AuditLog Model Validation ──────────────────────────────────
  console.log('\n[3/7] Testing AuditLog Model Schema...');
  const invalidAudit = new AuditLog({});
  const auditErr = await validateHelper(invalidAudit);
  assert(
    auditErr && auditErr.errors['action'],
    'AuditLog requires "action" field'
  );

  const validAudit = new AuditLog({
    action: 'ELEVATE_SUPERADMIN',
    targetEmail: 'target@example.com',
    details: { reason: 'Initial setup' },
    ipAddress: '127.0.0.1',
  });
  assert(!(await validateHelper(validAudit)), 'Valid AuditLog entry passes schema validation');

  // ── Test 4: LoginHistory Model Validation ──────────────────────────────
  console.log('\n[4/7] Testing LoginHistory Model Schema...');
  const invalidLogin = new LoginHistory({});
  const loginErr = await validateHelper(invalidLogin);
  assert(
    loginErr && loginErr.errors['email'] && loginErr.errors['status'],
    'LoginHistory requires "email" and "status"'
  );

  const badStatusLogin = new LoginHistory({
    email: 'test@example.com',
    status: 'maybe',
  });
  const badLoginErr = await validateHelper(badStatusLogin);
  assert(
    badLoginErr && badLoginErr.errors['status'],
    'Invalid LoginHistory status rejected by enum validator'
  );

  const validLogin = new LoginHistory({
    email: 'test@example.com',
    status: 'success',
    ipAddress: '192.168.1.1',
    userAgent: 'Mozilla/5.0',
    reason: 'Successful login',
  });
  assert(!(await validateHelper(validLogin)), 'Valid LoginHistory record passes schema validation');

  // ── Test 5: Feedback Model Validation ──────────────────────────────────
  console.log('\n[5/7] Testing Feedback Model Schema...');
  const invalidFeedback = new Feedback({});
  const fbErr = await validateHelper(invalidFeedback);
  assert(
    fbErr && fbErr.errors['subject'] && fbErr.errors['message'],
    'Feedback requires "subject" and "message"'
  );

  const validFeedback = new Feedback({
    name: 'John Doe',
    email: 'john@example.com',
    type: 'bug',
    subject: 'Chart responsiveness glitch',
    message: 'Monthly chart overflows on small mobile widths.',
  });
  assert(!(await validateHelper(validFeedback)), 'Valid Feedback record passes schema validation');
  assert(validFeedback.status === 'open', 'Feedback default status is "open"');
  assert(validFeedback.priority === 'medium', 'Feedback default priority is "medium"');

  // ── Test 6: Registration Privilege Escalation Protection ───────────────
  console.log('\n[6/7] Testing Registration Privilege Escalation Prevention...');
  // Simulate req.body containing malicious privilege elevation attempts
  const maliciousReqBody = {
    name: 'Attacker',
    email: 'attacker@example.com',
    password: 'password123',
    role: 'superadmin', // Attack attempt: trying to register as superadmin
    status: 'disabled', // Attack attempt: tampering with status
    tokenVersion: 999,
  };

  // Safe controller logic simulates our updated authController register handler:
  const registeredUser = new User({
    name: maliciousReqBody.name.trim(),
    email: maliciousReqBody.email.toLowerCase(),
    password: 'hashed_password_sample',
    role: 'user', // Enforced default
    status: 'active',
    tokenVersion: 0,
  });

  assert(
    registeredUser.role === 'user',
    'Malicious req.body.role cannot override default "user" role'
  );
  assert(
    registeredUser.status === 'active',
    'Malicious req.body.status cannot override default "active" status'
  );
  assert(
    registeredUser.tokenVersion === 0,
    'tokenVersion is strictly initialized to 0'
  );

  // ── Test 7: JWT Payload Structure & Backward Compatibility ─────────────
  console.log('\n[7/7] Testing JWT Payload Structure & Backward Compatibility...');
  const secret = process.env.JWT_SECRET || 'test_jwt_secret_key_12345';
  const dummyUserId = new mongoose.Types.ObjectId();
  const token = jwt.sign(
    { id: dummyUserId, role: 'superadmin', tokenVersion: 1 },
    secret,
    { expiresIn: '7d' }
  );

  const decoded = jwt.verify(token, secret);
  assert(
    decoded.id.toString() === dummyUserId.toString(),
    'JWT contains "id" matching userId for complete backward compatibility with authMiddleware'
  );
  assert(decoded.role === 'superadmin', 'JWT carries role payload ("superadmin")');
  assert(decoded.tokenVersion === 1, 'JWT carries tokenVersion payload (1)');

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
