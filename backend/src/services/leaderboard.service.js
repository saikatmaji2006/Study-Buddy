import Leaderboard from '../models/Leaderboard.js';
import mongoose from 'mongoose';
import Post from '../models/Post.js';
import { randomUUID } from 'node:crypto';

const CACHE_TTL = 300; // 5 minutes
const TOP_N = 50;
const CACHE_VERSION = 'leaderboard:version';

let redisGetter = null;
const ensureRedis = async () => {
  if (redisGetter) return redisGetter();
  try {
    const mod = await import('../config/redis.js');
    redisGetter = mod.getRedis;
    return redisGetter();
  } catch {
    return null;
  }
};

/**
 * Get leaderboard (from cache or DB).
 */
export const getLeaderboard = async (limit = TOP_N) => {
  const redis = await ensureRedis();
  let cacheKey;

  if (redis) {
    try {
      let version = await redis.get(CACHE_VERSION);
      if (!version) { await redis.set(CACHE_VERSION, randomUUID(), 'NX'); version = await redis.get(CACHE_VERSION); }
      cacheKey = version ? 'leaderboard:v3:' + version : null;
      const cached = cacheKey ? await redis.get(cacheKey) : null;
      if (cached) {
        return JSON.parse(cached).slice(0, limit);
      }
    } catch (err) {
      // Continue without cache
    }
  }

  const entries = await Leaderboard.find()
    .populate('user', 'name avatar course semester')
    .sort({ rank: 1 })
    .limit(TOP_N)
    .lean();

  if (redis && cacheKey) {
    try {
      await redis.setex(cacheKey, CACHE_TTL, JSON.stringify(entries));
    } catch (err) {
      // Silently fail
    }
  }

  return entries.slice(0, limit);
};

/**
 * Recompute leaderboard (called by daily cron).
 */
export const computeLeaderboard = async () => {
  console.log('Computing leaderboard...');

  const lock = mongoose.connection.collection('leaderboardlocks');
  try { await lock.updateOne({ _id: 'snapshot' }, { $setOnInsert: { revision: 0 } }, { upsert: true }); }
  catch (error) { if (error.code !== 11000) throw error; }
  const entries = await mongoose.connection.transaction(async session => {
    // Serialize snapshot rebuilds across API replicas, including the scheduled rebuild.
    await lock.updateOne({ _id: 'snapshot' }, { $inc: { revision: 1 } }, { session });
    const aggregation = await Post.aggregate([
      { $match: { visible: true, status: 'ready' } },
      {
        $group: {
          _id: '$author',
          totalThanks: { $sum: '$thanksCount' },
          totalPosts: { $sum: 1 },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'author' } },
      { $match: { 'author.0': { $exists: true }, 'author.deletedAt': null } },
      { $sort: { totalThanks: -1, _id: 1 } },
      { $limit: TOP_N },
    ]).session(session);

    const entries = aggregation.map((entry, index) => ({
      user: entry._id,
      thanksCount: entry.totalThanks,
      postsCount: entry.totalPosts,
      rank: index + 1,
      computedAt: new Date(),
    }));

    await Leaderboard.deleteMany({}, { session });
    if (entries.length) await Leaderboard.insertMany(entries, { session });
    return entries;
  });
  await invalidateLeaderboardCache();

  console.log(`Leaderboard computed: ${entries.length} entries`);
  return entries;
};

export const invalidateLeaderboardCache = async () => {
  try {
    const redis = await ensureRedis();
    if (redis) await redis.set(CACHE_VERSION, randomUUID());
  } catch (error) {
    console.warn('Leaderboard cache invalidation failed:', error.message);
  }
};

export default { getLeaderboard, computeLeaderboard };
