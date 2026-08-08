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
  const role = req.user.role;
  const isEmployee = role === 'employee';
  const now = new Date();

  // Task filter: employees see only their own tasks
  const taskFilter = isEmployee
    ? { workspaceId, $or: [{ assigneeId: userId }, { createdBy: userId }] }
    : { workspaceId };

  // Project filter: employees only see projects where visibleTo is empty or includes them
  const projectFilter = isEmployee
    ? {
        workspaceId,
        $or: [
          { visibleTo: { $size: 0 } },
          { visibleTo: { $exists: false } },
          { visibleTo: userId },
        ],
      }
    : { workspaceId };

  // Member filter: always all active workspace members
  const memberFilter = { workspaceId, isActive: true };

  const [
    totalTasks,
    assignedTasks,
    completedTasks,
    overdueTasks,
    incompleteTasks,
    recentTasks,
    projects,
    totalProjects,
    members,
    totalMembers,
    recentActivity,
  ] = await Promise.all([
    // Total tasks
    Task.countDocuments(taskFilter),
    // In-Progress tasks (replaces "assigned" for employees)
    isEmployee
      ? Task.countDocuments({ ...taskFilter, status: 'in_progress' })
      : Task.countDocuments({ workspaceId, assigneeId: userId }),
    // Completed tasks
    Task.countDocuments({ ...taskFilter, status: 'done' }),
    // Overdue tasks (past due, not done)
    Task.countDocuments({ ...taskFilter, dueDate: { $lt: now }, status: { $ne: 'done' } }),
    // Incomplete tasks (not done)
    Task.countDocuments({ ...taskFilter, status: { $ne: 'done' } }),
    // 5 most recent tasks
    Task.find(taskFilter)
      .populate('assigneeId', 'name avatarUrl')
      .populate('projectId', 'name color icon')
      .sort({ createdAt: -1 })
      .limit(5),
    // Projects (visibility-filtered), last 8 for display
    Project.find(projectFilter)
      .populate('createdBy', 'name avatarUrl')
      .populate('visibleTo', 'name avatarUrl')
      .sort({ createdAt: -1 })
      .limit(8),
    // Total project count (respecting visibility)
    Project.countDocuments(projectFilter),
    // All workspace members (no limit — for accurate count & display)
    User.find(memberFilter)
      .select('name email avatarUrl role'),
    // Total member count
    User.countDocuments(memberFilter),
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
        isEmployee, // hint for frontend labels
      },
      recentTasks,
      projects,
      totalProjects,   // true total (admin = all, employee = permitted)
      members,
      totalMembers,    // true total active workspace members
      recentActivity,
    },
  });
});
