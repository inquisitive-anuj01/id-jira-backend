import mongoose from 'mongoose';

const customStatusSchema = new mongoose.Schema(
  {
    id:    { type: String, required: true },   // slug, e.g. "qa_testing"
    label: { type: String, required: true },
    color: { type: String, default: '#6366f1' },
    order: { type: Number, default: 99 },
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      maxlength: [150, 'Project name cannot exceed 150 characters'],
    },
    description: {
      type: String,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: '',
    },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    color: {
      type: String,
      default: '#6366f1',
    },
    icon: {
      type: String,
      maxlength: 2,
      default: 'P',
    },
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // Visibility: empty = visible to all; non-empty = only these users can see it
    visibleTo: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    // Project-specific custom statuses (beyond the 5 defaults)
    customStatuses: {
      type: [customStatusSchema],
      default: [],
    },
    columnOrder: {
      type: [String],
      default: undefined,
    },
  },
  { timestamps: true }
);

const Project = mongoose.model('Project', projectSchema);
export default Project;
