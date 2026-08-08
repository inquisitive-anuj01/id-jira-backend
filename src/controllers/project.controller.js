import Project from '../models/Project.js';
import Task from '../models/Task.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';
import { logActivity } from '../utils/activityLogger.js';

// GET /api/projects?workspaceId=
export const getProjects = asyncHandler(async (req, res, next) => {
  const { workspaceId } = req.query;
  if (!workspaceId) return next(new AppError('workspaceId query param is required.', 400));

  const userId = req.user._id;
  const role = req.user.role;

  let filter = { workspaceId };

  // Employees only see projects where visibleTo is empty OR contains their _id
  if (role === 'employee') {
    filter = {
      workspaceId,
      $or: [
        { visibleTo: { $size: 0 } },
        { visibleTo: { $exists: false } },
        { visibleTo: userId },
      ],
    };
  }

  const projects = await Project.find(filter)
    .populate('createdBy', 'name avatarUrl')
    .populate('members', 'name email avatarUrl')
    .populate('visibleTo', 'name email avatarUrl')
    .sort({ createdAt: -1 });

  res.status(200).json({ status: 'success', results: projects.length, data: { projects } });
});

// POST /api/projects
export const createProject = asyncHandler(async (req, res, next) => {
  const { name, description, workspaceId, color, icon, members } = req.body;

  if (!name || !workspaceId) {
    return next(new AppError('Name and workspaceId are required.', 400));
  }

  const project = await Project.create({
    name,
    description: description || '',
    workspaceId,
    color: color || '#6366f1',
    icon: icon || name.charAt(0).toUpperCase(),
    members: members || [req.user._id],
    createdBy: req.user._id,
    columnOrder: ['backlog', 'todo', 'in_progress', 'in_review', 'done'],
    visibleTo: [], // empty = visible to all by default
  });

  await logActivity({
    workspaceId,
    actorId: req.user._id,
    action: `created project "${name}"`,
    metadata: { projectId: project._id },
  });

  res.status(201).json({ status: 'success', data: { project } });
});

// GET /api/projects/:id
export const getProject = asyncHandler(async (req, res, next) => {
  const project = await Project.findById(req.params.id)
    .populate('createdBy', 'name avatarUrl')
    .populate('members', 'name email avatarUrl')
    .populate('visibleTo', 'name email avatarUrl');

  if (!project) return next(new AppError('Project not found.', 404));

  // Task stats for this project
  const [total, done, overdue, inProgress] = await Promise.all([
    Task.countDocuments({ projectId: project._id }),
    Task.countDocuments({ projectId: project._id, status: 'done' }),
    Task.countDocuments({
      projectId: project._id,
      dueDate: { $lt: new Date() },
      status: { $ne: 'done' },
    }),
    Task.countDocuments({ projectId: project._id, status: 'in_progress' }),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      project,
      stats: { total, done, overdue, inProgress, incomplete: total - done },
    },
  });
});

// PATCH /api/projects/:id
export const updateProject = asyncHandler(async (req, res, next) => {
  const { name, description, color, icon, members } = req.body;

  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  if (name) project.name = name;
  if (description !== undefined) project.description = description;
  if (color) project.color = color;
  if (icon) project.icon = icon;
  if (members) project.members = members;

  await project.save();

  res.status(200).json({ status: 'success', data: { project } });
});

// PATCH /api/projects/:id/visibility — admin/manager only
export const updateVisibility = asyncHandler(async (req, res, next) => {
  const { visibleTo } = req.body; // array of user IDs (empty = visible to all)

  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  project.visibleTo = Array.isArray(visibleTo) ? visibleTo : [];
  await project.save();

  const populated = await Project.findById(project._id)
    .populate('visibleTo', 'name email avatarUrl');

  await logActivity({
    workspaceId: project.workspaceId,
    actorId: req.user._id,
    action: visibleTo.length === 0
      ? `set project "${project.name}" visible to everyone`
      : `updated project "${project.name}" visibility to ${visibleTo.length} member(s)`,
    metadata: { projectId: project._id },
    notifyUserIds: visibleTo,
    notificationType: 'member_added',
    notificationMessage: `${req.user.name} added you to project "${project.name}"`,
    notificationLink: `/projects/${project._id}`,
  });

  res.status(200).json({ status: 'success', data: { project: populated } });
});

// DELETE /api/projects/:id
export const deleteProject = asyncHandler(async (req, res, next) => {
  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  // Cascade delete all tasks in project
  await Task.deleteMany({ projectId: project._id });
  await Project.findByIdAndDelete(req.params.id);

  res.status(200).json({ status: 'success', message: 'Project and all its tasks deleted.' });
});

// POST /api/projects/:id/statuses
export const addCustomStatus = asyncHandler(async (req, res, next) => {
  const { label, color } = req.body;
  if (!label) return next(new AppError('Label is required.', 400));

  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  // Create a URL-safe slug from the label
  const id = label.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
  if (!id) return next(new AppError('Invalid label — must contain letters or numbers.', 400));

  // Prevent duplicate slugs
  if (project.customStatuses.some(s => s.id === id)) {
    return next(new AppError('A status with that name already exists.', 409));
  }

  const maxOrder = project.customStatuses.reduce((m, s) => Math.max(m, s.order), 4);
  project.customStatuses.push({ id, label, color: color || '#6366f1', order: maxOrder + 1 });

  if (!project.columnOrder || project.columnOrder.length === 0) {
    project.columnOrder = ['backlog', 'todo', 'in_progress', 'in_review', 'done', ...project.customStatuses.filter(s => s.id !== id).map(s => s.id)];
  }
  if (!project.columnOrder.includes(id)) {
    project.columnOrder.push(id);
  }

  await project.save();

  res.status(201).json({ status: 'success', data: { project } });
});

// DELETE /api/projects/:id/statuses/:statusId
export const deleteCustomStatus = asyncHandler(async (req, res, next) => {
  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  const exists = project.customStatuses.some(s => s.id === req.params.statusId);
  if (!exists) return next(new AppError('Custom status not found.', 404));

  // Move any tasks in that status to backlog
  await Task.updateMany(
    { projectId: project._id, status: req.params.statusId },
    { $set: { status: 'backlog' } }
  );

  project.customStatuses = project.customStatuses.filter(s => s.id !== req.params.statusId);
  if (project.columnOrder) {
    project.columnOrder = project.columnOrder.filter(cId => cId !== req.params.statusId);
  }

  await project.save();

  res.status(200).json({ status: 'success', data: { project } });
});

// PATCH /api/projects/:id/statuses/reorder
// Body: { orderedIds: ['todo', 'my_status', 'in_progress', ...] }
export const reorderStatuses = asyncHandler(async (req, res, next) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) return next(new AppError('orderedIds must be an array.', 400));

  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  project.columnOrder = orderedIds;

  // Only reorder custom statuses that exist on this project
  project.customStatuses = project.customStatuses.map(s => ({
    ...s.toObject(),
    order: orderedIds.indexOf(s.id) !== -1 ? orderedIds.indexOf(s.id) : s.order,
  }));
  project.customStatuses.sort((a, b) => a.order - b.order);
  await project.save();

  res.status(200).json({ status: 'success', data: { project } });
});
