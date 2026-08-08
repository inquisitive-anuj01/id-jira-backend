import ActivityLog from '../models/ActivityLog.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import Task from '../models/Task.js';
import Project from '../models/Project.js';
import { Expo } from 'expo-server-sdk';

const expo = new Expo();

/**
 * Log an activity and send real-time system push notifications (WhatsApp style) to target users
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
    // 1. Create DB activity log
    await ActivityLog.create({ taskId, workspaceId, actorId, action, metadata });

    if (notifyUserIds.length > 0 && notificationType && notificationMessage) {
      const targetUserIds = notifyUserIds.filter(
        (id) => id && id.toString() !== actorId.toString()
      );

      if (targetUserIds.length > 0) {
        // 2. Fetch actor details
        const actor = await User.findById(actorId).select('name');
        const actorName = actor?.name || 'Someone';

        // 3. Fetch task & project info if available
        let taskTitle = '';
        let projectName = '';
        if (taskId) {
          const taskDoc = await Task.findById(taskId).populate('projectId', 'name');
          if (taskDoc) {
            taskTitle = taskDoc.title;
            if (taskDoc.projectId && typeof taskDoc.projectId === 'object') {
              projectName = taskDoc.projectId.name;
            }
          }
        }

        // 4. Fetch target users with names & push tokens
        const targetUsers = await User.find({
          _id: { $in: targetUserIds },
        }).select('name email pushToken');

        // 5. Insert DB notifications with enriched message
        const notifications = targetUsers.map((user) => {
          let customMsg = notificationMessage;
          if (notificationType === 'task_assigned') {
            customMsg = projectName
              ? `Hi ${user.name}, ${actorName} assigned you task "${taskTitle}" on project "${projectName}"`
              : `Hi ${user.name}, ${actorName} assigned you task "${taskTitle}"`;
          } else if (notificationType === 'member_added') {
            customMsg = `Hi ${user.name}, ${actorName} added you to a project`;
          }
          return {
            userId: user._id,
            type: notificationType,
            message: customMsg,
            isRead: false,
            link: notificationLink || (taskId ? `/tasks/${taskId}` : null),
          };
        });
        await Notification.insertMany(notifications);

        // 6. Construct and send Expo Push Notifications (System lockscreen banner)
        const pushMessages = [];
        for (const user of targetUsers) {
          if (user.pushToken && Expo.isExpoPushToken(user.pushToken)) {
            let pushBody = notificationMessage;
            if (notificationType === 'task_assigned') {
              pushBody = projectName
                ? `Hi ${user.name}, ${actorName} assigned you task "${taskTitle}" on project "${projectName}"`
                : `Hi ${user.name}, ${actorName} assigned you task "${taskTitle}"`;
            } else if (notificationType === 'member_added') {
              pushBody = `Hi ${user.name}, ${actorName} added you to a project`;
            }

            pushMessages.push({
              to: user.pushToken,
              sound: 'default',
              title: `🎯 JIRA X ID`,
              body: pushBody,
              badge: 1,
              priority: 'high',
              channelId: 'default',
              data: {
                taskId: taskId ? taskId.toString() : null,
                link: notificationLink || (taskId ? `/tasks/${taskId}` : null),
                type: notificationType,
              },
            });
          }
        }

        if (pushMessages.length > 0) {
          const chunks = expo.chunkPushNotifications(pushMessages);
          for (const chunk of chunks) {
            try {
              const ticketChunk = await expo.sendPushNotificationsAsync(chunk);
              console.log('📱 Push notification sent successfully:', ticketChunk);
            } catch (error) {
              console.error('Error sending push notification chunk:', error);
            }
          }
        }
      }
    }
  } catch (err) {
    console.error('Activity log / push error:', err.message);
  }
};
