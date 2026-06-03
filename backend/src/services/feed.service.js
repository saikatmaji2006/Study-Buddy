import Post from '../models/Post.js';

const CACHE_TTL = 60; // seconds
const DEFAULT_LIMIT = 20;

// Dynamic import for ESM compatibility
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
 * Get feed for a specific section (For You tab).
 */
export const getSectionFeed = async (section, page = 1, limit = DEFAULT_LIMIT) => {
  const redis = await ensureRedis();
  const cacheKey = `feed:section:${section}:${page}`;

  // Try cache first
  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (err) {
      // Redis might not be available, continue without cache
    }
  }

  const skip = (page - 1) * limit;

  const [posts, total] = await Promise.all([
    Post.find({ section, visible: true, status: 'ready' })
      .populate('author', 'name email avatar section course semester thanksCount')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Post.countDocuments({ section, visible: true, status: 'ready' }),
  ]);

  const result = {
    posts,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasMore: page * limit < total,
    },
  };

  // Cache result
  if (redis) {
    try {
      await redis.setex(cacheKey, CACHE_TTL, JSON.stringify(result));
    } catch (err) {
      // Silently fail cache write
    }
  }

  return result;
};

/**
 * Get global feed (Global tab) — all sections.
 */
export const getGlobalFeed = async (page = 1, limit = DEFAULT_LIMIT) => {
  const redis = await ensureRedis();
  const cacheKey = `feed:global:${page}`;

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

  const skip = (page - 1) * limit;

  const [posts, total] = await Promise.all([
    Post.find({ visible: true, status: 'ready' })
      .populate('author', 'name email avatar section course semester thanksCount')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Post.countDocuments({ visible: true, status: 'ready' }),
  ]);

  const result = {
    posts,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasMore: page * limit < total,
    },
  };

  if (redis) {
    try {
      await redis.setex(cacheKey, CACHE_TTL, JSON.stringify(result));
    } catch (err) {
      // Silently fail
    }
  }

  return result;
};

/**
 * Get single post by ID.
 */
export const getPostById = async (postId) => {
  return Post.findById(postId)
    .populate('author', 'name email avatar section course semester thanksCount')
    .lean();
};

/**
 * Invalidate feed cache for a section (call after new post).
 */
export const invalidateCache = async (section) => {
  try {
    const redis = await ensureRedis();
    if (!redis) return;
    const keys = await redis.keys('feed:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch (err) {
    // Silently fail
  }
};

export default { getSectionFeed, getGlobalFeed, getPostById, invalidateCache };
