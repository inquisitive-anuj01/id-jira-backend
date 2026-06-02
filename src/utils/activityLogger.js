import ActivityLog from '../models/ActivityLog.js';
import Notification from '../models/Notification.js';

/**
 * Log an activity and optionally create notifications for watchers
 */
export const logActivity = async ({
  taskId = null,
  workspaceId,
  actorId,
  action,
  metadata = {},
  notifyUserIds = [],
  notificationType = null,
  notificationMessage = null,
  notificationLink = null,
}) => {
  try {
    await ActivityLog.create({ taskId, workspaceId, actorId, action, metadata });

    if (notifyUserIds.length > 0 && notificationType && notificationMessage) {
      const notifications = notifyUserIds
        .filter((id) => id.toString() !== actorId.toString())
        .map((userId) => ({
          userId,
          type: notificationType,
          message: notificationMessage,
          isRead: false,
          link: notificationLink,
        }));

      if (notifications.length > 0) {
        await Notification.insertMany(notifications);
      }
    }
  } catch (err) {
    // Non-critical: don't crash the request if logging fails
    console.error('Activity log error:', err.message);
  }
};
