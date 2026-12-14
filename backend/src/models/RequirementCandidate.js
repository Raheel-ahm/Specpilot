const mongoose = require('mongoose');

const REVIEW_STATUSES = ['Pending', 'Accepted', 'Edited', 'Rejected'];

const ambiguityFlagSchema = new mongoose.Schema(
  {
    ambiguityType: { type: String, required: true, trim: true },
    phrase: { type: String, required: true, trim: true },
    explanation: { type: String, required: true, trim: true },
    clarificationQuestion: { type: String, required: true, trim: true },
    ruleId: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const duplicateFlagSchema = new mongoose.Schema(
  {
    relatedRequirementId: { type: mongoose.Schema.Types.ObjectId, ref: 'RequirementCandidate', required: true },
    relatedCandidateCode: { type: String, trim: true, default: '' },
    similarityScore: { type: Number, required: true, min: 0, max: 1 },
    method: { type: String, enum: ['exact_normalized', 'tfidf_cosine'], required: true },
    matchType: { type: String, enum: ['exact_duplicate', 'near_duplicate'], required: true },
    crossDocument: { type: Boolean, default: false },
    polarityConflict: { type: Boolean, default: false },
    actorDifference: { type: Boolean, default: false },
    note: { type: String, trim: true, default: '' },
    detectedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const requirementCandidateSchema = new mongoose.Schema(
  {
    candidateId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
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
    sourceDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProjectFile',
      required: true,
      index: true,
    },
    sourceDocumentName: {
      type: String,
      trim: true,
      default: '',
    },
    sourcePageNumber: {
      type: Number,
      default: 1,
    },
    sourceParagraphRef: {
      type: String,
      trim: true,
      default: '',
    },
    sourceSheetName: {
      type: String,
      trim: true,
      default: '',
    },
    sourceRowRef: {
      type: String,
      trim: true,
      default: '',
    },
    sourceRef: {
      type: String,
      trim: true,
      default: '',
    },
    sourceFingerprint: {
      type: String,
      required: true,
      trim: true,
    },
    sourceRevision: {
      type: Number,
      default: 1,
      min: 1,
    },
    detectedRequirementId: {
      type: String,
      trim: true,
      default: null,
    },
    originalSentence: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedSentence: {
      type: String,
      required: true,
      trim: true,
    },
    editedSentence: {
      type: String,
      trim: true,
      default: null,
    },
    category: {
      type: String,
      enum: ['Functional', 'Non-Functional'],
    },
    actor: {
      type: String,
      trim: true,
      default: null,
    },
    action: {
      type: String,
      trim: true,
      default: null,
    },
    object: {
      type: String,
      trim: true,
      default: null,
    },
    matchedRules: {
      type: [String],
      default: [],
    },
    identificationReason: {
      type: String,
      trim: true,
      default: '',
    },
    uncertain: {
      type: Boolean,
      default: false,
    },
    linguisticAnalysis: {
      tokenCount: { type: Number, default: 0 },
      tokens: { type: [mongoose.Schema.Types.Mixed], default: [] },
      modals: { type: [String], default: [] },
      negations: { type: [String], default: [] },
      conditions: { type: [String], default: [] },
      constraints: { type: [String], default: [] },
      entities: { type: [mongoose.Schema.Types.Mixed], default: [] },
      hasNegation: { type: Boolean, default: false },
    },
    ambiguityFlags: {
      type: [ambiguityFlagSchema],
      default: [],
    },
    duplicateFlags: {
      type: [duplicateFlagSchema],
      default: [],
    },
    qualityIndicators: {
      requirementPatternDetected: { type: Boolean, default: false },
      actorIdentified: { type: Boolean, default: false },
      actionIdentified: { type: Boolean, default: false },
      objectIdentified: { type: Boolean, default: false },
      ambiguousWordingDetected: { type: Boolean, default: false },
      potentialDuplicateDetected: { type: Boolean, default: false },
      sourceReferenceAvailable: { type: Boolean, default: false },
      lowConfidenceOcrSource: { type: Boolean, default: false },
      uncertainCandidate: { type: Boolean, default: false },
    },
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUSES,
      default: 'Pending',
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    clarificationReplies: [{
      author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      name: String,
      text: { type: String, trim: true, required: true, maxlength: 2000 },
      sharedAt: { type: Date, required: true },
      sentAt: { type: Date, default: Date.now },
    }],
    sharedWithClient: {
      type: Boolean,
      default: false,
      index: true,
    },
    sharedAt: {
      type: Date,
      default: null,
    },
    sharedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'requirements',
  }
);

requirementCandidateSchema.index({ project: 1, candidateId: 1 }, { unique: true });
requirementCandidateSchema.index({ project: 1, reviewStatus: 1, createdAt: -1 });
requirementCandidateSchema.index({ project: 1, sharedWithClient: 1 });
requirementCandidateSchema.index({ sourceDocumentId: 1, sourceFingerprint: 1 });

requirementCandidateSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('RequirementCandidate', requirementCandidateSchema);
module.exports.REVIEW_STATUSES = REVIEW_STATUSES;
