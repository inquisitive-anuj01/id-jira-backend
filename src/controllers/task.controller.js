import Task from '../models/Task.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';
import { logActivity } from '../utils/activityLogger.js';

// GET /api/tasks?projectId=&assigneeId=&status=&priority=&dueDate=
export const getTasks = asyncHandler(async (req, res, next) => {
  const { projectId, workspaceId, assigneeId, status, priority, dueDate, myTasks } = req.query;

  // Auto-archive tasks when loading the Kanban board or task list
  if (workspaceId) {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const archiveFilter = {
      workspaceId,
      status: 'done',
      updatedAt: { $lt: thirtyDaysAgo },
      isArchived: { $ne: true }
    };
    if (projectId) archiveFilter.projectId = projectId;
    
    await Task.updateMany(archiveFilter, {
      $set: { isArchived: true, archivedAt: new Date() }
    });
  }

  const filter = { isArchived: { $ne: true } };
  if (projectId) filter.projectId = projectId;
  if (workspaceId) filter.workspaceId = workspaceId;
  if (assigneeId) filter.assigneeId = assigneeId;
  if (myTasks === 'true') filter.assigneeId = req.user._id;
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (dueDate) filter.dueDate = { $lte: new Date(dueDate) };

  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 50;
  const skip = (page - 1) * limit;

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .populate('assigneeId', 'name email avatarUrl')
      .populate('createdBy', 'name avatarUrl')
      .populate('projectId', 'name color icon')
      .sort({ order: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Task.countDocuments(filter),
  ]);

  res.status(200).json({
    status: 'success',
    results: tasks.length,
    total,
    page,
    totalPages: Math.ceil(total / limit),
    data: { tasks },
  });
});

// POST /api/tasks
export const createTask = asyncHandler(async (req, res, next) => {
  const {
    title, description, projectId, workspaceId,
    assigneeId, status, priority, dueDate, startDate,
    subStatus, order,
  } = req.body;

  if (!title || !projectId || !workspaceId) {
    return next(new AppError('title, projectId, and workspaceId are required.', 400));
  }

  // Get the max order in the column for kanban ordering
  const maxOrderTask = await Task.findOne({ projectId, status: status || 'todo' })
    .sort({ order: -1 })
    .select('order');
  const nextOrder = order !== undefined ? order : (maxOrderTask ? maxOrderTask.order + 1 : 0);

  const task = await Task.create({
    title,
    description: description || '',
    projectId,
    workspaceId,
    assigneeId: assigneeId || null,
    createdBy: req.user._id,
    status: status || 'todo',
    subStatus: subStatus || '',
    priority: priority || 'medium',
    dueDate: dueDate || null,
    startDate: startDate || null,
    order: nextOrder,
  });

  const populatedTask = await Task.findById(task._id)
    .populate('assigneeId', 'name email avatarUrl')
    .populate('createdBy', 'name avatarUrl')
    .populate('projectId', 'name color icon');

  await logActivity({
    taskId: task._id,
    workspaceId,
    actorId: req.user._id,
    action: `created task "${title}"`,
    metadata: { status: task.status, priority: task.priority },
    notifyUserIds: assigneeId ? [assigneeId] : [],
    notificationType: 'task_assigned',
    notificationMessage: `${req.user.name} assigned you a new task: "${title}"`,
    notificationLink: `/tasks/${task._id}`,
  });

  res.status(201).json({ status: 'success', data: { task: populatedTask } });
});

// GET /api/tasks/:id
export const getTask = asyncHandler(async (req, res, next) => {
  const task = await Task.findById(req.params.id)
    .populate('assigneeId', 'name email avatarUrl')
    .populate('createdBy', 'name avatarUrl')
    .populate('projectId', 'name color icon')
    .populate('watchers', 'name avatarUrl');

  if (!task) return next(new AppError('Task not found.', 404));

  res.status(200).json({ status: 'success', data: { task } });
});

