require('dotenv').config();
const { connectDb, closeDb } = require('./db');
const { generateApiKey } = require('./utils/apiKey');

async function seed() {
  const db = await connectDb();
  const tenants = db.collection('tenants');

  const existing = await tenants.findOne({ name: 'Demo Tenant' });
  if (existing) {
    console.log('Demo Tenant already exists (id:', existing._id.toString(), ')');
    console.log('Its API key was only shown once at creation — rotate it via');
    console.log('POST /api/tenants/:id/rotate-key if you need a fresh one.');
    await closeDb();
    return;
  }

  const { plain, prefix, hash } = generateApiKey();
  const result = await tenants.insertOne({
    name: 'Demo Tenant',
    tier: 'pro',
    keyPrefix: prefix,
    keyHash: hash,
    status: 'active',
    createdAt: new Date(),
  });

  console.log('Created Demo Tenant:', result.insertedId.toString());
  console.log('');
  console.log('  API KEY (copy this now — shown only once):');
  console.log('  ' + plain);
  console.log('');
  console.log('Paste it into the frontend login screen.');
  await closeDb();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
