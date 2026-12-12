const mongoose = require('mongoose');

const documentExtractionSectionSchema = new mongoose.Schema(
  {
    extractionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentExtraction',
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProjectFile',
      required: true,
      index: true,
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
    sectionIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    pageNumber: {
      type: Number,
      default: 1,
    },
    sheetName: {
      type: String,
      trim: true,
      default: '',
    },
    sourceRef: {
      type: String,
      trim: true,
      default: '',
    },
    extractionMethod: {
      type: String,
      trim: true,
      default: '',
    },
    rawText: {
      type: String,
      default: '',
    },
    cleanedText: {
      type: String,
      default: '',
    },
    ocrConfidence: {
      type: Number,
      default: null,
    },
    lowConfidence: {
      type: Boolean,
      default: false,
    },
    warnings: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'document_extraction_sections',
  }
);

documentExtractionSectionSchema.index({ documentId: 1, sectionIndex: 1 });

documentExtractionSectionSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('DocumentExtractionSection', documentExtractionSectionSchema);
