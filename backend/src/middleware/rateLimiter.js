// Per-tenant fixed-window rate limiter, keyed off req.tenantId (set by
// tenantContext, which must run first). In-memory Map because this is a
// single-process deployment; swap for Redis INCR/PEXPIRE for a cluster —
// the middleware's public shape doesn't change.

const windows = new Map();

function getWindow(tenantId, windowMs) {
  const now = Date.now();
  let w = windows.get(tenantId);
  if (!w || now - w.windowStart >= windowMs) {
    w = { count: 0, windowStart: now };
    windows.set(tenantId, w);
  }
  return w;
}

function usageSnapshot(tenantId, windowMs, max) {
  const w = windows.get(tenantId);
  if (!w || Date.now() - w.windowStart >= windowMs) {
    return { used: 0, max, remaining: max, resetInMs: windowMs };
  }
  const resetInMs = Math.max(0, windowMs - (Date.now() - w.windowStart));
  return { used: w.count, max, remaining: Math.max(0, max - w.count), resetInMs };
}

function rateLimiter(req, res, next) {
  if (!req.tenantId || !req.tenantRateLimit) {
    return next(new Error('rateLimiter must run after tenantContext'));
  }
  const { windowMs, max } = req.tenantRateLimit;
  const w = getWindow(req.tenantId, windowMs);
  w.count += 1;

  const remaining = Math.max(0, max - w.count);
  const resetInMs = Math.max(0, windowMs - (Date.now() - w.windowStart));
  res.set('X-RateLimit-Limit', String(max));
  res.set('X-RateLimit-Remaining', String(remaining));
  res.set('X-RateLimit-Reset', String(Math.ceil(resetInMs / 1000)));

  if (w.count > max) {
    return res.status(429).json({ error: 'Rate limit exceeded', retryAfterMs: resetInMs });
  }
  next();
}

module.exports = { rateLimiter, usageSnapshot };
