import Post from '../models/Post.js';
import { canonicalCourse, DEFAULT_COURSE } from './semester.service.js';
import { randomUUID } from 'node:crypto';

const CACHE_TTL = 60; // seconds
const CACHE_VERSION_KEY = 'feed:version';

const cacheVersion = async (redis) => {
  if (!redis) return null;
  try {
    let version = await redis.get(CACHE_VERSION_KEY);
    if (!version) {
      await redis.set(CACHE_VERSION_KEY, randomUUID(), 'NX');
      version = await redis.get(CACHE_VERSION_KEY);
    }
    return version;
  } catch {
    return null;
  }
};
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
 * Get feed for the authenticated user's course and semester (For You tab).
 */
export const getPersonalFeed = async (course, semester, page = 1, limit = DEFAULT_LIMIT) => {
  if (!course || !semester) return { posts: [], pagination: { page, limit, total: 0, pages: 0, hasMore: false } };
  const normalized = canonicalCourse(course);
  // Match legacy B.Tech CSE spellings while retaining the indexed canonical value for new posts.
  const courseFilter = normalized === DEFAULT_COURSE ? { $in: [DEFAULT_COURSE, 'B.Tech CSE', 'BTech CSE', 'B.Tech. CSE', /^b[.\s]*tech[.\s]*cse$/i] } : normalized;
  const filter = { course: courseFilter, semester, visible: true, status: 'ready' };
  const redis = await ensureRedis();
  const version = await cacheVersion(redis);
  const cacheKey = version === null ? null : `feed:v${version}:academic:${encodeURIComponent(normalized)}:${encodeURIComponent(semester)}:${page}:${limit}`;

  // Try cache first
  if (cacheKey) {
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
    Post.find(filter)
      .populate('author', 'name avatar course semester thanksCount')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Post.countDocuments(filter),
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
  if (cacheKey) {
    try {
      await redis.setex(cacheKey, CACHE_TTL, JSON.stringify(result));
    } catch (err) {
      // Silently fail cache write
    }
  }

  return result;
};

/**
 * Get global feed (Global tab) — all courses and semesters.
 */
export const getGlobalFeed = async (page = 1, limit = DEFAULT_LIMIT) => {
  const redis = await ensureRedis();
  const version = await cacheVersion(redis);
  const cacheKey = version === null ? null : `feed:v${version}:global:${page}:${limit}`;

  if (cacheKey) {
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
      .populate('author', 'name avatar course semester thanksCount')
      .sort({ createdAt: -1, _id: -1 })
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

  if (cacheKey) {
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
export const getPostById = async (postId, user) => {
  const filter = { _id: postId };
  if (user.role !== 'admin') {
    filter.$or = [{ visible: true, status: 'ready' }, { author: user._id }];
  }
  return Post.findOne(filter)
    .populate('author', 'name avatar course semester thanksCount')
    .lean();
};

/**
 * Invalidate feed caches (call after new post).
 */
export const invalidateCache = async () => {
  try {
    const redis = await ensureRedis();
    if (!redis) return;
    await redis.set(CACHE_VERSION_KEY, randomUUID());
  } catch (err) {
    console.warn('Feed cache invalidation failed:', err.message);
  }
};

export default { getPersonalFeed, getGlobalFeed, getPostById, invalidateCache };
