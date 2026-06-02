import Task from '../models/Task.js';
import Project from '../models/Project.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';

// GET /api/dashboard?workspaceId=
export const getDashboard = asyncHandler(async (req, res, next) => {
  const { workspaceId } = req.query;
  if (!workspaceId) return next(new AppError('workspaceId query param is required.', 400));

  const userId = req.user._id;
  const now = new Date();

  const [
    totalTasks,
    assignedTasks,
    completedTasks,
    overdueTasks,
    incompleteTasks,
    recentTasks,
    projects,
    members,
    recentActivity,
  ] = await Promise.all([
    // Total tasks in workspace
    Task.countDocuments({ workspaceId }),
    // Tasks assigned to me
    Task.countDocuments({ workspaceId, assigneeId: userId }),
    // Tasks completed
    Task.countDocuments({ workspaceId, status: 'done' }),
    // Overdue tasks (past due, not done)
    Task.countDocuments({ workspaceId, dueDate: { $lt: now }, status: { $ne: 'done' } }),
    // Incomplete tasks (not done)
    Task.countDocuments({ workspaceId, status: { $ne: 'done' } }),
    // 5 most recent tasks
    Task.find({ workspaceId })
      .populate('assigneeId', 'name avatarUrl')
      .populate('projectId', 'name color icon')
      .sort({ createdAt: -1 })
      .limit(5),
    // All projects
    Project.find({ workspaceId })
      .populate('createdBy', 'name avatarUrl')
      .sort({ createdAt: -1 })
      .limit(8),
    // Workspace members
    User.find({ workspaceId, isActive: true })
      .select('name email avatarUrl role')
      .limit(10),
    // Recent activity
    ActivityLog.find({ workspaceId })
      .populate('actorId', 'name avatarUrl')
      .sort({ createdAt: -1 })
      .limit(10),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      stats: {
        totalTasks,
        assignedTasks,
        completedTasks,
        overdueTasks,
        incompleteTasks,
      },
      recentTasks,
      projects,
      members,
      recentActivity,
    },
  });
});
