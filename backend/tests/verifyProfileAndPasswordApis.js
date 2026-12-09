import bcrypt from 'bcryptjs';
import app from '../server.js';
import User from '../models/User.js';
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

    const unique = Date.now();
    const testEmail = `profile_test_${unique}@example.com`;
    const googleOnlyEmail = `google_only_${unique}@example.com`;

    const initialPassword = 'Password123!';
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(initialPassword, salt);

    const user = await User.create({
      name: 'Initial User',
      email: testEmail,
      password: hashedPassword,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
      authProviders: ['local'],
      hasPassword: true,
    });

    const googleOnlyUser = await User.create({
      name: 'Google Only User',
      email: googleOnlyEmail,
      googleId: `google_sub_${unique}`,
      googleEmail: googleOnlyEmail,
      role: 'user',
      status: 'active',
      tokenVersion: 0,
      authProviders: ['google'],
      hasPassword: false,
      emailVerified: true,
    });

    let token = generateAuthToken(user._id, user.role, user.tokenVersion);
    const googleToken = generateAuthToken(
      googleOnlyUser._id,
      googleOnlyUser.role,
      googleOnlyUser.tokenVersion
    );

    console.log('\n[1/3] Testing PUT /api/auth/profile...');

    // Unauthorized request
    const unauthRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'No Auth' }),
    });
    assert(unauthRes.status === 401, 'Unauthorized profile update is rejected with 401');

    // Invalid names
    for (const invalidName of [123, '', '   ', 'A', 'X'.repeat(81)]) {
      const res = await fetch(`${baseUrl}/api/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: invalidName }),
      });
      assert(res.status === 400, `Invalid name (${typeof invalidName}) rejected with 400`);
    }

    // Successful update + forbidden field injection attempt
    const updateRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: '  Updated Name  ',
        email: 'hacked@example.com',
        role: 'superadmin',
        status: 'suspended',
        authProviders: ['local', 'google'],
        password: 'hackedpassword',
        tokenVersion: 999,
      }),
    });
    const updateData = await updateRes.json();
    assert(updateRes.status === 200, 'Valid profile update returns 200');
    assert(updateData.user?.name === 'Updated Name', 'Returned user name is trimmed');
    assert(updateData.user?.email === testEmail, 'Email cannot be changed via profile update');
    assert(updateData.user?.role === 'user', 'Role cannot be escalated via profile update');
    assert(updateData.user?.password === undefined, 'Password hash is never returned');

    const dbUserAfterProfile = await User.findById(user._id).lean();
    assert(dbUserAfterProfile.name === 'Updated Name', 'DB name updated');
    assert(dbUserAfterProfile.role === 'user', 'DB role unchanged');
    assert(dbUserAfterProfile.status === 'active', 'DB status unchanged');
    assert(dbUserAfterProfile.tokenVersion === 0, 'DB tokenVersion unchanged');

    console.log('\n[2/3] Testing POST /api/auth/change-password...');

    // Wrong current password
    const wrongCurrentRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword1!',
        newPassword: 'NewPassword123!',
        confirmPassword: 'NewPassword123!',
      }),
    });
    assert(wrongCurrentRes.status === 401, 'Wrong current password rejected with 401');

    // Mismatched confirmation
    const mismatchRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: 'NewPassword123!',
        confirmPassword: 'DifferentPassword123!',
      }),
    });
    assert(mismatchRes.status === 400, 'Mismatched confirmation rejected with 400');

    // Weak new password
    const weakRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: 'weak',
        confirmPassword: 'weak',
      }),
    });
    assert(weakRes.status === 400, 'Weak new password rejected with 400');

    // Password reuse
    const reuseRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: initialPassword,
        confirmPassword: initialPassword,
      }),
    });
    assert(reuseRes.status === 400, 'Reusing current password rejected with 400');

    // Successful password change
    const newPassword = 'NewStrongPassword123!';
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword,
        confirmPassword: newPassword,
      }),
    });
    const changeData = await changeRes.json();
    assert(changeRes.status === 200, 'Valid password change returns 200');
    assert(typeof changeData.token === 'string' && changeData.token.length > 0, 'New JWT token returned');
    assert(changeData.user?.password === undefined, 'Password hash is never returned');

    // Old token invalidated
    const oldTokenMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert(oldTokenMeRes.status === 401, 'Old JWT is invalidated after password change');

    // New token works
    const newTokenMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${changeData.token}` },
    });
    assert(newTokenMeRes.status === 200, 'New JWT works on protected routes');

    // AuditLog recorded
    const auditEntry = await AuditLog.findOne({
      targetUser: user._id,
      action: 'CHANGE_PASSWORD',
    }).lean();
    assert(Boolean(auditEntry), 'AuditLog records CHANGE_PASSWORD');

    console.log('\n[3/3] Testing Google-only account compatibility...');
    const googleChangeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${googleToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'AnyPassword123!',
        newPassword: 'NewPassword123!',
        confirmPassword: 'NewPassword123!',
      }),
    });
    const googleChangeData = await googleChangeRes.json();
    assert(
      googleChangeRes.status === 400 && googleChangeData.code === 'NO_LOCAL_PASSWORD',
      'Google-only account without local password is directed to set-password'
    );

    // Cleanup test users and audit logs
    await AuditLog.deleteMany({ targetUser: { $in: [user._id, googleOnlyUser._id] } });
    await User.deleteMany({ _id: { $in: [user._id, googleOnlyUser._id] } });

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
