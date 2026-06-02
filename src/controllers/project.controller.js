import Project from '../models/Project.js';
import Task from '../models/Task.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';
import { logActivity } from '../utils/activityLogger.js';

// GET /api/projects?workspaceId=
export const getProjects = asyncHandler(async (req, res, next) => {
  const { workspaceId } = req.query;
  if (!workspaceId) return next(new AppError('workspaceId query param is required.', 400));

  const projects = await Project.find({ workspaceId })
    .populate('createdBy', 'name avatarUrl')
    .populate('members', 'name email avatarUrl')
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
    .populate('members', 'name email avatarUrl');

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

// DELETE /api/projects/:id
export const deleteProject = asyncHandler(async (req, res, next) => {
  const project = await Project.findById(req.params.id);
  if (!project) return next(new AppError('Project not found.', 404));

  // Cascade delete all tasks in project
  await Task.deleteMany({ projectId: project._id });
  await Project.findByIdAndDelete(req.params.id);

  res.status(200).json({ status: 'success', message: 'Project and all its tasks deleted.' });
});
