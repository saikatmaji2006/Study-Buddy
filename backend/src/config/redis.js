import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';

let redis = null;

export const getRedis = () => {
  if (!redis) {
    const url = process.env.REDIS_URL || 'redis://localhost:6379';

    const opts = {
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      commandTimeout: 1500,
      connectTimeout: 3000,
      retryStrategy(times) {
        return Math.min(times * 200, 2000);
      },
    };

    // Upstash and other cloud Redis providers use rediss:// (TLS)
    if (url.startsWith('rediss://')) {
      opts.tls = { rejectUnauthorized: true };
    }

    redis = new Redis(url, opts);

    redis.on('connect', () => console.log('Redis connected'));
    redis.on('ready', () => {
      redis.set('feed:version', randomUUID()).catch(error => console.warn('Cache generation reset:', error.message));
      redis.set('leaderboard:version', randomUUID()).catch(error => console.warn('Leaderboard cache reset:', error.message));
    });
    redis.on('error', (err) => console.error('Redis error:', err.message));
  }
  return redis;
};

export const getBullMQConnection = () => {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  const parsed = new URL(url);

  const connection = {
    host: parsed.hostname,
    port: parseInt(parsed.port || '6379', 10),
    password: decodeURIComponent(parsed.password) || undefined,
    username: decodeURIComponent(parsed.username) || undefined,
    db: Number(parsed.pathname.slice(1)) || 0,
  };

  // Enable TLS for rediss:// (Upstash, etc.)
  if (url.startsWith('rediss://')) {
    connection.tls = { rejectUnauthorized: true };
  }

  return { connection };
};

export default getRedis;
