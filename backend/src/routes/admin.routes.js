import express from 'express';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import Thanks from '../models/Thanks.js';
import AdminAudit from '../models/AdminAudit.js';
import { query } from 'express-validator';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { validateObjectId, validatePagination, handleValidation } from '../middleware/validate.js';
import { createNotification } from '../services/notification.service.js';
import { invalidateCache } from '../services/feed.service.js';
import { deletePreview, deleteOriginal } from '../services/cloudinary.service.js';
import User from '../models/User.js';
import Post from '../models/Post.js';
import { getSemesters } from '../services/semester.service.js';
import Leaderboard from '../models/Leaderboard.js';
import Notification from '../models/Notification.js';
import { invalidateLeaderboardCache, computeLeaderboard } from '../services/leaderboard.service.js';

import { serializePostMedia } from '../services/cloudinary.service.js';

const router = express.Router();
router.use(serializePostMedia);

// All admin routes require auth + admin role
router.use(authenticate, requireAdmin);

// ── User Management ──

const userIsActive = (id) => ({ _id: id, deletedAt: null });

const preventSelfChange = (req, res, next) => {
  if (String(req.user._id) === req.params.id.toLowerCase()) {
    return res.status(409).json({ error: 'You cannot suspend, remove or change your own admin role' });
  }
  next();
};

const guardedAccountChange = (actor, action, filter, update, options = {}) => mongoose.connection.transaction(async session => {
  const authorized = await User.updateOne(
    { _id: actor, role: 'admin', status: 'verified', deletedAt: null },
    { $inc: { __v: 1 } }, { session }
  );
  if (!authorized.matchedCount) {
    const error = new Error('Admin access changed');
    error.status = 403;
    throw error;
  }
  const previous = await User.findOne(filter).select('role status').session(session);
  if (!previous) return null;
  const updated = await User.findOneAndUpdate(filter, update, { ...options, session });
  if (updated) await new AdminAudit({
    actor, target: updated._id, action,
    previousRole: previous.role, previousStatus: previous.status,
    currentRole: updated.role, currentStatus: updated.status,
  }).save({ session });
  return updated;
});

const notifyAccountChange = async (user, type, message) => {
  try {
    await createNotification({ recipient: user._id, type, message });
  } catch (error) {
    console.error('Account notification failed:', error.message);
  }
};

