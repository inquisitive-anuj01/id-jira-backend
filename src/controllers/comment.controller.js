import Comment from '../models/Comment.js';
import Task from '../models/Task.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';
import { logActivity } from '../utils/activityLogger.js';

// GET /api/comments?taskId=
export const getComments = asyncHandler(async (req, res, next) => {
  const { taskId } = req.query;
  if (!taskId) return next(new AppError('taskId query param is required.', 400));

  const comments = await Comment.find({ taskId })
    .populate('userId', 'name email avatarUrl')
    .sort({ createdAt: 1 });

  res.status(200).json({ status: 'success', results: comments.length, data: { comments } });
});

// POST /api/comments
export const createComment = asyncHandler(async (req, res, next) => {
  const { taskId, body } = req.body;

  if (!taskId || !body) {
    return next(new AppError('taskId and body are required.', 400));
  }

  const task = await Task.findById(taskId);
  if (!task) return next(new AppError('Task not found.', 404));

  const comment = await Comment.create({
    taskId,
    userId: req.user._id,
    body,
  });

  const populated = await Comment.findById(comment._id).populate(
    'userId',
    'name email avatarUrl'
  );

  // Extract @[Name] bracket-format mentions from comment body
  // e.g. "Hey @[Jhon The Don] check this" → ["Jhon The Don"]
  const mentionPattern = /@\[([^\]]+)\]/g;
  const mentionMatches = [...body.matchAll(mentionPattern)].map(m => m[1].trim());

  let mentionedUserIds = [];
  if (mentionMatches.length > 0) {
    // Find users whose names match any of the mentions (case-insensitive)
    const mentionedUsers = await User.find({
      workspaceId: task.workspaceId,
      isActive: true,
      name: { $in: mentionMatches.map(n => new RegExp(`^${n}$`, 'i')) },
    }).select('_id');
    mentionedUserIds = mentionedUsers.map(u => u._id);
  }

  // Notify: watchers + assignee + createdBy + mentioned users (deduplicated)
  const notifySet = new Set([
    ...(task.watchers || []).map(String),
    task.assigneeId ? String(task.assigneeId) : null,
    String(task.createdBy),
    ...mentionedUserIds.map(String),
  ].filter(Boolean));

  const notifyUserIds = [...notifySet];

  // For @mentioned users, send a special tagged notification
  if (mentionedUserIds.length > 0) {
    await logActivity({
      taskId,
      workspaceId: task.workspaceId,
      actorId: req.user._id,
      action: `mentioned users in a comment on task`,
      metadata: { commentId: comment._id, mentionedUserIds },
      notifyUserIds: mentionedUserIds,
      notificationType: 'task_mention',
      notificationMessage: `${req.user.name} mentioned you in a comment on "${task.title}"`,
      notificationLink: `/tasks/${taskId}`,
    });
  }

  await logActivity({
    taskId,
    workspaceId: task.workspaceId,
    actorId: req.user._id,
    action: `commented on task`,
    metadata: { commentId: comment._id },
    // Notify only non-mentioned users here (mentioned ones already got their notification)
    notifyUserIds: notifyUserIds.filter(id => !mentionedUserIds.map(String).includes(String(id))),
    notificationType: 'task_commented',
    notificationMessage: `${req.user.name} commented on "${task.title}"`,
    notificationLink: `/tasks/${taskId}`,
  });

  res.status(201).json({ status: 'success', data: { comment: populated } });
});

// PATCH /api/comments/:id
export const updateComment = asyncHandler(async (req, res, next) => {
  const { body } = req.body;
  if (!body) return next(new AppError('body is required.', 400));

  const comment = await Comment.findById(req.params.id);
  if (!comment) return next(new AppError('Comment not found.', 404));

  if (comment.userId.toString() !== req.user._id.toString()) {
    return next(new AppError('You can only edit your own comments.', 403));
  }

  comment.body = body;
  comment.editedAt = new Date();
  await comment.save();

  const populated = await Comment.findById(comment._id).populate(
    'userId',
    'name email avatarUrl'
  );

  res.status(200).json({ status: 'success', data: { comment: populated } });
});

// DELETE /api/comments/:id
export const deleteComment = asyncHandler(async (req, res, next) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment) return next(new AppError('Comment not found.', 404));

  // Only own comment or admin can delete
  if (
    comment.userId.toString() !== req.user._id.toString() &&
    req.user.role !== 'admin'
  ) {
    return next(new AppError('You can only delete your own comments.', 403));
  }

  await Comment.findByIdAndDelete(req.params.id);

  res.status(200).json({ status: 'success', message: 'Comment deleted.' });
});
