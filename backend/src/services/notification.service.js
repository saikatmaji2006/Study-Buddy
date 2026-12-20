import Notification from '../models/Notification.js';

/**
 * Create a notification.
 */
export const createNotification = async ({ recipient, sender = null, type, postId = null, message = '' }, session = null) => {
  // Don't notify yourself
  if (sender && recipient.toString() === sender.toString()) return null;

  const notification = new Notification({
    recipient,
    sender,
    type,
    postId,
    message,
  });
  return notification.save({ session });
};

/**
 * Get notifications for a user.
 */
export const getUserNotifications = async (userId, page = 1, limit = 20) => {
  const skip = (page - 1) * limit;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find({ recipient: userId })
      .populate('sender', 'name avatar')
      .populate('postId', 'subject description')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments({ recipient: userId }),
    Notification.countDocuments({ recipient: userId, read: false }),
  ]);

  return {
    notifications,
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      hasMore: page * limit < total,
    },
  };
};

/**
 * Mark a notification as read.
 */
export const markAsRead = async (notificationId, userId) => {
  return Notification.findOneAndUpdate(
    { _id: notificationId, recipient: userId },
    { read: true },
    { new: true }
  );
};

/**
 * Mark all notifications as read for a user.
 */
export const markAllAsRead = async (userId) => {
  return Notification.updateMany(
    { recipient: userId, read: false },
    { read: true }
  );
};

export default { createNotification, getUserNotifications, markAsRead, markAllAsRead };
