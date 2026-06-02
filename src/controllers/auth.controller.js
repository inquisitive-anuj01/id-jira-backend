import crypto from 'crypto';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import { generateToken, setTokenCookie, clearTokenCookie } from '../utils/generateToken.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';

// POST /api/auth/register — public self-signup
export const register = asyncHandler(async (req, res, next) => {
  const { name, email, password, workspaceName } = req.body;

  if (!name || !email || !password) {
    return next(new AppError('Name, email and password are required.', 400));
  }

  if (password.length < 6) {
    return next(new AppError('Password must be at least 6 characters.', 400));
  }

  const existing = await User.findOne({ email });
  if (existing) {
    return next(new AppError('An account with this email already exists.', 400));
  }

  // Create user — first user overall becomes admin
  const totalUsers = await User.countDocuments();
  const role = totalUsers === 0 ? 'admin' : 'employee';

  const user = await User.create({ name, email, password, role });

  // If workspaceName provided, create workspace and attach user as owner/admin
  let workspaceData = null;
  if (workspaceName) {
    const inviteToken = crypto.randomBytes(32).toString('hex');
    const workspace = await Workspace.create({
      name: workspaceName,
      ownerId: user._id,
      inviteToken,
      members: [
        {
          userId: user._id,
          role: 'admin',
          permissions: Workspace.getDefaultPermissions('admin'),
        },
      ],
    });
    user.workspaceId = workspace._id;
    user.role = 'admin';
    await user.save({ validateBeforeSave: false });
    workspaceData = { _id: workspace._id, name: workspace.name, inviteToken: workspace.inviteToken };
  }

  // Auto-login: issue JWT cookie + body token
  const token = generateToken(user._id);
  setTokenCookie(res, token);

  res.status(201).json({
    status: 'success',
    data: {
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        workspaceId: user.workspaceId,
        workspace: workspaceData,
      },
    },
  });
});

// POST /api/auth/login
export const login = asyncHandler(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(new AppError('Please provide email and password.', 400));
  }

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return next(new AppError('Incorrect email or password.', 401));
  }

  if (!user.isActive) {
    return next(new AppError('Your account has been deactivated. Contact your admin.', 403));
  }

  const token = generateToken(user._id);
  setTokenCookie(res, token);

  // Populate workspace info
  let workspaceData = null;
  if (user.workspaceId) {
    workspaceData = await Workspace.findById(user.workspaceId).select('name iconUrl');
  }

  res.status(200).json({
    status: 'success',
    data: {
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        workspaceId: user.workspaceId,
        workspace: workspaceData,
      },
    },
  });
});

// POST /api/auth/logout
export const logout = asyncHandler(async (req, res) => {
  clearTokenCookie(res);
  res.status(200).json({ status: 'success', message: 'Logged out successfully.' });
});

// PATCH /api/auth/change-password
export const changePassword = asyncHandler(async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return next(new AppError('Please provide current and new password.', 400));
  }

  if (newPassword.length < 6) {
    return next(new AppError('New password must be at least 6 characters.', 400));
  }

  const user = await User.findById(req.user._id).select('+password');

  if (!(await user.comparePassword(currentPassword))) {
    return next(new AppError('Your current password is incorrect.', 401));
  }

  user.password = newPassword;
  user.passwordChangedAt = new Date();
  await user.save();

  const token = generateToken(user._id);
  setTokenCookie(res, token);

  res.status(200).json({ status: 'success', message: 'Password changed successfully.', data: { token } });
});

// POST /api/auth/join/:inviteToken — join workspace via invite link
// Supports: new user (provide name+email+password) OR existing logged-in user (cookie)
export const joinWorkspace = asyncHandler(async (req, res, next) => {
  const { inviteToken } = req.params;
  const { name, email, password } = req.body;

  const workspace = await Workspace.findOne({ inviteToken });
  if (!workspace) {
    return next(new AppError('Invalid or expired invite link.', 404));
  }

  let user = req.user; // may be null if not logged in

  // New user path: register and join in one step
  if (!user) {
    if (!name || !email || !password) {
      return next(new AppError('Please provide your name, email and a password to join.', 400));
    }
    if (password.length < 6) {
      return next(new AppError('Password must be at least 6 characters.', 400));
    }
    const existing = await User.findOne({ email });
    if (existing) {
      return next(new AppError('An account with this email already exists. Please log in first.', 400));
    }
    user = await User.create({ name, email, password, role: 'employee', workspaceId: workspace._id });
  }

  // Check if already a member
  const alreadyMember = workspace.members.find(
    (m) => m.userId.toString() === user._id.toString()
  );
  if (alreadyMember) {
    return next(new AppError('You are already a member of this workspace.', 400));
  }

  const defaultPerms = Workspace.getDefaultPermissions('employee');
  workspace.members.push({ userId: user._id, role: 'employee', permissions: defaultPerms });
  await workspace.save();

  user.workspaceId = workspace._id;
  await user.save({ validateBeforeSave: false });

  // Issue token (auto-login after joining)
  const token = generateToken(user._id);
  setTokenCookie(res, token);

  res.status(200).json({
    status: 'success',
    message: `You have joined workspace: ${workspace.name}`,
    data: {
      token,
      user: { _id: user._id, name: user.name, email: user.email, role: user.role, workspaceId: workspace._id },
      workspace: { _id: workspace._id, name: workspace.name },
    },
  });
});

