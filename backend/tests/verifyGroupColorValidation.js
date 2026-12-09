import bcrypt from 'bcryptjs';
import app from '../server.js';
import User from '../models/User.js';
import Group from '../models/Group.js';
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
    const user = await User.create({
      name: 'Group Color QA',
      email: `group_color_${Date.now()}@example.com`,
      password: hash,
      role: 'user',
      status: 'active',
      hasPassword: true,
      authProviders: ['local'],
    });
    const token = generateAuthToken(user._id, user.role, 0);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    console.log('\n[1/3] Testing POST /api/groups color validation...');

    // Missing color -> default #4F46E5
    const defaultRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Default Color Group' }),
    });
    const defaultData = await defaultRes.json();
    assert(defaultRes.status === 201, 'Create without color returns 201');
    assert(defaultData.group?.color === '#4F46E5', 'Missing color defaults to #4F46E5');

    // Lowercase hex -> normalized uppercase
    const lowerRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Lowercase Hex Group', color: ' #e87935 ' }),
    });
    const lowerData = await lowerRes.json();
    assert(lowerRes.status === 201, 'Create with lowercase hex returns 201');
    assert(lowerData.group?.color === '#E87935', 'Lowercase hex normalized to #E87935');

    // Invalid colors on create
    for (const badColor of ['red', '#FFF', '#GGGGGG', 'rgb(0,0,0)', '', '   ', 123, null]) {
      const badRes = await fetch(`${baseUrl}/api/groups`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: 'Bad Color Group', color: badColor }),
      });
      assert(badRes.status === 400, `Create rejects invalid color (${JSON.stringify(badColor)}) with 400`);
    }

    console.log('\n[2/3] Testing PUT /api/groups/:id color validation...');
    const groupId = lowerData.group._id;

    // Partial update without color -> preserves existing color
    const partialRes = await fetch(`${baseUrl}/api/groups/${groupId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ title: 'Updated Title Only' }),
    });
    const partialData = await partialRes.json();
    assert(partialRes.status === 200, 'Partial update without color returns 200');
    assert(partialData.group?.color === '#E87935', 'Partial update preserves existing color');

    // Invalid update must not modify stored group
    for (const badColor of ['blue', '#123', '#12345G', 'url(x)', '', null]) {
      const badUpdateRes = await fetch(`${baseUrl}/api/groups/${groupId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ title: 'Should Not Save', color: badColor }),
      });
      assert(
        badUpdateRes.status === 400,
        `Update rejects invalid color (${JSON.stringify(badColor)}) with 400`
      );
    }

    const storedGroup = await Group.findById(groupId).lean();
    assert(storedGroup.title === 'Updated Title Only', 'Invalid update did not modify stored title');
    assert(storedGroup.color === '#E87935', 'Invalid update did not modify stored color');

    // Valid uppercase update
    const validUpdateRes = await fetch(`${baseUrl}/api/groups/${groupId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ color: '#10b981' }),
    });
    const validUpdateData = await validUpdateRes.json();
    assert(validUpdateRes.status === 200, 'Valid hex update returns 200');
    assert(validUpdateData.group?.color === '#10B981', 'Updated hex normalized to #10B981');

    console.log('\n[3/3] Cleaning up...');
    await Group.deleteMany({ user: user._id });
    await User.deleteOne({ _id: user._id });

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
