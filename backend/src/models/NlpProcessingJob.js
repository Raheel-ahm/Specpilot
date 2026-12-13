const mongoose = require('mongoose');

const NLP_JOB_STATUSES = ['Queued', 'Analyzing', 'Completed', 'Failed'];

const nlpProcessingJobSchema = new mongoose.Schema(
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
      enum: NLP_JOB_STATUSES,
      default: 'Queued',
      index: true,
    },
    sourceRevision: {
      type: Number,
      default: 1,
      min: 1,
    },
    totalSentencesAnalyzed: {
      type: Number,
      default: 0,
    },
    candidatesCreated: {
      type: Number,
      default: 0,
    },
    candidatesPreserved: {
      type: Number,
      default: 0,
    },
    ambiguousCount: {
      type: Number,
      default: 0,
    },
    duplicatePairsCount: {
      type: Number,
      default: 0,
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
    collection: 'nlp_processing_jobs',
  }
);

nlpProcessingJobSchema.index(
  { documentId: 1 },
  {
    name: 'uniq_active_nlp_job_per_document',
    unique: true,
    partialFilterExpression: { status: { $in: ['Queued', 'Analyzing'] } },
  }
);
nlpProcessingJobSchema.index({ documentId: 1, createdAt: -1 });
nlpProcessingJobSchema.index({ status: 1, createdAt: 1 });

nlpProcessingJobSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('NlpProcessingJob', nlpProcessingJobSchema);
module.exports.NLP_JOB_STATUSES = NLP_JOB_STATUSES;
