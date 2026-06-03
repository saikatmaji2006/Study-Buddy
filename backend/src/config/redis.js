import Redis from 'ioredis';

let redis = null;

export const getRedis = () => {
  if (!redis) {
    const url = process.env.REDIS_URL || 'redis://localhost:6379';

    const opts = {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      retryStrategy(times) {
        if (times > 10) {
          console.error('Redis: max retries reached, giving up');
          return null;
        }
        return Math.min(times * 200, 2000);
      },
    };

    // Upstash and other cloud Redis providers use rediss:// (TLS)
    if (url.startsWith('rediss://')) {
      opts.tls = { rejectUnauthorized: false };
    }

    redis = new Redis(url, opts);

    redis.on('connect', () => console.log('Redis connected'));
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
    password: parsed.password || undefined,
    username: parsed.username || undefined,
  };

  // Enable TLS for rediss:// (Upstash, etc.)
  if (url.startsWith('rediss://')) {
    connection.tls = { rejectUnauthorized: false };
  }

  return { connection };
};

export default getRedis;
