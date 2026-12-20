import express from 'express';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import { query } from 'express-validator';
import { authenticate, requireVerified } from '../middleware/auth.js';
import { uploadMiddleware, handleMulterError, validateUploadedFiles } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { validateUpload, validatePagination, validateObjectId, handleValidation } from '../middleware/validate.js';
import { getPersonalFeed, getGlobalFeed, getPostById, invalidateCache } from '../services/feed.service.js';
import { createUploadJob } from '../services/upload.service.js';
import { createNotification } from '../services/notification.service.js';
import Post from '../models/Post.js';
import { validAcademicPair, canonicalCourse } from '../services/semester.service.js';
import { computeLeaderboard } from '../services/leaderboard.service.js';
import Thanks from '../models/Thanks.js';
import User from '../models/User.js';

import { serializePostMedia } from '../services/cloudinary.service.js';

const router = express.Router();
router.use(serializePostMedia);

/**
 * GET /api/posts/for-you
 * Get notes matching the current account course and semester.
 */
router.get(['/for-you', '/section/:section'], authenticate, validatePagination, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;

    const result = await getPersonalFeed(req.user.course, req.user.semester, page, limit);
    res.json(result);
  } catch (error) {
    console.error('Personal feed error:', error);
    res.status(500).json({ error: 'Failed to load feed' });
  }
});

/**
 * GET /api/posts/global
 * Get global feed (Global tab).
 */
router.get('/global', authenticate, validatePagination, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;

    const result = await getGlobalFeed(page, limit);
    res.json(result);
  } catch (error) {
    console.error('Global feed error:', error);
    res.status(500).json({ error: 'Failed to load feed' });
  }
});

/**
 * GET /api/posts/my
 * Get current user's posts.
 */
router.get('/my', authenticate, validatePagination, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const [posts, total] = await Promise.all([
      Post.find({ author: req.user._id })
        .populate('author', 'name avatar course semester')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Post.countDocuments({ author: req.user._id }),
    ]);

    res.json({
      posts,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    });
  } catch (error) {
    console.error('My posts error:', error);
    res.status(500).json({ error: 'Failed to load posts' });
  }
});

// Literal search terms are escaped before matching academic metadata.
router.get('/search', authenticate, validatePagination,
  query('q').optional().isString().bail().trim().isLength({ max: 100 }),
  handleValidation, async (req, res) => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const filter = { visible: true, status: 'ready' };
    if (req.query.q) {
      const escaped = req.query.q.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
      const match = new RegExp(escaped, 'i');
      filter.$or = ['subject', 'teacher', 'tags', 'course', 'semester', 'description'].map(field => ({ [field]: match }));
    }
    const [posts, total] = await Promise.all([
      Post.find(filter).populate('author', 'name avatar course semester')
        .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).maxTimeMS(3000).lean(),
      Post.countDocuments(filter).maxTimeMS(3000),
    ]);
    res.json({ posts, pagination: { page, limit, total, hasMore: page * limit < total } });
  } catch (error) {
    console.error('Search error:', error.message);
    res.status(error.code === 50 ? 503 : 500).json({ error: error.code === 50 ? 'Search temporarily unavailable' : 'Search failed' });
  }
});

router.get('/bookmarks', authenticate, validatePagination, async (req, res) => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const filter = { _id: { $in: req.user.bookmarks || [] }, visible: true, status: 'ready' };
    const [posts, total] = await Promise.all([
      Post.find(filter).populate('author', 'name avatar course semester')
        .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Post.countDocuments(filter),
    ]);
    res.json({ posts, pagination: { page, limit, total, hasMore: page * limit < total } });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load bookmarks' });
  }
});

router.put('/:id/bookmark', authenticate, ...validateObjectId('id'), async (req, res) => {
  try {
    const post = await Post.exists({ _id: req.params.id, visible: true, status: 'ready' });
    if (!post) return res.status(404).json({ error: 'Post not found' });
    await User.updateOne({ _id: req.user._id }, { $addToSet: { bookmarks: post._id } });
    res.json({ bookmarked: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save bookmark' });
  }
});

router.delete('/:id/bookmark', authenticate, ...validateObjectId('id'), async (req, res) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $pull: { bookmarks: req.params.id } });
    res.json({ bookmarked: false });
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove bookmark' });
  }
});

/**
 * GET /api/posts/:id
 * Get single post by ID.
 */
