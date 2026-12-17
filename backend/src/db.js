// Implements Strategy A from docs/adr/001-multi-tenant-database-isolation.md:
// a single shared database, every tenant-owned document carries a tenantId
// field, and every query is required to filter on it. Chosen (per the ADR's
// own recommendation) for "tenants with standard isolation requirements" —
// which is all we have here. Strategy B (one DB per tenant with a dynamic
// connection pool) stays documented in the ADR as the upgrade path if a
// tenant ever needs stronger isolation.

const { MongoClient } = require('mongodb');

let client;
let db;

async function connectDb() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
  const dbName = process.env.MONGO_DB || 'workflow_saga_engine';

  client = new MongoClient(uri, { maxPoolSize: 20 });
  await client.connect();
  db = client.db(dbName);

  // Indexes that make the discriminator-key strategy safe and fast:
  await db.collection('tenants').createIndex({ keyPrefix: 1 }, { unique: true });
  await db.collection('workflows').createIndex({ tenantId: 1, updatedAt: -1 });

  return db;
}

function getDb() {
  if (!db) throw new Error('DB not connected yet — call connectDb() first');
  return db;
}

async function closeDb() {
  if (client) await client.close();
}

module.exports = { connectDb, getDb, closeDb };
