const mongoose = require('mongoose');
const Project = require('../../models/Project');
const ProjectFile = require('../../models/ProjectFile');
const DocumentExtraction = require('../../models/DocumentExtraction');
const RequirementCandidate = require('../../models/RequirementCandidate');
const NlpProcessingJob = require('../../models/NlpProcessingJob');
const { checkAiServiceHealth } = require('../../services/documentProcessingService');
const {
  DEFAULT_DUPLICATE_THRESHOLD,
  enqueueNlpProcessing,
  recalculateProjectDuplicates,
  reanalyzeEditedRequirement,
} = require('../../services/nlpProcessingService');
const {
  createClientNotification,
  pushProjectActivity,
  getProjectAuthorizedClientIds,
} = require('../../services/notificationService');

async function resolveOwnedProject(req, res) {
  const code = String(req.params.projectId || '').trim().toUpperCase();
  const project = await Project.findOne({ projectId: code });
  if (!project) {
    res.status(404).json({ success: false, code: 'PROJECT_NOT_FOUND', message: 'Project not found.' });
    return null;
  }
  if (String(project.engineerId) !== String(req.user._id)) {
    res.status(403).json({
      success: false,
      code: 'PROJECT_ACCESS_DENIED',
      message: 'You do not have permission to access requirements for this project.',
    });
    return null;
  }
  return project;
}

