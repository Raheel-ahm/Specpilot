const mongoose = require('mongoose');

const JOB_STATUSES = [
  'Queued',
  'Extracting',
  'OCR Processing',
  'Completed',
  'Needs Review',
  'Failed',
];

const documentProcessingJobSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProjectFile',
      required: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    projectId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'Queued',
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
      min: 1,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      default: null,
    },
    errorCode: {
      type: String,
      trim: true,
      default: '',
    },
    errorMessage: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  {
    timestamps: true,
    collection: 'document_processing_jobs',
  }
);

// Prevent duplicate active processing jobs for the same document
documentProcessingJobSchema.index(
  { documentId: 1 },
  {
    name: 'uniq_active_job_per_document',
    unique: true,
    partialFilterExpression: { status: { $in: ['Queued', 'Extracting', 'OCR Processing'] } },
  }
);
documentProcessingJobSchema.index({ documentId: 1, createdAt: -1 });
documentProcessingJobSchema.index({ status: 1, createdAt: 1 });

documentProcessingJobSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('DocumentProcessingJob', documentProcessingJobSchema);
module.exports.JOB_STATUSES = JOB_STATUSES;
