import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { getRedis } from '../config/redis.js';

const store = prefix => process.env.NODE_ENV === 'production' ? {
  store: new RedisStore({ prefix: 'ratelimit:' + prefix + ':', sendCommand: async (command, ...args) => {
    try { return await getRedis().call(command, ...args); }
    catch (error) { error.status = 503; throw error; }
  } }),
  passOnStoreError: false,
} : {};

export const generalLimiter = rateLimit({
  ...store('api'),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200,
  message: { error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const uploadLimiter = rateLimit({
  ...store('upload'),
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  message: { error: 'Upload rate limit exceeded. Please wait a moment.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const authLimiter = rateLimit({
  ...store('auth'),
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many auth requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export default { generalLimiter, uploadLimiter, authLimiter };
