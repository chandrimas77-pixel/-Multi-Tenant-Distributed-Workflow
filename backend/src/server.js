require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { connectDb } = require('./db');
const tenantRoutes = require('./routes/tenants');
const workflowRoutes = require('./routes/workflows');

const app = express();
const PORT = process.env.PORT || 5200;

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || '*',
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
  })
);
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/tenants', tenantRoutes);
app.use('/api/workflows', workflowRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

connectDb()
  .then(() => {
    console.log('MongoDB connected (discriminator-key multi-tenancy)');
    app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
