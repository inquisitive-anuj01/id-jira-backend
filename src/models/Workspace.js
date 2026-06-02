import mongoose from 'mongoose';
import crypto from 'crypto';

const memberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['admin', 'manager', 'employee'],
      default: 'employee',
    },
    permissions: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Workspace name is required'],
      trim: true,
      maxlength: [100, 'Workspace name cannot exceed 100 characters'],
    },
    iconUrl: {
      type: String,
      default: null,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    inviteToken: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(32).toString('hex'),
    },
    members: [memberSchema],
  },
  { timestamps: true }
);

// Helper: get default permissions by role
workspaceSchema.statics.getDefaultPermissions = function (role) {
  const defaults = {
    admin: [
      'create_project', 'edit_project', 'delete_project',
      'create_task', 'edit_task', 'delete_task',
      'assign_task', 'change_task_status', 'comment',
      'manage_members_view', 'manage_workspace', 'manage_permissions',
    ],
    manager: [
      'create_project', 'edit_project',
      'create_task', 'edit_task', 'delete_task',
      'assign_task', 'manage_members_view', 'change_task_status', 'comment',
    ],
    employee: [
      'create_task', 'edit_own_task',
      'assign_task', 'change_task_status', 'comment',
    ],
  };
  return defaults[role] || defaults['employee'];
};

const Workspace = mongoose.model('Workspace', workspaceSchema);
export default Workspace;