router.get('/users',
  validatePagination,
  query('status').optional().isIn(['pending', 'verified', 'banned']),
  query('role').optional().isIn(['student', 'admin']),
  query('q').optional().isString().bail().trim().isLength({ max: 100 }),
  handleValidation,
  async (req, res) => {
    try {
      const { status, role, q, page = 1, limit = 20 } = req.query;
      const filter = { deletedAt: null };
      if (status) filter.status = status;
      if (role) filter.role = role;
      if (q) {
        const escaped = q.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
        const match = new RegExp(escaped, 'i');
        filter.$or = ['name', 'email', 'semester', 'course'].map(field => ({ [field]: match }));
      }
      const [users, total] = await Promise.all([
        User.find(filter).select('name email avatar course semester role status statusBeforeBan createdAt')
          .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        User.countDocuments(filter),
      ]);
      res.json({ users, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) {
      console.error('Admin list users error:', error.message);
      res.status(500).json({ error: 'Failed to list users' });
    }
  }
);

router.put('/users/:id/verify', ...validateObjectId('id'), async (req, res) => {
  try {
    const filter = userIsActive(req.params.id);
    const user = await guardedAccountChange(req.user._id, 'verify',
      { ...filter, status: 'pending' }, { status: 'verified' }, { new: true }
    );
    if (user) {
      await notifyAccountChange(user, 'user_verified', 'Your account has been verified! You can now upload notes.');
      return res.json({ user });
    }
    const existing = await User.findOne(filter);
    if (!existing) return res.status(404).json({ error: 'User not found' });
    if (existing.status === 'verified') return res.json({ user: existing });
    res.status(409).json({ error: 'Restore this suspended account before verifying it' });
  } catch (error) {
    console.error('Verify user error:', error.message);
    res.status(error.status || 500).json({ error: 'Failed to verify user' });
  }
});

router.put('/users/:id/unverify', ...validateObjectId('id'), preventSelfChange, async (req, res) => {
  try {
    const filter = userIsActive(req.params.id);
    const user = await guardedAccountChange(req.user._id, 'unverify',
      { ...filter, role: 'student', status: 'verified' }, { status: 'pending' }, { new: true }
    );
    if (user) {
      await notifyAccountChange(user, 'system', 'Your account verification was revoked. Wait for administrator approval before uploading.');
      return res.json({ user });
    }
    const existing = await User.findOne(filter);
    if (!existing) return res.status(404).json({ error: 'User not found' });
    if (existing.role === 'student' && existing.status === 'pending') return res.json({ user: existing });
    res.status(409).json({ error: 'Only verified student accounts can have their verification revoked' });
  } catch (error) {
    console.error('Revoke verification error:', error.message);
    res.status(error.status || 500).json({ error: 'Failed to revoke verification' });
  }
});

router.put('/users/:id/ban', ...validateObjectId('id'), preventSelfChange, async (req, res) => {
  try {
    const filter = userIsActive(req.params.id);
    const user = await guardedAccountChange(req.user._id, 'suspend',
      { ...filter, status: { $in: ['pending', 'verified'] } },
      [{ $set: { statusBeforeBan: '$status', status: 'banned' } }],
      { new: true, updatePipeline: true }
    );
    if (user) {
      await notifyAccountChange(user, 'user_banned', 'Your account has been suspended.');
      return res.json({ user });
    }
    const existing = await User.findOne(filter);
    if (!existing) return res.status(404).json({ error: 'User not found' });
    res.json({ user: existing });
  } catch (error) {
    console.error('Suspend user error:', error.message);
    res.status(error.status || 500).json({ error: 'Failed to suspend user' });
  }
});

router.put('/users/:id/restore', ...validateObjectId('id'), async (req, res) => {
  try {
    const filter = userIsActive(req.params.id);
    const user = await guardedAccountChange(req.user._id, 'restore',
      { ...filter, status: 'banned' },
      [{ $set: { status: { $ifNull: ['$statusBeforeBan', 'pending'] } } }, { $unset: 'statusBeforeBan' }],
      { new: true, updatePipeline: true }
    );
    if (user) {
      await notifyAccountChange(user, 'system', 'Your StudyBuddy account has been restored.');
      return res.json({ user });
    }
    const existing = await User.findOne(filter);
    if (!existing) return res.status(404).json({ error: 'User not found' });
    res.json({ user: existing });
  } catch (error) {
    console.error('Restore user error:', error.message);
    res.status(error.status || 500).json({ error: 'Failed to restore user' });
  }
});

router.put('/users/:id/role', ...validateObjectId('id'), preventSelfChange, async (req, res) => {
  try {
    const { role } = req.body;
    if (!['student', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    const filter = userIsActive(req.params.id);
    if (role === 'admin') filter.status = 'verified';
    const user = await guardedAccountChange(req.user._id, 'role', filter, { role }, { new: true, runValidators: true });
    if (!user) {
      if (!await User.exists(userIsActive(req.params.id))) return res.status(404).json({ error: 'User not found' });
      return res.status(409).json({ error: 'Verify and restore the account before granting admin access' });
    }
    res.json({ user });
  } catch (error) {
    console.error('Change role error:', error.message);
    res.status(error.status || 500).json({ error: 'Failed to change role' });
  }
});

router.delete('/users/:id', ...validateObjectId('id'), preventSelfChange, async (req, res) => {
  try {
    // Keep the UID so Google sign-in cannot recreate a removed account.
    // Shared notes remain available under an anonymized author profile.
    const user = await guardedAccountChange(req.user._id, 'remove', userIsActive(req.params.id), {
      $set: {
        deletedAt: new Date(), status: 'banned', role: 'student',
        name: 'Deleted user', email: `removed-${req.params.id}@studybuddy.invalid`,
        avatar: '', course: '', semester: '', year: '', session: '', bookmarks: [],
      },
      $unset: { statusBeforeBan: '' },
    }, { new: true, runValidators: true });
    if (!user && !await User.exists({ _id: req.params.id, deletedAt: { $ne: null } })) {
      return res.status(404).json({ error: 'User not found' });
    }
    await Promise.all([
      Leaderboard.deleteOne({ user: req.params.id }),
      Notification.deleteMany({ recipient: req.params.id }),
      invalidateCache(),
      invalidateLeaderboardCache(),
    ]);
    await computeLeaderboard().catch(error => console.error('Leaderboard refresh:', error.message));
    res.json({ message: 'User account removed' });
  } catch (error) {
    console.error('Remove user error:', error.message);
    res.status(error.status || 500).json({ error: 'Failed to remove user' });
  }
});

// Post Management

/**
 * GET /api/admin/posts
 * List posts with optional filters (flagged, processing, etc.).
 */
router.get('/posts', validatePagination, query('visible').optional().isIn(['true', 'false']), query('flagged').optional().isIn(['true', 'false']), query('status').optional().isIn(['processing', 'ready', 'failed']), handleValidation, async (req, res) => {
  try {
    const { visible, flagged, status, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (visible !== undefined) filter.visible = visible === 'true';
    if (flagged !== undefined) filter.flagged = flagged === 'true';
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('author', 'name email avatar course semester')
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
    const post = await Post.findOneAndUpdate(
      { _id: req.params.id, status: 'ready', visible: false, 'files.0': { $exists: true }, files: { $not: { $elemMatch: { $or: [...(process.env.NODE_ENV === 'production' ? [{ deliveryType: { $ne: 'authenticated' } }, { malwareScannedAt: null }] : []), { downloadUrl: { $in: ['', null] } }, { previewUrl: { $in: ['', null] } }, { cloudinaryOriginalId: { $in: ['', null] } }, { cloudinaryPublicId: { $in: ['', null] } }] } } } },
      { visible: true, flagged: false },
      { new: true }
    );
    if (!post) {
      const existing = await Post.findOne({ _id: req.params.id, status: 'ready', visible: true });
      if (existing) return res.json({ post: existing });
      return res.status(409).json({ error: 'Post is unavailable or still processing' });
    }
    await invalidateCache();

    await createNotification({
      recipient: post.author,
      type: 'post_approved',
      postId: post._id,
      message: `Your notes on "${post.subject}" have been approved.`,
    });

    await invalidateCache();
    await computeLeaderboard().catch(error => console.error('Leaderboard refresh:', error.message));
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
    // Hide first, so retrying a failed provider cleanup cannot expose a broken post.
    const post = await Post.findOneAndUpdate({ _id: req.params.id },
      { $set: { visible: false, status: 'failed' } }, { returnDocument: 'after' }).select('+stagedFiles');
    if (!post) return res.status(404).json({ error: 'Post not found' });
    await invalidateCache();
    for (const file of post.files) {
      if (file.cloudinaryOriginalId) await deleteOriginal(file.cloudinaryOriginalId, file.deliveryType);
      if (file.cloudinaryPublicId) await deletePreview(file.cloudinaryPublicId, file.deliveryType);
    }
    await mongoose.connection.transaction(async session => {
      const removed = await Post.findOneAndDelete({ _id: post._id }, { session });
      if (!removed) return;
      await Thanks.deleteMany({ post: post._id }, { session });
      await Notification.deleteMany({ postId: post._id }, { session });
      await User.updateMany({ bookmarks: post._id }, { $pull: { bookmarks: post._id } }, { session });
      await User.updateOne({ _id: post.author }, [{ $set: { thanksCount: {
        $max: [0, { $subtract: [{ $ifNull: ['$thanksCount', 0] }, removed.thanks.length] }],
      } } }], { session, updatePipeline: true });
      await Leaderboard.deleteOne({ user: post.author }, { session });
    });
    await Promise.allSettled((post.stagedFiles || []).map(file => fs.unlink(file.tempPath)));
    await computeLeaderboard().catch(error => console.error('Leaderboard refresh:', error.message));

    res.json({ message: 'Post deleted' });
  } catch (error) {
    console.error('Delete post error:', error);
    res.status(500).json({ error: 'Failed to delete post' });
  }
});

// ── Semester Management ──

/**
 * GET /api/admin/semesters
 */
router.get('/semesters', async (_req, res) => {
  try { res.json({ semesters: await getSemesters() }); }
  catch (error) { console.error('Semester catalog:', error.message); res.status(503).json({ error: 'Failed to list semesters' }); }
});

router.get('/stats', async (req, res) => {
  try {
    const [totalUsers, pendingUsers, totalPosts, flaggedPosts, totalSemesters] = await Promise.all([
      User.countDocuments({ deletedAt: null }),
      User.countDocuments({ status: 'pending', deletedAt: null }),
      Post.countDocuments(),
      Post.countDocuments({ flagged: true }),
      getSemesters().then(semesters => semesters.length),
    ]);

    res.json({
      totalUsers,
      pendingUsers,
      totalPosts,
      flaggedPosts,
      totalSemesters,
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

export default router;
