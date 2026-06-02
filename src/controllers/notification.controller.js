import Notification from '../models/Notification.js';
import { asyncHandler } from '../utils/AppError.js';

// GET /api/notifications
export const getNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(30);

  const unreadCount = await Notification.countDocuments({
    userId: req.user._id,
    isRead: false,
  });

  res.status(200).json({
    status: 'success',
    data: { notifications, unreadCount },
  });
});

// PATCH /api/notifications/mark-all-read
export const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
  res.status(200).json({ status: 'success', message: 'All notifications marked as read.' });
});

// PATCH /api/notifications/:id/read
export const markOneRead = asyncHandler(async (req, res) => {
  await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { isRead: true }
  );
  res.status(200).json({ status: 'success', message: 'Notification marked as read.' });
});

// DELETE /api/notifications/:id
export const deleteNotification = asyncHandler(async (req, res) => {
  await Notification.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  res.status(200).json({ status: 'success', message: 'Notification deleted.' });
});