// PATCH /api/tasks/:id
export const updateTask = asyncHandler(async (req, res, next) => {
  const task = await Task.findById(req.params.id);
  if (!task) return next(new AppError('Task not found.', 404));

  const isAdminOrManager = req.user.role === 'admin' || req.user.role === 'manager';
  const isCreator = task.createdBy.toString() === req.user._id.toString();
  const isAssignee = task.assigneeId?.toString() === req.user._id.toString();

  // For non-admin/manager roles, check workspace-level edit_task permission
  if (!isAdminOrManager && !isCreator && !isAssignee) {
    const workspaceId = task.workspaceId || req.body.workspaceId || req.query.workspaceId;
    const workspace = workspaceId ? await Workspace.findById(workspaceId) : null;
    const member = workspace?.members.find(
      (m) => m.userId.toString() === req.user._id.toString()
    );
    const hasEditPermission = member?.permissions?.includes('edit_task');

    if (!hasEditPermission) {
      return next(new AppError('You do not have permission to edit this task.', 403));
    }
  }

  const allowedFields = [
    'title', 'description', 'status', 'subStatus', 'priority',
    'dueDate', 'startDate', 'assigneeId', 'order', 'watchers', 'attachments',
  ];

  const changes = [];
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      if (field === 'status' && task.status !== req.body[field]) {
        changes.push(`status changed from "${task.status}" to "${req.body[field]}"`);
      } else if (field === 'assigneeId' && task.assigneeId?.toString() !== req.body[field]) {
        changes.push(`reassigned task`);
      } else if (field === 'priority' && task.priority !== req.body[field]) {
        changes.push(`priority changed from "${task.priority}" to "${req.body[field]}"`);
      }
      task[field] = req.body[field];
    }
  });

  await task.save();

  const populatedTask = await Task.findById(task._id)
    .populate('assigneeId', 'name email avatarUrl')
    .populate('createdBy', 'name avatarUrl')
    .populate('projectId', 'name color icon');

  // Log each significant change
  for (const change of changes) {
    await logActivity({
      taskId: task._id,
      workspaceId: task.workspaceId,
      actorId: req.user._id,
      action: change,
      metadata: {},
      notifyUserIds: task.watchers || [],
      notificationType: 'task_status_changed',
      notificationMessage: `${req.user.name} ${change} on task "${task.title}"`,
      notificationLink: `/tasks/${task._id}`,
    });
  }

  res.status(200).json({ status: 'success', data: { task: populatedTask } });
});

// DELETE /api/tasks/:id
export const deleteTask = asyncHandler(async (req, res, next) => {
  const task = await Task.findById(req.params.id);
  if (!task) return next(new AppError('Task not found.', 404));

  await Task.findByIdAndDelete(req.params.id);

  await logActivity({
    workspaceId: task.workspaceId,
    actorId: req.user._id,
    action: `deleted task "${task.title}"`,
    metadata: { taskId: task._id },
  });

  res.status(200).json({ status: 'success', message: 'Task deleted successfully.' });
});

// PATCH /api/tasks/:id/status
export const changeStatus = asyncHandler(async (req, res, next) => {
  const { status } = req.body;
  const validStatuses = ['backlog', 'todo', 'in_progress', 'in_review', 'done'];

  if (!status || !validStatuses.includes(status)) {
    return next(new AppError(`Status must be one of: ${validStatuses.join(', ')}`, 400));
  }

  const task = await Task.findById(req.params.id);
  if (!task) return next(new AppError('Task not found.', 404));

  const oldStatus = task.status;
  task.status = status;
  await task.save();

  await logActivity({
    taskId: task._id,
    workspaceId: task.workspaceId,
    actorId: req.user._id,
    action: `changed status from "${oldStatus}" to "${status}"`,
    metadata: { oldStatus, newStatus: status },
    notifyUserIds: [...(task.watchers || []), task.assigneeId].filter(Boolean),
    notificationType: 'task_status_changed',
    notificationMessage: `${req.user.name} changed status of "${task.title}" to ${status}`,
    notificationLink: `/tasks/${task._id}`,
  });

  res.status(200).json({ status: 'success', data: { task } });
});

// PATCH /api/tasks/:id/assign
export const assignTask = asyncHandler(async (req, res, next) => {
  const { assigneeId } = req.body;

  const task = await Task.findById(req.params.id);
  if (!task) return next(new AppError('Task not found.', 404));

  if (assigneeId) {
    const user = await User.findById(assigneeId);
    if (!user) return next(new AppError('Assignee user not found.', 404));
  }

  task.assigneeId = assigneeId || null;
  await task.save();

  if (assigneeId) {
    await logActivity({
      taskId: task._id,
      workspaceId: task.workspaceId,
      actorId: req.user._id,
      action: `assigned task to user`,
      metadata: { assigneeId },
      notifyUserIds: [assigneeId],
      notificationType: 'task_assigned',
      notificationMessage: `${req.user.name} assigned you task "${task.title}"`,
      notificationLink: `/tasks/${task._id}`,
    });
  }

  const populatedTask = await Task.findById(task._id).populate(
    'assigneeId',
    'name email avatarUrl'
  );

  res.status(200).json({ status: 'success', data: { task: populatedTask } });
});

// PATCH /api/tasks/reorder — bulk update order for kanban drag-and-drop
export const reorderTasks = asyncHandler(async (req, res, next) => {
  const { tasks } = req.body; // [{ id, order, status }]

  if (!Array.isArray(tasks) || tasks.length === 0) {
    return next(new AppError('tasks array is required.', 400));
  }

  const bulkOps = tasks.map(({ id, order, status }) => ({
    updateOne: {
      filter: { _id: id },
      update: { $set: { order, ...(status && { status }) } },
    },
  }));

  await Task.bulkWrite(bulkOps);

  res.status(200).json({ status: 'success', message: 'Tasks reordered successfully.' });
});

// GET /api/tasks/:id/activity — activity log for a single task
export const getTaskActivity = asyncHandler(async (req, res, next) => {
  const ActivityLog = (await import('../models/ActivityLog.js')).default;

  const logs = await ActivityLog.find({ taskId: req.params.id })
    .populate('actorId', 'name avatarUrl')
    .sort({ createdAt: -1 })
    .limit(20);

  res.status(200).json({ status: 'success', data: { logs } });
});

