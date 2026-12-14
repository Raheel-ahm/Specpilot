const mongoose = require('mongoose');

const clientNotificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
    },
    projectId: {
      type: String,
      uppercase: true,
      trim: true,
      default: '',
    },
    requirementId: String,
    category: {
      type: String,
      enum: ['invitation', 'requirements', 'consultation', 'files', 'project'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'client_notifications',
  }
);

clientNotificationSchema.index({ userId: 1, createdAt: -1 });
clientNotificationSchema.index({ userId: 1, read: 1 });

clientNotificationSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('ClientNotification', clientNotificationSchema);
