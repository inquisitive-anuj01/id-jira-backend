import Comment from '../models/Comment.js';
import Task from '../models/Task.js';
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

  await logActivity({
    taskId,
    workspaceId: task.workspaceId,
    actorId: req.user._id,
    action: `commented on task`,
    metadata: { commentId: comment._id },
    notifyUserIds: [...(task.watchers || []), task.assigneeId, task.createdBy].filter(Boolean),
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
