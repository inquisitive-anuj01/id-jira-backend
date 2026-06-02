import Workspace from '../models/Workspace.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';

/**
 * Factory: checkPermission('create_task')
 * Reads the user's workspace member entry and verifies their permissions[].
 * Admin role bypasses all checks.
 */
export const checkPermission = (permission) =>
  asyncHandler(async (req, res, next) => {
    const { user } = req;

    // Admin bypasses all permission checks
    if (user.role === 'admin') return next();

    // Get workspaceId from params, query, or body
    const workspaceId =
      req.params.workspaceId ||
      req.query.workspaceId ||
      req.body.workspaceId ||
      user.workspaceId;

    if (!workspaceId) {
      return next(new AppError('Workspace context is required.', 400));
    }

    const workspace = await Workspace.findById(workspaceId);
    if (!workspace) {
      return next(new AppError('Workspace not found.', 404));
    }

    const member = workspace.members.find(
      (m) => m.userId.toString() === user._id.toString()
    );

    if (!member) {
      return next(new AppError('You are not a member of this workspace.', 403));
    }

    if (!member.permissions.includes(permission)) {
      return next(
        new AppError(
          `You do not have permission to perform this action. Required: ${permission}`,
          403
        )
      );
    }

    // Attach workspace & member to req for downstream use
    req.workspace = workspace;
    req.member = member;
    next();
  });
