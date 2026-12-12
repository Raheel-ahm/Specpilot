const mongoose = require('mongoose');

const documentExtractionSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProjectFile',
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
    originalFilename: {
      type: String,
      required: true,
      trim: true,
    },
    fileType: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    extractionMethod: {
      type: String,
      required: true,
      trim: true,
    },
    rawText: {
      type: String,
      default: '',
    },
    cleanedText: {
      type: String,
      default: '',
    },
    isTruncatedSummary: {
      type: Boolean,
      default: false,
    },
    sourceReferences: {
      type: [String],
      default: [],
    },
    ocrConfidence: {
      type: Number,
      default: null,
    },
    needsReview: {
      type: Boolean,
      default: false,
    },
    warnings: {
      type: [String],
      default: [],
    },
    pageCount: {
      type: Number,
      default: 0,
    },
    processingStatus: {
      type: String,
      enum: ['Completed', 'Needs Review', 'Failed'],
      required: true,
    },
    processingDurationMs: {
      type: Number,
      default: 0,
    },
    processingErrors: {
      type: [String],
      default: [],
    },
    processedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: 'document_extractions',
  }
);

documentExtractionSchema.index({ project: 1, createdAt: -1 });

documentExtractionSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('DocumentExtraction', documentExtractionSchema);
