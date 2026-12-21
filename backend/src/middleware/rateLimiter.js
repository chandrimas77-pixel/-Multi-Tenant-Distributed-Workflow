// Per-tenant fixed-window rate limiter, keyed off req.tenantId (set by
// tenantContext, which must run first). Uses Redis INCR/PEXPIRE when Redis is
// connected so limits are shared across processes, with an automatic in-memory
// Map fallback if Redis is temporarily unavailable.

const { getRedis, isRedisReady } = require('../redis');

const windows = new Map();
const keyFor = (tenantId) => `ratelimit:${tenantId}`;

function getWindow(tenantId, windowMs) {
  const now = Date.now();
  let w = windows.get(tenantId);
  if (!w || now - w.windowStart >= windowMs) {
    w = { count: 0, windowStart: now };
    windows.set(tenantId, w);
  }
  return w;
}

function memorySnapshot(tenantId, windowMs, max) {
  const w = windows.get(tenantId);
  if (!w || Date.now() - w.windowStart >= windowMs) {
    return { used: 0, max, remaining: max, resetInMs: windowMs, store: 'memory' };
  }
  const resetInMs = Math.max(0, windowMs - (Date.now() - w.windowStart));
  return { used: w.count, max, remaining: Math.max(0, max - w.count), resetInMs, store: 'memory' };
}

async function usageSnapshot(tenantId, windowMs, max) {
  if (isRedisReady()) {
    try {
      const redis = getRedis();
      const key = keyFor(tenantId);
      const [rawCount, ttl] = await Promise.all([redis.get(key), redis.pTTL(key)]);
      const used = rawCount ? parseInt(rawCount, 10) : 0;
      const resetInMs = ttl > 0 ? ttl : windowMs;
      return {
        used,
        max,
        remaining: Math.max(0, max - used),
        resetInMs,
        store: 'redis',
      };
    } catch {
      return memorySnapshot(tenantId, windowMs, max);
    }
  }
  return memorySnapshot(tenantId, windowMs, max);
}

async function rateLimiter(req, res, next) {
  if (!req.tenantId || !req.tenantRateLimit) {
    return next(new Error('rateLimiter must run after tenantContext'));
  }
  const { windowMs, max } = req.tenantRateLimit;

  let count;
  let resetInMs;
  let store = 'memory';

  if (isRedisReady()) {
    try {
      const redis = getRedis();
      const key = keyFor(req.tenantId);
      count = await redis.incr(key);
      if (count === 1) {
        await redis.pExpire(key, windowMs);
        resetInMs = windowMs;
      } else {
        const ttl = await redis.pTTL(key);
        if (ttl < 0) {
          await redis.pExpire(key, windowMs);
          resetInMs = windowMs;
        } else {
          resetInMs = ttl;
        }
      }
      store = 'redis';
    } catch {
      // Fall back to in-memory window below.
    }
  }

  if (store === 'memory') {
    const w = getWindow(req.tenantId, windowMs);
    w.count += 1;
    count = w.count;
    resetInMs = Math.max(0, windowMs - (Date.now() - w.windowStart));
  }

  const remaining = Math.max(0, max - count);
  res.set('X-RateLimit-Limit', String(max));
  res.set('X-RateLimit-Remaining', String(remaining));
  res.set('X-RateLimit-Reset', String(Math.ceil(resetInMs / 1000)));
  res.set('X-RateLimit-Store', store);

  if (count > max) {
    return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: resetInMs });
  }
  next();
}

module.exports = { rateLimiter, usageSnapshot };