// GET /api/tasks/archived?workspaceId=
export const getArchivedTasks = asyncHandler(async (req, res, next) => {
  const { workspaceId, projectId } = req.query;
  if (!workspaceId) return next(new AppError('workspaceId query param is required.', 400));

  // Auto-archive tasks: status 'done', older than 30 days, not yet archived
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  await Task.updateMany(
    {
      workspaceId,
      status: 'done',
      updatedAt: { $lt: thirtyDaysAgo },
      isArchived: { $ne: true }
    },
    {
      $set: { isArchived: true, archivedAt: new Date() }
    }
  );

  const filter = { workspaceId, isArchived: true };
  if (projectId) filter.projectId = projectId;

  const tasks = await Task.find(filter)
    .populate('assigneeId', 'name email avatarUrl')
    .populate('projectId', 'name color icon')
    .sort({ archivedAt: -1, updatedAt: -1 });

  res.status(200).json({ status: 'success', data: { tasks } });
});

// PATCH /api/tasks/:id/unarchive
export const unarchiveTask = asyncHandler(async (req, res, next) => {
  const task = await Task.findById(req.params.id);
  if (!task) return next(new AppError('Task not found.', 404));

  const isAdminOrManager = req.user.role === 'admin' || req.user.role === 'manager';
  const isCreator = task.createdBy.toString() === req.user._id.toString();
  const isAssignee = task.assigneeId?.toString() === req.user._id.toString();

  // For non-admin/manager roles, check workspace-level edit_task permission
  if (!isAdminOrManager && !isCreator && !isAssignee) {
    const workspaceId = task.workspaceId || req.body.workspaceId || req.query.workspaceId;
    const workspace = workspaceId ? await Workspace.findById(workspaceId) : null;
    const member = workspace?.members.find(
      (m) => m.userId.toString() === req.user._id.toString()
    );
    const hasEditPermission = member?.permissions?.includes('edit_task');

    if (!hasEditPermission) {
      return next(new AppError('You do not have permission to edit this task.', 403));
    }
  }

  task.isArchived = false;
  task.archivedAt = null;
  task.wasUnarchived = true; // Mark as unarchived
  task.status = 'todo'; // Restore to active workflow
  await task.save();

  await logActivity({
    taskId: task._id,
    workspaceId: task.workspaceId,
    actorId: req.user._id,
    action: `unarchived task "${task.title}"`,
    metadata: { status: task.status },
    notificationLink: `/tasks/${task._id}`,
  });

  res.status(200).json({ status: 'success', data: { task } });
});

// POST /api/tasks/auto-archive
export const autoArchiveProjectTasks = asyncHandler(async (req, res, next) => {
  const { workspaceId, projectId } = req.body;
  if (!workspaceId) return next(new AppError('workspaceId is required.', 400));

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const filter = {
    workspaceId,
    status: 'done',
    updatedAt: { $lt: thirtyDaysAgo },
    isArchived: { $ne: true }
  };
  if (projectId) filter.projectId = projectId;

  const result = await Task.updateMany(filter, {
    $set: { isArchived: true, archivedAt: new Date() }
  });

  res.status(200).json({ status: 'success', message: `${result.modifiedCount} tasks archived.` });
});

// PATCH /api/tasks/:id/archive
export const archiveTask = asyncHandler(async (req, res, next) => {
  const task = await Task.findById(req.params.id);
  if (!task) return next(new AppError('Task not found.', 404));

  const isAdminOrManager = req.user.role === 'admin' || req.user.role === 'manager';
  const isCreator = task.createdBy.toString() === req.user._id.toString();
  const isAssignee = task.assigneeId?.toString() === req.user._id.toString();

  // For non-admin/manager roles, check workspace-level edit_task permission
  if (!isAdminOrManager && !isCreator && !isAssignee) {
    const workspaceId = task.workspaceId || req.body.workspaceId || req.query.workspaceId;
    const workspace = workspaceId ? await Workspace.findById(workspaceId) : null;
    const member = workspace?.members.find(
      (m) => m.userId.toString() === req.user._id.toString()
    );
    const hasEditPermission = member?.permissions?.includes('edit_task');

    if (!hasEditPermission) {
      return next(new AppError('You do not have permission to edit this task.', 403));
    }
  }

  task.isArchived = true;
  task.archivedAt = new Date();
  task.wasUnarchived = false; // Reset the flag
  if (task.status !== 'done') {
    task.status = 'done'; // force status to done when archiving
  }
  await task.save();

  await logActivity({
    taskId: task._id,
    workspaceId: task.workspaceId,
    actorId: req.user._id,
    action: `archived task "${task.title}"`,
    metadata: { status: task.status },
    notificationLink: `/tasks/${task._id}`,
  });

  res.status(200).json({ status: 'success', data: { task } });
});

