const { ObjectId } = require('mongodb');
const { getDb } = require('../db');
const { parseApiKey, verifySecret } = require('../utils/apiKey');

const TIER_LIMITS = {
  free: { windowMs: 60_000, max: 20 },
  pro: { windowMs: 60_000, max: 120 },
  enterprise: { windowMs: 60_000, max: 600 },
};

// Resolves the calling tenant from the `x-api-key` header and attaches it
// to req.tenant. This is the single chokepoint every tenant-scoped route
// routes through — nothing downstream trusts a raw header or body field.
async function tenantContext(req, res, next) {
  const raw = req.header('x-api-key');
  if (!raw) return res.status(401).json({ error: 'Missing x-api-key header' });

  const parsed = parseApiKey(raw);
  if (!parsed) return res.status(401).json({ error: 'Malformed API key' });

  try {
    const tenants = getDb().collection('tenants');
    const tenant = await tenants.findOne({ keyPrefix: parsed.prefix });
    if (!tenant || tenant.status !== 'active') {
      return res.status(401).json({ error: 'Invalid or revoked API key' });
    }
    if (!verifySecret(parsed.secret, tenant.keyHash)) {
      return res.status(401).json({ error: 'Invalid API key' });
    }

    req.tenant = tenant; // raw doc, used for discriminator-key filtering
    req.tenantId = tenant._id instanceof ObjectId ? tenant._id.toString() : tenant._id;
    req.tenantRateLimit = TIER_LIMITS[tenant.tier] || TIER_LIMITS.free;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { tenantContext, TIER_LIMITS };
