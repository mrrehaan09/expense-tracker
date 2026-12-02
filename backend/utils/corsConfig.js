const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'];
const ALLOWED_HEADERS = ['Content-Type', 'Authorization', 'X-Requested-With'];

/**
 * Returns true if the hostname refers to a local loopback interface.
 */
export function isLoopbackHostname(hostname = '') {
  const lower = String(hostname).trim().toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

/**
 * Validates and normalizes an origin string via the URL API (stripping trailing slashes).
 * Rejects wildcards, embedded credentials, paths, query params, hashes, and non-HTTP(S) schemes.
 */
export function normalizeOrigin(rawOrigin) {
  if (typeof rawOrigin !== 'string') return null;
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '*' || trimmed.includes('*')) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Parses configured CLIENT_URL and FRONTEND_URL origins into a deduplicated, normalized allowlist.
 * Wildcards and malformed URLs are rejected; loopback origins are excluded in production.
 */
export function parseConfiguredOrigins(env = process.env) {
  const isProduction = String(env.NODE_ENV || '').trim().toLowerCase() === 'production';
  const rawList = [env.CLIENT_URL, env.FRONTEND_URL]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .flatMap((v) => v.split(',').map((entry) => entry.trim()))
    .filter(Boolean);

  const allowedSet = new Set();
  const rejectedEntries = [];

  for (const entry of rawList) {
    const normalized = normalizeOrigin(entry);
    if (!normalized) {
      rejectedEntries.push(entry);
      continue;
    }

    if (isProduction) {
      const { hostname } = new URL(normalized);
      if (isLoopbackHostname(hostname)) {
        rejectedEntries.push(entry);
        continue;
      }
    }

    allowedSet.add(normalized);
  }

  return {
    isProduction,
    allowedOrigins: Array.from(allowedSet),
    rejectedEntries,
  };
}

/**
 * Evaluates whether an incoming request Origin should be granted CORS access.
 * - Originless requests (health checks, curl, server-to-server) are permitted.
 * - Production allows ONLY explicitly configured, normalized CLIENT_URL/FRONTEND_URL origins.
 * - Non-production preserves http://localhost:<port> & http://127.0.0.1:<port> plus configured origins,
 *   while rejecting unrelated external domains.
 */
export function isOriginAllowed(origin, env = process.env) {
  // Missing Origin header (not string "null") indicates a non-browser / server-to-server call
  if (origin === undefined || origin === '') {
    return true;
  }

  const normalizedIncoming = normalizeOrigin(origin);
  if (!normalizedIncoming) {
    return false;
  }

  const { isProduction, allowedOrigins } = parseConfiguredOrigins(env);
  if (allowedOrigins.includes(normalizedIncoming)) {
    return true;
  }

  if (!isProduction) {
    const parsed = new URL(normalizedIncoming);
    if (parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname)) {
      return true;
    }
  }

  return false;
}

/**
 * Builds Express `cors` middleware options backed by the strict origin policy.
 * Blocked origins return `callback(null, false)` so Express omits CORS headers cleanly
 * without triggering HTTP 500 unhandled-error responses.
 */
export function createCorsOptions(getEnv = () => process.env) {
  return {
    origin: (origin, callback) => {
      const env = typeof getEnv === 'function' ? getEnv() : process.env;
      callback(null, isOriginAllowed(origin, env));
    },
    credentials: true,
    methods: ALLOWED_METHODS,
    allowedHeaders: ALLOWED_HEADERS,
  };
}
