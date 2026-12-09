/**
 * Lightweight, zero-dependency in-memory rate limiter middleware.
 * Supports pre-flight slot reservation with optional refund on successful
 * responses (`countFailedOnly`) so concurrent request bursts cannot bypass limits.
 */

export const getClientIp = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

export const getNormalizedEmailKey = (req) => {
  const rawEmail = req.body?.email;
  if (typeof rawEmail !== 'string') return '_missing_';
  const normalized = rawEmail.trim().toLowerCase().slice(0, 254);
  return normalized || '_missing_';
};

export const defaultShouldCountFailure = (_req, res) =>
  res.statusCode >= 400 && res.statusCode !== 429;

export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 15,
  message = 'Too many requests, please try again later.',
  keyGenerator = getClientIp,
  countFailedOnly = false,
  shouldCountResult = defaultShouldCountFailure,
} = {}) => {
  const hits = new Map();

  // Prune expired records every 5 minutes to prevent unbounded memory growth
  const interval = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits.entries()) {
      if (now > record.resetTime) {
        hits.delete(key);
      }
    }
  }, 5 * 60 * 1000);
  interval.unref?.(); // Don't hold Node event loop open

  const limiter = (req, res, next) => {
    // Allow bypassing rate limit strictly for internal automated non-limiter tests
    if (process.env.NODE_ENV === 'test' && req.headers['x-bypass-rate-limit'] === 'test-runner') {
      return next();
    }

    const key = keyGenerator(req);
    const now = Date.now();
    let record = hits.get(key);

    if (!record || now > record.resetTime) {
      record = { count: 0, resetTime: now + windowMs };
      hits.set(key, record);
    }

    const resetSeconds = Math.max(1, Math.ceil((record.resetTime - now) / 1000));

    // Reject immediately before incrementing when quota is already exhausted so concurrent bursts cannot slip through
    if (record.count >= max) {
      res.setHeader('RateLimit-Limit', max);
      res.setHeader('RateLimit-Remaining', 0);
      res.setHeader('RateLimit-Reset', resetSeconds);
      res.setHeader('Retry-After', resetSeconds);
      return res.status(429).json({
        success: false,
        message,
        retryAfter: resetSeconds,
      });
    }

    // Reserve slot synchronously before async controller work executes
    record.count++;
    const remaining = Math.max(0, max - record.count);

    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', resetSeconds);

    if (countFailedOnly && typeof res.on === 'function') {
      const activeRecord = record;
      let settled = false;
      res.on('finish', () => {
        if (settled) return;
        settled = true;
        if (!shouldCountResult(req, res) && activeRecord.count > 0) {
          activeRecord.count--;
        }
      });
    }

    next();
  };

  limiter.reset = () => hits.clear();
  return limiter;
};

// 1a. Account-targeted failed login limiter: max 10 failed attempts per 15 min per IP + email
export const loginAccountLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  countFailedOnly: true,
  keyGenerator: (req) => `${getClientIp(req)}:${getNormalizedEmailKey(req)}`,
  message: 'Too many failed login attempts for this account. Please try again after 15 minutes.',
});

// 1b. IP-wide failed login ceiling: stops credential stuffing across rotating emails without penalizing valid logins
export const loginIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  countFailedOnly: true,
  keyGenerator: getClientIp,
  message: 'Too many failed login attempts from this IP. Please try again after 15 minutes.',
});

// 2. Password reset completion limiter: max 10 failed attempts per 15 min per IP
export const passwordResetIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  countFailedOnly: true,
  keyGenerator: getClientIp,
  message: 'Too many password reset attempts from this IP. Please try again after 15 minutes.',
});

// 3. Dedicated registration limiter: max 20 signup attempts per 15 min per IP (isolated from login/Google)
export const registerIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  countFailedOnly: false,
  keyGenerator: getClientIp,
  message: 'Too many registration attempts from this IP. Please try again after 15 minutes.',
});

// 4a. Google Sign-In limiter: max 15 failed verification/login attempts per 15 min per IP
// Expected 409 ACCOUNT_LINK_REQUIRED challenges and 200/201 successes do not exhaust failure quota.
export const googleAuthIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  countFailedOnly: true,
  shouldCountResult: (_req, res) =>
    res.statusCode >= 400 && res.statusCode !== 409 && res.statusCode !== 429,
  keyGenerator: getClientIp,
  message: 'Too many failed Google authentication attempts from this IP. Please try again after 15 minutes.',
});

// 4b. Login-screen Google account-link confirmation limiter: max 20 failed attempts per 15 min per IP
export const linkConfirmIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  countFailedOnly: true,
  keyGenerator: getClientIp,
  message: 'Too many account-linking confirmation attempts from this IP. Please try again after 15 minutes.',
});

// 5a. Pre-auth IP ceiling for authenticated account-security endpoints (stops invalid-JWT flood)
export const accountSecurityIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  countFailedOnly: true,
  keyGenerator: getClientIp,
  message: 'Too many security update attempts from this IP. Please try again after 15 minutes.',
});

// 5b. Post-protect user+IP limiter for authenticated link/unlink/set-password endpoints
export const accountSecurityUserLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  countFailedOnly: true,
  keyGenerator: (req) => `${getClientIp(req)}:${req.user?.id || 'anonymous'}`,
  message: 'Too many failed security verification attempts. Please try again after 15 minutes.',
});

// Backward-compatible export for tests targeting Google authentication throttling
export const authLimiter = googleAuthIpLimiter;

export const resetAllAuthLimiters = () => {
  loginAccountLimiter.reset();
  loginIpLimiter.reset();
  passwordResetIpLimiter.reset();
  registerIpLimiter.reset();
  googleAuthIpLimiter.reset();
  linkConfirmIpLimiter.reset();
  accountSecurityIpLimiter.reset();
  accountSecurityUserLimiter.reset();
};
