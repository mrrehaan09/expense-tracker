import http from 'http';
import app from '../server.js';
import {
  normalizeOrigin,
  parseConfiguredOrigins,
  isOriginAllowed,
  createCorsOptions,
} from '../utils/corsConfig.js';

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

async function httpRequest(baseUrl, path, { method = 'GET', headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, { method, headers });
  const headerObj = {};
  res.headers.forEach((value, key) => {
    headerObj[key.toLowerCase()] = value;
  });
  let body = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, headers: headerObj, body };
}

async function runTests() {
  console.log('\n======================================================');
  console.log('       FinTrack Production CORS Security Suite        ');
  console.log('======================================================\n');

  // ── 1. Origin Normalization & Wildcard Rejection ─────────────────────────
  console.log('[1/4] Testing URL Normalization & Wildcard Rejection...');
  assert(
    normalizeOrigin('https://fintrack.vercel.app/') === 'https://fintrack.vercel.app',
    'Strips trailing slash using URL API'
  );
  assert(
    normalizeOrigin('https://FinTrack.Example.COM///') === 'https://fintrack.example.com',
    'Lowercases hostname and normalizes multiple trailing slashes'
  );
  assert(normalizeOrigin('*') === null, 'Rejects bare wildcard "*"');
  assert(
    normalizeOrigin('https://*.vercel.app') === null,
    'Rejects wildcard subdomain pattern "https://*.vercel.app"'
  );
  assert(
    normalizeOrigin('https://fintrack.vercel.app/login') === null,
    'Rejects URL with non-root path'
  );
  assert(normalizeOrigin('null') === null, 'Rejects string "null" origin');
  assert(normalizeOrigin('ftp://fintrack.vercel.app') === null, 'Rejects non-HTTP(S) scheme');

  // ── 2. Policy Helper Unit Checks ─────────────────────────────────────────
  console.log('\n[2/4] Testing parseConfiguredOrigins & isOriginAllowed...');
  const prodEnv = {
    NODE_ENV: 'production',
    CLIENT_URL: 'https://fintrack-app.vercel.app/, https://fintrack.in',
    FRONTEND_URL: 'https://app.fintrack.in, *, http://localhost:5173',
  };
  const parsedProd = parseConfiguredOrigins(prodEnv);
  assert(parsedProd.isProduction === true, 'Detects NODE_ENV=production');
  assert(
    parsedProd.allowedOrigins.length === 3 &&
      parsedProd.allowedOrigins.includes('https://fintrack-app.vercel.app') &&
      parsedProd.allowedOrigins.includes('https://fintrack.in') &&
      parsedProd.allowedOrigins.includes('https://app.fintrack.in'),
    'Includes all valid comma-separated normalized origins from CLIENT_URL & FRONTEND_URL'
  );
  assert(
    parsedProd.rejectedEntries.includes('*') &&
      parsedProd.rejectedEntries.includes('http://localhost:5173'),
    'Rejects wildcard "*" and loopback entries in production allowlist'
  );
  assert(
    isOriginAllowed('https://fintrack-app.vercel.app', prodEnv) === true,
    'Allows exact explicit production origin'
  );
  assert(
    isOriginAllowed('https://evil.vercel.app', prodEnv) === false,
    'Blocks malicious *.vercel.app subdomain in production'
  );
  assert(
    isOriginAllowed('https://vercel.app', prodEnv) === false,
    'Blocks root vercel.app in production'
  );
  assert(
    isOriginAllowed('http://localhost:5173', prodEnv) === false &&
      isOriginAllowed('http://127.0.0.1:5173', prodEnv) === false,
    'Blocks localhost and 127.0.0.1 in production'
  );
  assert(
    isOriginAllowed('https://untrusted.com', prodEnv) === false,
    'Blocks untrusted external origin in production'
  );
  assert(isOriginAllowed(undefined, prodEnv) === true, 'Allows originless requests in production');
  assert(isOriginAllowed('null', prodEnv) === false, 'Blocks opaque "null" origin');

  const devEnv = { NODE_ENV: 'development', CLIENT_URL: '', FRONTEND_URL: '' };
  assert(
    isOriginAllowed('http://localhost:5173', devEnv) === true &&
      isOriginAllowed('http://localhost:8085', devEnv) === true &&
      isOriginAllowed('http://127.0.0.1:4173', devEnv) === true,
    'Allows localhost and 127.0.0.1 on arbitrary HTTP ports in development'
  );
  assert(
    isOriginAllowed('https://untrusted-dev.com', devEnv) === false &&
      isOriginAllowed('https://random.vercel.app', devEnv) === false,
    'Rejects unrelated external domains in development too'
  );

  // Ensure createCorsOptions invokes callback(null, false) without throwing an Error
  const prodCorsOpts = createCorsOptions(() => prodEnv);
  await new Promise((resolve) => {
    prodCorsOpts.origin('https://evil.vercel.app', (err, allowed) => {
      assert(err === null && allowed === false, 'Blocked origin yields callback(null, false)');
      resolve();
    });
  });

  // ── 3. Live HTTP Express Integration Tests (Production) ──────────────────
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    CLIENT_URL: process.env.CLIENT_URL,
    FRONTEND_URL: process.env.FRONTEND_URL,
  };

  let server;
  try {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    console.log('\n[3/4] Testing Live HTTP CORS Enforcement in Production Mode...');
    process.env.NODE_ENV = 'production';
    process.env.CLIENT_URL = 'https://fintrack-prod.vercel.app/, https://custom.fintrack.in';
    process.env.FRONTEND_URL = 'https://portal.fintrack.in/';

    const allowedGet = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'https://fintrack-prod.vercel.app' },
    });
    assert(allowedGet.status === 200, 'Allowed production origin GET / returns HTTP 200');
    assert(
      allowedGet.headers['access-control-allow-origin'] === 'https://fintrack-prod.vercel.app',
      'Returns exact Access-Control-Allow-Origin for configured CLIENT_URL'
    );
    assert(
      allowedGet.headers['access-control-allow-credentials'] === 'true',
      'Returns Access-Control-Allow-Credentials: true for allowed origin'
    );

    const preflightAllowed = await httpRequest(baseUrl, '/api/auth/login', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://portal.fintrack.in',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization',
      },
    });
    assert(
      preflightAllowed.status === 204,
      'Allowed production origin OPTIONS preflight returns HTTP 204'
    );
    assert(
      preflightAllowed.headers['access-control-allow-origin'] === 'https://portal.fintrack.in',
      'Preflight returns exact Access-Control-Allow-Origin for FRONTEND_URL'
    );
    assert(
      preflightAllowed.headers['access-control-allow-credentials'] === 'true' &&
        (preflightAllowed.headers['access-control-allow-headers'] || '').includes('Authorization'),
      'Preflight sets credentials and allowed Authorization header'
    );

    const evilVercelGet = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'https://attacker-clone.vercel.app' },
    });
    assert(
      evilVercelGet.status !== 500 &&
        evilVercelGet.headers['access-control-allow-origin'] === undefined &&
        evilVercelGet.headers['access-control-allow-credentials'] === undefined,
      'Blocks malicious *.vercel.app GET without HTTP 500 or CORS headers'
    );

    const evilVercelPreflight = await httpRequest(baseUrl, '/api/auth/login', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://attacker-clone.vercel.app',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert(
      evilVercelPreflight.status !== 500 &&
        [200, 204, 403, 404].includes(evilVercelPreflight.status) &&
        evilVercelPreflight.headers['access-control-allow-origin'] === undefined &&
        evilVercelPreflight.headers['access-control-allow-credentials'] === undefined,
      `Blocks malicious *.vercel.app OPTIONS preflight cleanly without HTTP 500 (HTTP ${evilVercelPreflight.status})`
    );

    const localhostProdGet = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert(
      localhostProdGet.status !== 500 &&
        localhostProdGet.headers['access-control-allow-origin'] === undefined,
      'Rejects http://localhost:5173 in production without HTTP 500'
    );

    const loopbackProdGet = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'http://127.0.0.1:5173' },
    });
    assert(
      loopbackProdGet.status !== 500 &&
        loopbackProdGet.headers['access-control-allow-origin'] === undefined,
      'Rejects http://127.0.0.1:5173 in production without HTTP 500'
    );

    const healthNoOrigin = await httpRequest(baseUrl, '/');
    assert(
      healthNoOrigin.status === 200 && Boolean(healthNoOrigin.body?.message),
      'Preserves originless health check GET / (HTTP 200)'
    );

    // Wildcard env rejection over HTTP
    process.env.CLIENT_URL = '*';
    process.env.FRONTEND_URL = 'https://*.vercel.app';
    const wildcardAttempt = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'https://any-evil.com' },
    });
    assert(
      wildcardAttempt.status !== 500 &&
        wildcardAttempt.headers['access-control-allow-origin'] === undefined &&
        wildcardAttempt.headers['access-control-allow-credentials'] === undefined,
      'Rejects wildcard CLIENT_URL="*" and FRONTEND_URL="https://*.vercel.app" over HTTP'
    );

    // ── 4. Live HTTP Express Integration Tests (Development) ─────────────────
    console.log('\n[4/4] Testing Live HTTP CORS Enforcement in Development Mode...');
    process.env.NODE_ENV = 'development';
    process.env.CLIENT_URL = '';
    process.env.FRONTEND_URL = '';

    const devLocalhostPreflight = await httpRequest(baseUrl, '/api/expenses', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert(
      devLocalhostPreflight.status === 204 &&
        devLocalhostPreflight.headers['access-control-allow-origin'] === 'http://localhost:5173' &&
        devLocalhostPreflight.headers['access-control-allow-credentials'] === 'true',
      'Allows http://localhost:5173 OPTIONS preflight in development'
    );

    const devLoopbackArbitraryPort = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'http://127.0.0.1:6123' },
    });
    assert(
      devLoopbackArbitraryPort.status === 200 &&
        devLoopbackArbitraryPort.headers['access-control-allow-origin'] === 'http://127.0.0.1:6123',
      'Allows http://127.0.0.1 on arbitrary port in development'
    );

    const devExternalBlocked = await httpRequest(baseUrl, '/', {
      headers: { Origin: 'https://external-attacker.com' },
    });
    assert(
      devExternalBlocked.status !== 500 &&
        devExternalBlocked.headers['access-control-allow-origin'] === undefined,
      'Blocks unrelated external domain in development without HTTP 500'
    );
  } finally {
    if (originalEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv.NODE_ENV;

    if (originalEnv.CLIENT_URL === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = originalEnv.CLIENT_URL;

    if (originalEnv.FRONTEND_URL === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalEnv.FRONTEND_URL;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  console.log('\n======================================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Fatal CORS test error:', err);
  process.exit(1);
});
