import express from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validate.js';
import { createNotification } from '../services/notification.service.js';
import { invalidateCache } from '../services/feed.service.js';
import { deletePreview, deleteOriginal } from '../services/cloudinary.service.js';
import User from '../models/User.js';
import Post from '../models/Post.js';
import Section from '../models/Section.js';

const router = express.Router();

// All admin routes require auth + admin role
router.use(authenticate, requireAdmin);

// ── User Management ──

/**
 * GET /api/admin/users
 * List all users with optional status filter.
 */
router.get('/users', async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
      User.countDocuments(filter),
    ]);

    res.json({
      users,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error) {
    console.error('Admin list users error:', error);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

/**
 * PUT /api/admin/users/:id/verify
 * Approve a pending user.
 */
router.put('/users/:id/verify', ...validateObjectId('id'), async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { status: 'verified' }, { new: true });
    if (!user) return res.status(404).json({ error: 'User not found' });

    await createNotification({
      recipient: user._id,
      type: 'user_verified',
      message: 'Your account has been verified! You can now upload notes.',
    });

    res.json({ user });
  } catch (error) {
    console.error('Verify user error:', error);
    res.status(500).json({ error: 'Failed to verify user' });
  }
});

/**
 * PUT /api/admin/users/:id/ban
 * Ban a user.
 */
router.put('/users/:id/ban', ...validateObjectId('id'), async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, { status: 'banned' }, { new: true });
    if (!user) return res.status(404).json({ error: 'User not found' });

    await createNotification({
      recipient: user._id,
      type: 'user_banned',
      message: 'Your account has been suspended.',
    });

    res.json({ user });
  } catch (error) {
    console.error('Ban user error:', error);
    res.status(500).json({ error: 'Failed to ban user' });
  }
});

/**
 * PUT /api/admin/users/:id/role
 * Change user role.
 */
router.put('/users/:id/role', ...validateObjectId('id'), async (req, res) => {
  try {
    const { role } = req.body;
    if (!['student', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({ user });
  } catch (error) {
    console.error('Change role error:', error);
    res.status(500).json({ error: 'Failed to change role' });
  }
});

// ── Post Management ──

/**
 * GET /api/admin/posts
 * List posts with optional filters (flagged, processing, etc.).
 */
router.get('/posts', async (req, res) => {
  try {
    const { visible, flagged, status, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (visible !== undefined) filter.visible = visible === 'true';
    if (flagged !== undefined) filter.flagged = flagged === 'true';
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('author', 'name email avatar section')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Post.countDocuments(filter),
    ]);

    res.json({
      posts,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error) {
    console.error('Admin list posts error:', error);
    res.status(500).json({ error: 'Failed to list posts' });
  }
});

/**
 * PUT /api/admin/posts/:id/approve
 * Approve a flagged or pending post.
 */
router.put('/posts/:id/approve', ...validateObjectId('id'), async (req, res) => {
  try {
    const post = await Post.findByIdAndUpdate(
      req.params.id,
      { visible: true, flagged: false },
      { new: true }
    );
    if (!post) return res.status(404).json({ error: 'Post not found' });

    await createNotification({
      recipient: post.author,
      type: 'post_approved',
      postId: post._id,
      message: `Your notes on "${post.subject}" have been approved.`,
    });

    await invalidateCache(post.section);
    res.json({ post });
  } catch (error) {
    console.error('Approve post error:', error);
    res.status(500).json({ error: 'Failed to approve post' });
  }
});

/**
 * DELETE /api/admin/posts/:id
 * Delete a post and cleanup Cloudinary resources.
 */
router.delete('/posts/:id', ...validateObjectId('id'), async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });

    // Cleanup Cloudinary resources
    for (const file of post.files) {
      if (file.cloudinaryOriginalId) await deleteOriginal(file.cloudinaryOriginalId);
      if (file.cloudinaryPublicId) await deletePreview(file.cloudinaryPublicId);
    }

    await Post.findByIdAndDelete(req.params.id);
    await invalidateCache(post.section);

    res.json({ message: 'Post deleted' });
  } catch (error) {
    console.error('Delete post error:', error);
    res.status(500).json({ error: 'Failed to delete post' });
  }
});

// ── Section Management ──

/**
 * GET /api/admin/sections
 */
router.get('/sections', async (req, res) => {
  try {
    const sections = await Section.find()
      .sort({ name: 1 })
      .lean();
    res.json({ sections });
  } catch (error) {
    console.error('List sections error:', error);
    res.status(500).json({ error: 'Failed to list sections' });
  }
});

/**
 * POST /api/admin/sections
 */
router.post('/sections', async (req, res) => {
  try {
    const { name, course, semester, year, session } = req.body;
    if (!name || !course || !semester || !year || !session) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const section = await Section.create({
      name: name.toUpperCase(),
      course,
      semester,
      year,
      session,
    });

    res.status(201).json({ section });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'Section already exists' });
    }
    console.error('Create section error:', error);
    res.status(500).json({ error: 'Failed to create section' });
  }
});

// ── Dashboard Stats ──

/**
 * GET /api/admin/stats
 */
router.get('/stats', async (req, res) => {
  try {
    const [totalUsers, pendingUsers, totalPosts, flaggedPosts, totalSections] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'pending' }),
      Post.countDocuments(),
      Post.countDocuments({ flagged: true }),
      Section.countDocuments(),
    ]);

    res.json({
      totalUsers,
      pendingUsers,
      totalPosts,
      flaggedPosts,
      totalSections,
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

export default router;