function serializeRequirementForManager(doc, relatedLookup = null) {
  const duplicateFlags = (doc.duplicateFlags || []).map((dup) => {
    const relId = String(dup.relatedRequirementId || '');
    const relDoc = relatedLookup ? relatedLookup.get(relId) : null;
    return {
      relatedRequirementId: relId,
      relatedCandidateCode: dup.relatedCandidateCode || relDoc?.candidateId || '',
      relatedText: relDoc ? relDoc.editedSentence || relDoc.originalSentence : undefined,
      relatedSourceDocument: relDoc?.sourceDocumentName || undefined,
      relatedSourceRef: relDoc?.sourceRef || undefined,
      relatedReviewStatus: relDoc?.reviewStatus || undefined,
      similarityScore: dup.similarityScore,
      method: dup.method,
      matchType: dup.matchType,
      crossDocument: Boolean(dup.crossDocument),
      polarityConflict: Boolean(dup.polarityConflict),
      actorDifference: Boolean(dup.actorDifference),
      note: dup.note || '',
      detectedAt: dup.detectedAt || null,
    };
  });

  return {
    id: doc._id.toString(),
    candidateId: doc.candidateId,
    projectId: doc.projectId,
    sourceDocumentId: doc.sourceDocumentId ? doc.sourceDocumentId.toString() : '',
    sourceDocumentName: doc.sourceDocumentName || '',
    sourcePageNumber: doc.sourcePageNumber || 1,
    sourceParagraphRef: doc.sourceParagraphRef || '',
    sourceSheetName: doc.sourceSheetName || '',
    sourceRowRef: doc.sourceRowRef || '',
    sourceRef: doc.sourceRef || '',
    sourceRevision: doc.sourceRevision || 1,
    detectedRequirementId: doc.detectedRequirementId || null,
    originalSentence: doc.originalSentence,
    normalizedSentence: doc.normalizedSentence,
    editedSentence: doc.editedSentence || null,
    displaySentence: doc.editedSentence || doc.originalSentence,
    category: doc.category || 'Functional',
    actor: doc.actor ?? null,
    action: doc.action ?? null,
    object: doc.object ?? null,
    matchedRules: doc.matchedRules || [],
    identificationReason: doc.identificationReason || '',
    uncertain: Boolean(doc.uncertain),
    linguisticAnalysis: doc.linguisticAnalysis || {},
    ambiguityFlags: doc.ambiguityFlags || [],
    duplicateFlags,
    qualityIndicators: doc.qualityIndicators || {},
    reviewStatus: doc.reviewStatus,
    reviewedBy: doc.reviewedBy ? String(doc.reviewedBy._id || doc.reviewedBy) : null,
    reviewedAt: doc.reviewedAt || null,
    rejectionReason: doc.rejectionReason || '',
    sharedWithClient: Boolean(doc.sharedWithClient),
    sharedAt: doc.sharedAt || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

// GET /api/nlp
exports.index = async (_req, res) => {
  res.status(200).json({
    success: true,
    module: 'nlp',
    message: 'spaCy NLP requirement extraction, ambiguity analysis, and TF-IDF duplicate detection service is active.',
  });
};

// GET /api/nlp/health
exports.health = async (_req, res, next) => {
  try {
    const aiHealth = await checkAiServiceHealth();
    return res.status(aiHealth.reachable && aiHealth.spacy?.available ? 200 : 503).json({
      success: Boolean(aiHealth.reachable && aiHealth.spacy?.available),
      spacy: aiHealth.spacy || { available: false },
      duplicateThreshold: aiHealth.limits?.nlpDuplicateThreshold ?? DEFAULT_DUPLICATE_THRESHOLD,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/nlp/projects/:projectId/documents/:fileId/analyze
exports.analyzeDocument = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;

    const fileId = String(req.params.fileId || '').trim();
    if (!mongoose.Types.ObjectId.isValid(fileId)) {
      return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid document ID.' });
    }

    const fileDoc = await ProjectFile.findOne({ _id: fileId, project: project._id });
    if (!fileDoc) {
      return res.status(404).json({ success: false, code: 'FILE_NOT_FOUND', message: 'Document not found in this project.' });
    }

    const { job, duplicate } = await enqueueNlpProcessing({
      documentId: fileDoc._id,
      project,
      userId: req.user._id,
    });

    return res.status(202).json({
      success: true,
      alreadyQueued: Boolean(duplicate),
      message: duplicate
        ? `spaCy NLP analysis is already in progress for "${fileDoc.originalName}".`
        : `Queued "${fileDoc.originalName}" for spaCy NLP requirement extraction.`,
      jobId: job ? job._id.toString() : null,
      status: job?.status || 'Queued',
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/nlp/projects/:projectId/analyze — Run NLP across all extracted docs in project
exports.analyzeProjectDocuments = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;

    const extractions = await DocumentExtraction.find({
      project: project._id,
      processingStatus: { $in: ['Completed', 'Needs Review'] },
    }).select('documentId cleanedText');

    const valid = extractions.filter((e) => (e.cleanedText || '').trim().length > 0);
    if (valid.length === 0) {
      return res.status(400).json({
        success: false,
        code: 'NO_EXTRACTED_DOCUMENTS',
        message: 'No completed document extractions are available in this project yet.',
      });
    }

    const queuedJobs = [];
    for (const ext of valid) {
      try {
        const { job } = await enqueueNlpProcessing({
          documentId: ext.documentId,
          project,
          userId: req.user._id,
        });
        if (job) queuedJobs.push(job._id.toString());
      } catch {
        // Skip individual failed/deleted docs
      }
    }

    return res.status(202).json({
      success: true,
      message: `Queued ${queuedJobs.length} document(s) for spaCy NLP analysis.`,
      queuedCount: queuedJobs.length,
      jobIds: queuedJobs,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/nlp/projects/:projectId/status
exports.getProjectNlpStatus = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;

    const jobs = await NlpProcessingJob.find({ project: project._id })
      .populate('documentId', 'originalName extension processingStatus')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const activeCount = jobs.filter((j) => ['Queued', 'Analyzing'].includes(j.status)).length;
    const totalCandidates = await RequirementCandidate.countDocuments({ project: project._id });

    return res.status(200).json({
      success: true,
      projectId: project.projectId,
      activeJobsCount: activeCount,
      totalCandidates,
      jobs: jobs.map((j) => ({
        id: j._id.toString(),
        documentId: j.documentId?._id ? j.documentId._id.toString() : String(j.documentId || ''),
        documentName: j.documentId?.originalName || '',
        status: j.status,
        sourceRevision: j.sourceRevision,
        totalSentencesAnalyzed: j.totalSentencesAnalyzed,
        candidatesCreated: j.candidatesCreated,
        candidatesPreserved: j.candidatesPreserved,
        ambiguousCount: j.ambiguousCount,
        duplicatePairsCount: j.duplicatePairsCount,
        durationMs: j.durationMs,
        errorMessage: j.errorMessage || '',
        createdAt: j.createdAt,
        completedAt: j.completedAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/nlp/projects/:projectId/requirements
exports.listProjectRequirements = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;

    const allProjectReqs = await RequirementCandidate.find({ project: project._id })
      .sort({ candidateId: 1, createdAt: 1 })
      .lean();

    const lookupMap = new Map(allProjectReqs.map((r) => [r._id.toString(), r]));

    // Real DB statistics across the full project
    const stats = {
      total: allProjectReqs.length,
      pending: allProjectReqs.filter((r) => r.reviewStatus === 'Pending').length,
      accepted: allProjectReqs.filter((r) => r.reviewStatus === 'Accepted' || r.reviewStatus === 'Edited').length,
      edited: allProjectReqs.filter((r) => r.reviewStatus === 'Edited').length,
      rejected: allProjectReqs.filter((r) => r.reviewStatus === 'Rejected').length,
      ambiguous: allProjectReqs.filter((r) => (r.ambiguityFlags || []).length > 0).length,
      duplicates: allProjectReqs.filter((r) => (r.duplicateFlags || []).length > 0).length,
      shared: allProjectReqs.filter((r) => Boolean(r.sharedWithClient)).length,
    };

    // Apply optional query filters
    const statusFilter = String(req.query.status || '').trim();
    const ambiguousOnly = String(req.query.ambiguous || '').toLowerCase() === 'true';
    const duplicateOnly = String(req.query.duplicate || '').toLowerCase() === 'true';
    const documentIdFilter = String(req.query.documentId || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const filtered = allProjectReqs.filter((r) => {
      if (statusFilter && statusFilter !== 'All' && r.reviewStatus !== statusFilter) return false;
      if (ambiguousOnly && (r.ambiguityFlags || []).length === 0) return false;
      if (duplicateOnly && (r.duplicateFlags || []).length === 0) return false;
      if (documentIdFilter && String(r.sourceDocumentId) !== documentIdFilter) return false;
      if (q) {
        const hay = `${r.candidateId} ${r.detectedRequirementId || ''} ${r.originalSentence} ${r.editedSentence || ''} ${r.sourceDocumentName || ''} ${r.actor || ''} ${r.action || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return res.status(200).json({
      success: true,
      projectId: project.projectId,
      stats,
      duplicateThreshold: DEFAULT_DUPLICATE_THRESHOLD,
      requirements: filtered.map((r) => serializeRequirementForManager(r, lookupMap)),
    });
  } catch (err) {
    return next(err);
  }
};

async function findOwnedRequirement(project, reqIdParam, res) {
  const raw = String(reqIdParam || '').trim();
  let doc = null;
  if (mongoose.Types.ObjectId.isValid(raw)) {
    doc = await RequirementCandidate.findOne({ _id: raw, project: project._id });
  }
  if (!doc) {
    doc = await RequirementCandidate.findOne({ candidateId: raw.toUpperCase(), project: project._id });
  }
  if (!doc) {
    res.status(404).json({ success: false, code: 'REQUIREMENT_NOT_FOUND', message: 'Requirement candidate not found in this project.' });
    return null;
  }
  return doc;
}

// GET /api/nlp/projects/:projectId/requirements/:reqId
exports.getRequirementDetails = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    const relatedIds = (doc.duplicateFlags || []).map((d) => d.relatedRequirementId).filter(Boolean);
    const relatedDocs = relatedIds.length
      ? await RequirementCandidate.find({ _id: { $in: relatedIds }, project: project._id }).lean()
      : [];
    const lookup = new Map(relatedDocs.map((r) => [r._id.toString(), r]));

    return res.status(200).json({
      success: true,
      requirement: serializeRequirementForManager(doc, lookup),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/nlp/projects/:projectId/requirements/:reqId/ambiguity
exports.getRequirementAmbiguity = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    return res.status(200).json({
      success: true,
      candidateId: doc.candidateId,
      sentence: doc.editedSentence || doc.originalSentence,
      ambiguityCount: (doc.ambiguityFlags || []).length,
      ambiguityFlags: doc.ambiguityFlags || [],
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/nlp/projects/:projectId/requirements/:reqId/duplicates
exports.getRequirementDuplicates = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    const relatedIds = (doc.duplicateFlags || []).map((d) => d.relatedRequirementId).filter(Boolean);
    const relatedDocs = relatedIds.length
      ? await RequirementCandidate.find({ _id: { $in: relatedIds }, project: project._id }).lean()
      : [];
    const lookup = new Map(relatedDocs.map((r) => [r._id.toString(), r]));
    const serialized = serializeRequirementForManager(doc, lookup);

    return res.status(200).json({
      success: true,
      candidateId: doc.candidateId,
      sentence: serialized.displaySentence,
      duplicateCount: serialized.duplicateFlags.length,
      duplicateFlags: serialized.duplicateFlags,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/nlp/projects/:projectId/duplicates/recompute
exports.recomputeProjectDuplicates = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;

    const rawThreshold = req.body?.threshold;
    let threshold = DEFAULT_DUPLICATE_THRESHOLD;
    if (rawThreshold !== undefined && rawThreshold !== null && rawThreshold !== '') {
      const parsed = Number(rawThreshold);
      if (!Number.isFinite(parsed) || parsed < 0.1 || parsed > 1.0) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_THRESHOLD',
          message: 'Cosine similarity threshold must be a number between 0.10 and 1.00.',
        });
      }
      threshold = parsed;
    }

    const summary = await recalculateProjectDuplicates(project._id, threshold);
    return res.status(200).json({
      success: true,
      projectId: project.projectId,
      threshold: summary.threshold,
      duplicatePairsCount: summary.duplicatePairsCount,
      message: `Duplicate detection completed at threshold ${summary.threshold}.`,
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/nlp/projects/:projectId/requirements/:reqId/accept
exports.acceptRequirement = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    doc.reviewStatus = 'Accepted';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    doc.rejectionReason = '';
    if (req.body?.category && ['Functional', 'Non-Functional'].includes(req.body.category)) {
      doc.category = req.body.category;
    }
    await doc.save();

    await pushProjectActivity(project._id, {
      action: 'requirement_accepted',
      message: `${req.user.name} accepted requirement ${doc.candidateId}`,
      category: 'requirements',
      actor: req.user,
    });

    return res.status(200).json({
      success: true,
      message: `Requirement ${doc.candidateId} accepted.`,
      requirement: serializeRequirementForManager(doc),
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/nlp/projects/:projectId/requirements/:reqId/edit
exports.editRequirement = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    const editedSentence = typeof req.body?.editedSentence === 'string' ? req.body.editedSentence.trim() : '';
    if (!editedSentence || editedSentence.length < 5 || editedSentence.length > 2000) {
      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        field: 'editedSentence',
        message: 'Edited requirement text must be between 5 and 2000 characters.',
      });
    }

    const requestedCategory =
      req.body?.category && ['Functional', 'Non-Functional'].includes(req.body.category)
        ? req.body.category
        : null;
    const explicitCategoryOverride =
      requestedCategory && requestedCategory !== doc.category ? requestedCategory : null;

    doc.reviewStatus = 'Edited';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    doc.rejectionReason = '';

    // Preserve originalSentence untouched and re-run spaCy classification, ambiguity + project duplicate checks
    const updated = await reanalyzeEditedRequirement(doc, editedSentence, explicitCategoryOverride);

    await pushProjectActivity(project._id, {
      action: 'requirement_edited',
      message: `${req.user.name} edited requirement ${updated.candidateId}`,
      category: 'requirements',
      actor: req.user,
    });

    return res.status(200).json({
      success: true,
      message: `Requirement ${updated.candidateId} updated and re-analyzed.`,
      requirement: serializeRequirementForManager(updated),
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/nlp/projects/:projectId/requirements/:reqId/reject
exports.rejectRequirement = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    const reason = typeof req.body?.rejectionReason === 'string' ? req.body.rejectionReason.trim().slice(0, 500) : '';
    doc.reviewStatus = 'Rejected';
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    doc.rejectionReason = reason;
    // Automatically unshare if previously shared
    doc.sharedWithClient = false;
    doc.sharedAt = null;
    await doc.save();

    await pushProjectActivity(project._id, {
      action: 'requirement_rejected',
      message: `${req.user.name} rejected requirement candidate ${doc.candidateId}`,
      category: 'requirements',
      actor: req.user,
    });

    return res.status(200).json({
      success: true,
      message: `Requirement candidate ${doc.candidateId} rejected (preserved in review history).`,
      requirement: serializeRequirementForManager(doc),
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/nlp/projects/:projectId/requirements/:reqId/share
exports.toggleShareRequirement = async (req, res, next) => {
  try {
    const project = await resolveOwnedProject(req, res);
    if (!project) return;
    const doc = await findOwnedRequirement(project, req.params.reqId, res);
    if (!doc) return;

    const share = req.body?.shared !== undefined ? Boolean(req.body.shared) : true;

    if (share && !['Accepted', 'Edited'].includes(doc.reviewStatus)) {
      return res.status(400).json({
        success: false,
        code: 'REQUIREMENT_NOT_APPROVED',
        message: 'Only Accepted or Edited requirements can be explicitly shared with the Client.',
      });
    }

    doc.sharedWithClient = share;
    doc.sharedAt = share ? new Date() : null;
    doc.sharedBy = share ? req.user._id : null;
    await doc.save();

    await pushProjectActivity(project._id, {
      action: share ? 'requirement_shared' : 'requirement_unshared',
      message: share
        ? `${req.user.name} shared approved requirement ${doc.candidateId} with the Client`
        : `${req.user.name} removed ${doc.candidateId} from Client Shared Requirements`,
      category: 'requirements',
      actor: req.user,
    });

    if (share) {
      const clientIds = getProjectAuthorizedClientIds(project);
      await Promise.all(
        clientIds.map((cid) =>
          createClientNotification({
            userId: cid,
            project: project._id,
            projectId: project.projectId,
            category: 'requirements',
            title: 'Approved Requirement Shared',
            message: `${req.user.name} shared approved requirement ${doc.candidateId} in project ${project.projectId}.`,
          }).catch(() => {})
        )
      );
    }

    return res.status(200).json({
      success: true,
      message: share
        ? `Requirement ${doc.candidateId} is now visible to the Client (read-only).`
        : `Requirement ${doc.candidateId} has been removed from Client view.`,
      requirement: serializeRequirementForManager(doc),
    });
  } catch (err) {
    return next(err);
  }
};
