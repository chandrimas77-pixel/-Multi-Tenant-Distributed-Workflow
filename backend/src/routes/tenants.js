const express = require('express');
const { ObjectId } = require('mongodb');
const router = express.Router();
const { getDb } = require('../db');
const { generateApiKey } = require('../utils/apiKey');
const { TIER_LIMITS } = require('../middleware/tenantContext');
const { usageSnapshot } = require('../middleware/rateLimiter');

async function publicView(tenant) {
  const limits = TIER_LIMITS[tenant.tier] || TIER_LIMITS.free;
  const usage = await usageSnapshot(tenant._id.toString(), limits.windowMs, limits.max);
  return {
    _id: tenant._id,
    name: tenant.name,
    tier: tenant.tier,
    keyPrefix: tenant.keyPrefix,
    status: tenant.status,
    createdAt: tenant.createdAt,
    rateLimit: limits,
    usage,
  };
}

router.get('/tiers', (req, res) => res.json(TIER_LIMITS));

router.get('/', async (req, res) => {
  const tenants = await getDb().collection('tenants').find().sort({ createdAt: -1 }).toArray();
  res.json(await Promise.all(tenants.map(publicView)));
});

// Create a tenant. The plaintext key is returned ONCE — only its hash is stored.
router.post('/', async (req, res) => {
  try {
    const { name, tier = 'free' } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });
    if (!TIER_LIMITS[tier]) return res.status(400).json({ error: `Unknown tier "${tier}"` });

    const { plain, prefix, hash } = generateApiKey();
    const doc = {
      name,
      tier,
      keyPrefix: prefix,
      keyHash: hash,
      status: 'active',
      createdAt: new Date(),
    };
    const result = await getDb().collection('tenants').insertOne(doc);
    doc._id = result.insertedId;

    res.status(201).json({ ...(await publicView(doc)), apiKey: plain });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/rotate-key', async (req, res) => {
  try {
    const tenants = getDb().collection('tenants');
    const _id = new ObjectId(req.params.id);
    const { plain, prefix, hash } = generateApiKey();
    await tenants.updateOne(
      { _id },
      { $set: { keyPrefix: prefix, keyHash: hash, status: 'active' } }
    );
    const tenant = await tenants.findOne({ _id });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    res.json({ ...(await publicView(tenant)), apiKey: plain });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/revoke', async (req, res) => {
  const tenants = getDb().collection('tenants');
  const _id = new ObjectId(req.params.id);
  await tenants.updateOne({ _id }, { $set: { status: 'revoked' } });
  const tenant = await tenants.findOne({ _id });
  if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
  res.json(await publicView(tenant));
});

router.delete('/:id', async (req, res) => {
  const _id = new ObjectId(req.params.id);
  const result = await getDb().collection('tenants').deleteOne({ _id });
  // Discriminator-key cleanup: a tenant's workflows go with it.
  await getDb().collection('workflows').deleteMany({ tenantId: req.params.id });
  if (!result.deletedCount) return res.status(404).json({ error: 'Tenant not found' });
  res.json({ deleted: true });
});

module.exports = router;
