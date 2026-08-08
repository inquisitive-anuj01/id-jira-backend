import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/AppError.js';

// GET /api/users/me
export const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).populate('workspaceId', 'name iconUrl inviteToken');
  res.status(200).json({ status: 'success', data: { user } });
});

// PATCH /api/users/me
export const updateMe = asyncHandler(async (req, res, next) => {
  const { name, bio, avatarUrl } = req.body;

  // Prevent password update here
  if (req.body.password) {
    return next(new AppError('Use /api/auth/change-password to update your password.', 400));
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.user._id,
    { name, bio, avatarUrl },
    { new: true, runValidators: true }
  );

  res.status(200).json({ status: 'success', data: { user: updatedUser } });
});

// GET /api/users?workspaceId=
export const getUsers = asyncHandler(async (req, res, next) => {
  const { workspaceId, search } = req.query;
  if (!workspaceId) return next(new AppError('workspaceId query param is required.', 400));

  const filter = { workspaceId, isActive: true };

  if (search && search.length >= 2) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  const users = await User.find(filter)
    .select('name email avatarUrl role bio isActive createdAt')
    .sort({ name: 1 });

  res.status(200).json({ status: 'success', results: users.length, data: { users } });
});

// GET /api/users/:id
export const getUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id).select(
    'name email avatarUrl role bio isActive createdAt workspaceId'
  );
  if (!user) return next(new AppError('User not found.', 404));
  res.status(200).json({ status: 'success', data: { user } });
});

// PATCH /api/users/:id — admin updates any user
export const updateUser = asyncHandler(async (req, res, next) => {
  if (req.user.role !== 'admin') {
    return next(new AppError('Only admins can update other users.', 403));
  }

  const { name, bio, avatarUrl, role } = req.body;

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { name, bio, avatarUrl, role },
    { new: true, runValidators: true }
  );

  if (!user) return next(new AppError('User not found.', 404));

  res.status(200).json({ status: 'success', data: { user } });
});

// DELETE /api/users/:id — admin deactivates user
export const deactivateUser = asyncHandler(async (req, res, next) => {
  if (req.user.role !== 'admin') {
    return next(new AppError('Only admins can deactivate users.', 403));
  }

  const user = await User.findByIdAndUpdate(
    req.params.id,
    { isActive: false },
    { new: true }
  );

  if (!user) return next(new AppError('User not found.', 404));

  res.status(200).json({ status: 'success', message: `User ${user.name} has been deactivated.` });
});

// POST /api/users/push-token
export const savePushToken = asyncHandler(async (req, res, next) => {
  const { pushToken } = req.body;
  if (!pushToken) return next(new AppError('pushToken is required.', 400));

  await User.findByIdAndUpdate(req.user._id, { pushToken });

  res.status(200).json({ status: 'success', message: 'Push token saved.' });
});
