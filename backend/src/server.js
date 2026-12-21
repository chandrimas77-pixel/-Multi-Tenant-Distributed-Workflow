require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { connectDb, closeDb } = require('./db');
const { connectRedis, isRedisReady, closeRedis } = require('./redis');
const tenantRoutes = require('./routes/tenants');
const workflowRoutes = require('./routes/workflows');

const app = express();
const PORT = process.env.PORT || 5200;

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || '*',
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-RateLimit-Store',
    ],
  })
);
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (req, res) => {
  const redisStatus = isRedisReady() ? 'connected' : 'fallback';
  res.json({ ok: true, mongo: 'connected', redis: redisStatus });
});
app.use('/api/tenants', tenantRoutes);
app.use('/api/workflows', workflowRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  await connectDb();
  console.log('MongoDB connected (discriminator-key multi-tenancy)');

  const redis = await connectRedis();
  if (redis) {
    console.log('Redis connected (distributed rate limiting)');
  }

  const server = app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));

  const shutdown = async () => {
    server.close();
    await Promise.allSettled([closeRedis(), closeDb()]);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Startup failed:', err.message);
  process.exit(1);
});
