/**
 * Lightweight, zero-dependency in-memory rate limiter middleware.
 * Enforces sliding-window rate limits and sets standard RateLimit / Retry-After headers.
 */

export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000, // 15 minutes
  max = 15,                  // max attempts per window
  message = 'Too many requests, please try again later.',
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
} = {}) => {
  const hits = new Map();

  // Prune expired records every 5 minutes to prevent memory leaks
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
    // Allow bypassing rate limit for internal automated testing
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

    record.count++;
    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetTime - now) / 1000);

    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', resetSeconds);

    if (record.count > max) {
      res.setHeader('Retry-After', resetSeconds);
      return res.status(429).json({
        success: false,
        message,
        retryAfter: resetSeconds,
      });
    }

    next();
  };

  limiter.reset = () => hits.clear();
  return limiter;
};

// Rate limiter for authentication endpoints: max 15 requests per 15 minutes per IP
export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many authentication attempts from this IP. Please try again after 15 minutes.',
});
