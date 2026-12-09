import app from '../server.js';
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

    const res = await fetch(`${started.baseUrl}/api/health`);
    const data = await res.json();

    assert(res.status === 200, 'GET /api/health returns HTTP 200');
    assert(data.status === 'ok', 'Response includes status: "ok"');
    assert(data.service === 'fintrack-api', 'Response includes service: "fintrack-api"');
    assert(data.database === 'connected', 'Response reports database: "connected"');
    assert(
      !JSON.stringify(data).includes('mongodb') && !JSON.stringify(data).includes('secret'),
      'Response exposes no credentials or connection strings'
    );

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
