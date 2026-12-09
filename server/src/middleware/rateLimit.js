/**
 * Lightweight in-memory fixed-window rate limiter with bounded bucket storage.
 * Designed for Express APIs and serverless instances without external Redis dependencies.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 60,
  message = 'Too many requests. Please wait a moment and try again.',
  maxBuckets = 5000,
  skipInTest = true,
} = {}) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, windowMs));
  cleanup.unref?.();

  return function rateLimitMiddleware(req, res, next) {
    if (skipInTest && process.env.NODE_ENV === 'test') {
      return next();
    }

    const now = Date.now();
    const clientKey = req.user?.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`;

    let entry = buckets.get(clientKey);
    if (!entry || now >= entry.resetAt) {
      if (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) buckets.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(clientKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
}

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please try again in a few minutes.',
});

export const aiRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 45,
  message: 'AI request rate limit reached. Please pause briefly before sending more prompts.',
});

export const apiRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 400,
  message: 'Too many API requests from this client. Please try again shortly.',
});
