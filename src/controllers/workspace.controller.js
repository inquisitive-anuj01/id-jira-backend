import crypto from 'crypto';
import Workspace from '../models/Workspace.js';
import User from '../models/User.js';
import Task from '../models/Task.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';

// GET /api/workspaces/:id
export const getWorkspace = asyncHandler(async (req, res, next) => {
  const workspace = await Workspace.findById(req.params.id)
    .populate('ownerId', 'name email avatarUrl')
    .populate('members.userId', 'name email avatarUrl role');

  if (!workspace) return next(new AppError('Workspace not found.', 404));

  // Verify user is a member
  const isMember = workspace.members.some(
    (m) => m.userId._id.toString() === req.user._id.toString()
  );
  const isOwner = workspace.ownerId._id.toString() === req.user._id.toString();

  if (!isMember && !isOwner) {
    return next(new AppError('You are not a member of this workspace.', 403));
  }

  res.status(200).json({ status: 'success', data: { workspace } });
});

// PATCH /api/workspaces/:id
export const updateWorkspace = asyncHandler(async (req, res, next) => {
  const { name, iconUrl } = req.body;
  const workspace = await Workspace.findById(req.params.id);
  if (!workspace) return next(new AppError('Workspace not found.', 404));

  if (name) workspace.name = name;
  if (iconUrl !== undefined) workspace.iconUrl = iconUrl;
  await workspace.save();

  res.status(200).json({ status: 'success', data: { workspace } });
});

// DELETE /api/workspaces/:id
export const deleteWorkspace = asyncHandler(async (req, res, next) => {
  const workspace = await Workspace.findById(req.params.id);
  if (!workspace) return next(new AppError('Workspace not found.', 404));

  if (workspace.ownerId.toString() !== req.user._id.toString()) {
    return next(new AppError('Only the workspace owner can delete it.', 403));
  }

  await Workspace.findByIdAndDelete(req.params.id);
  // Detach all users from this workspace
  await User.updateMany({ workspaceId: req.params.id }, { workspaceId: null });

  res.status(200).json({ status: 'success', message: 'Workspace deleted successfully.' });
});

// POST /api/workspaces/:id/reset-invite
export const resetInviteToken = asyncHandler(async (req, res, next) => {
  const workspace = await Workspace.findById(req.params.id);
  if (!workspace) return next(new AppError('Workspace not found.', 404));

  workspace.inviteToken = crypto.randomBytes(32).toString('hex');
  await workspace.save();

  res.status(200).json({
    status: 'success',
    data: { inviteToken: workspace.inviteToken },
  });
});

// GET /api/workspaces/:id/members
export const getMembers = asyncHandler(async (req, res, next) => {
  const workspace = await Workspace.findById(req.params.id).populate(
    'members.userId',
    'name email avatarUrl role isActive createdAt'
  );
  if (!workspace) return next(new AppError('Workspace not found.', 404));

  res.status(200).json({
    status: 'success',
    data: { members: workspace.members },
  });
});

// PATCH /api/workspaces/:id/members/:userId/permissions
export const updateMemberPermissions = asyncHandler(async (req, res, next) => {
  const { permissions, role } = req.body;
  const workspace = await Workspace.findById(req.params.id);
  if (!workspace) return next(new AppError('Workspace not found.', 404));

  const member = workspace.members.find(
    (m) => m.userId.toString() === req.params.userId
  );
  if (!member) return next(new AppError('Member not found in workspace.', 404));

  if (permissions) member.permissions = permissions;
  if (role) member.role = role;

  await workspace.save();

  // Update user role on User model as well
  if (role) {
    await User.findByIdAndUpdate(req.params.userId, { role });
  }

  res.status(200).json({ status: 'success', data: { member } });
});

// DELETE /api/workspaces/:id/members/:userId
export const removeMember = asyncHandler(async (req, res, next) => {
  const workspace = await Workspace.findById(req.params.id);
  if (!workspace) return next(new AppError('Workspace not found.', 404));

  if (req.params.userId === req.user._id.toString()) {
    return next(new AppError('You cannot remove yourself from the workspace.', 400));
  }

  const memberIndex = workspace.members.findIndex(
    (m) => m.userId.toString() === req.params.userId
  );
  if (memberIndex === -1) return next(new AppError('Member not found in workspace.', 404));

  workspace.members.splice(memberIndex, 1);
  await workspace.save();

  // Completely delete the user record from the database
  await User.findByIdAndDelete(req.params.userId);

  // Unassign any tasks assigned to this user
  await Task.updateMany({ assigneeId: req.params.userId }, { assigneeId: null });

  res.status(200).json({ status: 'success', message: 'Member removed successfully.' });
});

// POST /api/workspaces — create workspace (admin only, called internally)
export const createWorkspace = asyncHandler(async (req, res, next) => {
  const { name, iconUrl } = req.body;
  if (!name) return next(new AppError('Workspace name is required.', 400));

  const defaultPerms = Workspace.getDefaultPermissions('admin');

  const workspace = await Workspace.create({
    name,
    iconUrl: iconUrl || null,
    ownerId: req.user._id,
    members: [
      {
        userId: req.user._id,
        role: 'admin',
        permissions: defaultPerms,
      },
    ],
  });

  // Attach workspace to the creating user
  await User.findByIdAndUpdate(req.user._id, { workspaceId: workspace._id, role: 'admin' });

  res.status(201).json({ status: 'success', data: { workspace } });
});

// POST /api/workspaces/:id/members — create a workspace member (admin only)
export const createWorkspaceMember = asyncHandler(async (req, res, next) => {
  const { name, email, password, role, permissions } = req.body;
  const workspaceId = req.params.id;

  if (!name || !email || !password) {
    return next(new AppError('Name, email, and password are required.', 400));
  }

  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) {
    return next(new AppError('Workspace not found.', 404));
  }

  // Check if email already exists
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return next(new AppError('A user with this email already exists.', 400));
  }

  const selectedRole = role || 'employee';

  // Create new user profile
  const newUser = await User.create({
    name,
    email,
    password,
    role: selectedRole,
    workspaceId: workspace._id,
  });

  // Determine permissions
  const finalPermissions = permissions || Workspace.getDefaultPermissions(selectedRole);

  // Add user to workspace members
  workspace.members.push({
    userId: newUser._id,
    role: selectedRole,
    permissions: finalPermissions,
  });

  await workspace.save();

  // Return success response with newly created user
  res.status(201).json({
    status: 'success',
    data: {
      user: {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        workspaceId: newUser.workspaceId,
      },
    },
  });
});
