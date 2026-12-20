import express from 'express';
import { authenticate } from '../middleware/auth.js';
import { getUserNotifications, markAsRead, markAllAsRead } from '../services/notification.service.js';

import { validatePagination, validateObjectId } from '../middleware/validate.js';

const router = express.Router();

/**
 * GET /api/notifications
 * Get user notifications.
 */
router.get('/', authenticate, validatePagination, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const result = await getUserNotifications(req.user._id, page, limit);
    res.json(result);
  } catch (error) {
    console.error('Notifications error:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

/**
 * PUT /api/notifications/:id/read
 * Mark a notification as read.
 */
router.put('/:id/read', authenticate, ...validateObjectId('id'), async (req, res) => {
  try {
    const notification = await markAsRead(req.params.id, req.user._id);
    if (!notification) return res.status(404).json({ error: 'Notification not found' });
    res.json({ notification });
  } catch (error) {
    console.error('Mark read error:', error);
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

/**
 * PUT /api/notifications/read-all
 * Mark all notifications as read.
 */
router.put('/read-all', authenticate, async (req, res) => {
  try {
    await markAllAsRead(req.user._id);
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Mark all read error:', error);
    res.status(500).json({ error: 'Failed to mark all as read' });
  }
});

export default router;
