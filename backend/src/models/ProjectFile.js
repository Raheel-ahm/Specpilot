const mongoose = require('mongoose');

const PROCESSING_STATUSES = [
  'Uploaded',
  'Queued',
  'Extracting',
  'OCR Processing',
  'Completed',
  'Needs Review',
  'Failed',
  'Pending Processing',
  'Processing',
  'Processed',
];

const projectFileSchema = new mongoose.Schema(
  {
    gridFsFileId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      unique: true,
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
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadedByName: {
      type: String,
      trim: true,
      default: '',
    },
    uploadedByRole: {
      type: String,
      enum: ['client', 'engineer'],
      required: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storedName: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    extension: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    size: {
      type: Number,
      required: true,
      min: 1,
    },
    category: {
      type: String,
      enum: ['document', 'image'],
      required: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    checksum: {
      type: String,
      required: true,
      trim: true,
    },
    imageDimensions: {
      width: { type: Number, default: null },
      height: { type: Number, default: null },
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUSES,
      default: 'Uploaded',
    },
    extractionMethod: {
      type: String,
      trim: true,
      default: '',
    },
    ocrConfidence: {
      type: Number,
      default: null,
    },
    needsReview: {
      type: Boolean,
      default: false,
    },
    pageCount: {
      type: Number,
      default: null,
    },
    processingError: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'project_files_meta',
  }
);

projectFileSchema.index({ project: 1, checksum: 1 }, { unique: true });
projectFileSchema.index({ project: 1, createdAt: -1 });
projectFileSchema.index({ project: 1, category: 1 });

projectFileSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('ProjectFile', projectFileSchema);
module.exports.PROCESSING_STATUSES = PROCESSING_STATUSES;