router.get('/:id', authenticate, ...validateObjectId('id'), async (req, res) => {
  try {
    const post = await getPostById(req.params.id, req.user);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }
    res.json({ post });
  } catch (error) {
    console.error('Get post error:', error);
    res.status(500).json({ error: 'Failed to load post' });
  }
});

/**
 * POST /api/posts/upload
 * Upload notes (files queued for async processing).
 */
router.post(
  '/upload',
  uploadLimiter,
  authenticate,
  requireVerified,
  (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (key !== undefined && !/^[A-Za-z0-9_-]{16,128}$/.test(key)) return res.status(400).json({ error: 'Invalid Idempotency-Key' });
    next();
  },
  uploadMiddleware.array('files', 10),
  handleMulterError,
  validateUpload,
  validateUploadedFiles,
  async (req, res) => {
    try {
      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: 'At least one file is required' });
      }

      if (!await validAcademicPair(req.body.course, req.body.semester)) {
        await Promise.allSettled(req.files.map(file => fs.unlink(file.path)));
        return res.status(400).json({ error: 'Select a valid course and semester' });
      }
      const metadata = {
        course: canonicalCourse(req.body.course),
        semester: req.body.semester || '',
        year: req.body.year || '',
        session: req.body.session || '',
        subject: req.body.subject,
        teacher: req.body.teacher || '',
        description: req.body.description || '',
        tags: req.body.tags ? (typeof req.body.tags === 'string' ? req.body.tags.split(',').map((t) => t.trim()) : req.body.tags) : [],
      };

      const { post, replayed } = await createUploadJob(req.user, metadata, req.files, req.get('Idempotency-Key'));

      res.status(replayed ? 200 : 201).json({
        message: 'Upload queued for processing',
        postId: post._id,
        status: post.status,
      });
    } catch (error) {
      console.error('Upload error:', error);
      await Promise.allSettled((req.files || []).map(file => fs.unlink(file.path)));
      res.status(error.status === 409 ? 409 : 500).json({ error: error.status === 409 ? error.message : 'Upload failed' });
    }
  }
);

/**
 * POST /api/posts/:id/thanks
 * Toggle thanks (like/upvote) on a post.
 */
const changeThanks = async (req, res) => {
  try {
    const userId = req.user._id;
    const result = await mongoose.connection.transaction(async session => {
      const post = await Post.findOne({ _id: req.params.id, visible: true, status: 'ready' }).session(session);
      if (!post) return null;
      const alreadyThanked = post.thanks.some(id => id.equals(userId));
      const thanked = req.method === 'POST' ? !alreadyThanked : req.method === 'PUT';
      if (thanked) {
        post.thanks.addToSet(userId);
        await Thanks.updateOne({ post: post._id, from: userId }, { $setOnInsert: { post: post._id, from: userId } }, { upsert: true, session });
      } else {
        post.thanks.pull(userId);
        await Thanks.deleteOne({ post: post._id, from: userId }, { session });
      }
      post.thanksCount = post.thanks.length;
      await post.save({ session });
      if (thanked !== alreadyThanked) {
        await User.updateOne({ _id: post.author }, [{ $set: { thanksCount: { $max: [0, { $add: [{ $ifNull: ['$thanksCount', 0] }, thanked ? 1 : -1] }] } } }], { session, updatePipeline: true });
        if (thanked) await createNotification({
          recipient: post.author, sender: userId, type: 'thanks', postId: post._id,
          message: req.user.name + ' thanked your notes on "' + post.subject + '"',
        }, session);
      }
      return { thanked, thanksCount: post.thanksCount, changed: thanked !== alreadyThanked };
    });
    if (!result) return res.status(404).json({ error: 'Post not found' });
    await invalidateCache();
    if (result.changed) {
      try { await computeLeaderboard(); } catch (error) { console.error('Leaderboard refresh failed:', error.message); }
    }
    res.json({ thanked: result.thanked, thanksCount: result.thanksCount });
  } catch (error) {
    console.error('Thanks error:', error.message);
    res.status(500).json({ error: 'Failed to process thanks' });
  }
};

router.post('/:id/thanks', authenticate, ...validateObjectId('id'), changeThanks);
router.put('/:id/thanks', authenticate, ...validateObjectId('id'), changeThanks);
router.delete('/:id/thanks', authenticate, ...validateObjectId('id'), changeThanks);

export default router;
