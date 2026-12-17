const crypto = require('crypto');

// tk_live_<8-char prefix>_<48-char secret>. The prefix is stored in
// plaintext for O(1) tenant lookup; only sha256(secret) is ever persisted.
// Losing the database never leaks a usable key.

function generateApiKey() {
  const prefix = crypto.randomBytes(4).toString('hex');
  const secret = crypto.randomBytes(24).toString('hex');
  const plain = `tk_live_${prefix}_${secret}`;
  return { plain, prefix, hash: hashSecret(secret) };
}

function hashSecret(secret) {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function parseApiKey(plain) {
  if (typeof plain !== 'string') return null;
  const parts = plain.split('_');
  if (parts.length !== 4 || parts[0] !== 'tk' || parts[1] !== 'live') return null;
  const [, , prefix, secret] = parts;
  if (!prefix || !secret) return null;
  return { prefix, secret };
}

function verifySecret(secret, storedHash) {
  const candidate = Buffer.from(hashSecret(secret), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

module.exports = { generateApiKey, hashSecret, parseApiKey, verifySecret };
