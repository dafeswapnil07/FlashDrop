import { ApiError } from '../utils/errors.js';

/**
 * Lightweight security headers middleware (Helmet-equivalent without extra package bloat).
 */
export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

/**
 * Sliding-window in-memory rate limiter for auth and purchase endpoints.
 * Disabled automatically when options.enabled === false (e.g. during 500x local stress tests).
 */
export function createRateLimiter({ windowMs = 60_000, max = 120, enabled = true } = {}) {
  const hits = new Map();

  return (req, _res, next) => {
    if (!enabled) return next();

    const key = `${req.ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      return next(
        new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests. Please wait a moment and retry.')
      );
    }
    return next();
  };
}
