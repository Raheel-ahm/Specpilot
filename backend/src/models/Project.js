const mongoose = require('mongoose');
const crypto = require('crypto');

const jiraCredentialsSchema = new mongoose.Schema(
  {
    baseUrl: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    encryptedApiToken: {
      type: String,
      default: '',
      select: false,
    },
    projectKey: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
  },
  { _id: false }
);

const projectActivitySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true, maxlength: 300 },
    category: {
      type: String,
      enum: ['project', 'invitation', 'files', 'requirements', 'consultation'],
      default: 'project',
    },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, trim: true, default: '' },
    actorRole: { type: String, enum: ['engineer', 'client', 'system'], default: 'system' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: true }
);

function generateProjectId() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SP-${year}-${suffix}`;
}

const projectSchema = new mongoose.Schema(
  {
    projectId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      default: generateProjectId,
    },
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      minlength: [2, 'Project name must be at least 2 characters'],
      maxlength: [150, 'Project name cannot exceed 150 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: '',
    },
    engineerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Engineer reference is required'],
    },
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    clients: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    invitedClientEmail: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'completed'],
        message: 'Project status must be either active or completed',
      },
      default: 'active',
    },
    activityLog: {
      type: [projectActivitySchema],
      default: [],
    },
    jiraCredentials: {
      type: jiraCredentialsSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    collection: 'projects',
  }
);

projectSchema.index({ engineerId: 1, createdAt: -1 });
projectSchema.index({ clientId: 1 });
projectSchema.index({ clients: 1 });
projectSchema.index({ invitedClientEmail: 1 });

projectSchema.set('toJSON', {
  transform: (_doc, ret) => {
    if (ret.jiraCredentials) {
      delete ret.jiraCredentials.encryptedApiToken;
    }
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Project', projectSchema);
