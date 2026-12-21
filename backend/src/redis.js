const { createClient } = require('redis');

let client = null;
let ready = false;

async function connectRedis() {
  const url = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

  client = createClient({
    url,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => {
        if (retries > 10) return new Error('Redis reconnect limit reached');
        return Math.min(retries * 200, 2000);
      },
    },
  });

  client.on('ready', () => {
    ready = true;
  });

  client.on('end', () => {
    ready = false;
  });

  client.on('error', (err) => {
    ready = false;
    console.warn('Redis error (rate limiter will fall back to memory if unavailable):', err.message);
  });

  try {
    await client.connect();
    await client.ping();
    ready = true;
    return client;
  } catch (err) {
    ready = false;
    console.warn('Redis unavailable at startup — using in-memory rate limiter fallback:', err.message);
    return null;
  }
}

function getRedis() {
  return client;
}

function isRedisReady() {
  return Boolean(client && ready && client.isReady);
}

async function closeRedis() {
  if (client && client.isOpen) {
    await client.quit();
  }
  ready = false;
}

module.exports = { connectRedis, getRedis, isRedisReady, closeRedis };
