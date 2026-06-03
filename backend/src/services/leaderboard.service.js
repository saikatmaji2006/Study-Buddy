import Leaderboard from '../models/Leaderboard.js';
import User from '../models/User.js';
import Post from '../models/Post.js';

const CACHE_TTL = 300; // 5 minutes
const TOP_N = 50;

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
  const cacheKey = 'leaderboard';

  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (err) {
      // Continue without cache
    }
  }

  const entries = await Leaderboard.find()
    .populate('user', 'name email avatar section course semester')
    .sort({ rank: 1 })
    .limit(limit)
    .lean();

  if (redis) {
    try {
      await redis.setex(cacheKey, CACHE_TTL, JSON.stringify(entries));
    } catch (err) {
      // Silently fail
    }
  }

  return entries;
};

/**
 * Recompute leaderboard (called by daily cron).
 */
export const computeLeaderboard = async () => {
  console.log('Computing leaderboard...');

  const aggregation = await Post.aggregate([
    { $match: { visible: true, status: 'ready' } },
    {
      $group: {
        _id: '$author',
        totalThanks: { $sum: '$thanksCount' },
        totalPosts: { $sum: 1 },
      },
    },
    { $sort: { totalThanks: -1 } },
    { $limit: TOP_N },
  ]);

  await Leaderboard.deleteMany({});

  const entries = aggregation.map((entry, index) => ({
    user: entry._id,
    thanksCount: entry.totalThanks,
    postsCount: entry.totalPosts,
    rank: index + 1,
    computedAt: new Date(),
  }));

  if (entries.length > 0) {
    await Leaderboard.insertMany(entries);
  }

  for (const entry of aggregation) {
    await User.findByIdAndUpdate(entry._id, {
      thanksCount: entry.totalThanks,
    });
  }

  // Invalidate cache
  try {
    const redis = await ensureRedis();
    if (redis) await redis.del('leaderboard');
  } catch (err) {
    // Silently fail
  }

  console.log(`Leaderboard computed: ${entries.length} entries`);
  return entries;
};

export default { getLeaderboard, computeLeaderboard };
