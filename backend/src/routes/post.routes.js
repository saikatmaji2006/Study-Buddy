import express from 'express';
import { authenticate, requireVerified } from '../middleware/auth.js';
import { uploadMiddleware, handleMulterError } from '../middleware/upload.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { validateUpload, validatePagination, validateObjectId } from '../middleware/validate.js';
import { getSectionFeed, getGlobalFeed, getPostById, invalidateCache } from '../services/feed.service.js';
import { createUploadJob } from '../services/upload.service.js';
import { createNotification } from '../services/notification.service.js';
import Post from '../models/Post.js';
import Thanks from '../models/Thanks.js';
import User from '../models/User.js';

const router = express.Router();

/**
 * GET /api/posts/section/:section
 * Get feed for a specific section (For You tab).
 */
router.get('/section/:section', authenticate, validatePagination, async (req, res) => {
  try {
    const { section } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;

    const result = await getSectionFeed(section.toUpperCase(), page, limit);
    res.json(result);
  } catch (error) {
    console.error('Section feed error:', error);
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
        .populate('author', 'name email avatar section course semester')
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

/**
 * GET /api/posts/:id
 * Get single post by ID.
 */
router.get('/:id', authenticate, ...validateObjectId('id'), async (req, res) => {
  try {
    const post = await getPostById(req.params.id);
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
  uploadMiddleware.array('files', 10),
  handleMulterError,
  validateUpload,
  async (req, res) => {
    try {
      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: 'At least one file is required' });
      }

      const metadata = {
        section: req.body.section.toUpperCase(),
        course: req.body.course,
        semester: req.body.semester || '',
        year: req.body.year || '',
        session: req.body.session || '',
        subject: req.body.subject,
        teacher: req.body.teacher || '',
        description: req.body.description || '',
        tags: req.body.tags ? (typeof req.body.tags === 'string' ? req.body.tags.split(',').map((t) => t.trim()) : req.body.tags) : [],
      };

      const post = await createUploadJob(req.user, metadata, req.files);

      res.status(201).json({
        message: 'Upload queued for processing',
        postId: post._id,
        status: post.status,
      });
    } catch (error) {
      console.error('Upload error:', error);
      res.status(500).json({ error: 'Upload failed' });
    }
  }
);

/**
 * POST /api/posts/:id/thanks
 * Toggle thanks (like/upvote) on a post.
 */
router.post('/:id/thanks', authenticate, ...validateObjectId('id'), async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.user._id;

    const post = await Post.findById(postId);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    // Check if already thanked
    const existingThanks = await Thanks.findOne({ post: postId, from: userId });

    if (existingThanks) {
      // Remove thanks
      await Thanks.deleteOne({ _id: existingThanks._id });
      post.thanks.pull(userId);
      post.thanksCount = Math.max(0, post.thanksCount - 1);
      await post.save();

      // Update author's thanksCount
      await User.findByIdAndUpdate(post.author, { $inc: { thanksCount: -1 } });

      return res.json({ thanked: false, thanksCount: post.thanksCount });
    }

    // Add thanks
    await Thanks.create({ post: postId, from: userId });
    post.thanks.addToSet(userId);
    post.thanksCount += 1;
    await post.save();

    // Update author's thanksCount
    await User.findByIdAndUpdate(post.author, { $inc: { thanksCount: 1 } });

    // Notify post author
    await createNotification({
      recipient: post.author,
      sender: userId,
      type: 'thanks',
      postId: post._id,
      message: `${req.user.name} thanked your notes on "${post.subject}"`,
    });

    // Invalidate cache
    await invalidateCache(post.section);

    res.json({ thanked: true, thanksCount: post.thanksCount });
  } catch (error) {
    console.error('Thanks error:', error);
    res.status(500).json({ error: 'Failed to process thanks' });
  }
});

export default router;
