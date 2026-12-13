const crypto = require('crypto');
const axios = require('axios');
const Project = require('../models/Project');
const ProjectFile = require('../models/ProjectFile');
const DocumentExtraction = require('../models/DocumentExtraction');
const DocumentExtractionSection = require('../models/DocumentExtractionSection');
const RequirementCandidate = require('../models/RequirementCandidate');
const NlpProcessingJob = require('../models/NlpProcessingJob');
const { pushProjectActivity } = require('./notificationService');

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');
const NLP_CONCURRENCY = Math.max(1, Math.min(Number(process.env.NLP_CONCURRENCY) || 2, 4));
const NLP_TIMEOUT_MS = Math.max(15000, Number(process.env.NLP_TIMEOUT_MS) || 90000);
const DEFAULT_DUPLICATE_THRESHOLD = (() => {
  const val = Number(process.env.NLP_DUPLICATE_THRESHOLD);
  return Number.isFinite(val) && val >= 0.1 && val <= 1.0 ? val : 0.85;
})();

let activeNlpWorkers = 0;
let nlpDrainScheduled = false;

function getInternalSecret() {
  return (process.env.AI_SERVICE_SECRET || '').trim();
}

function buildSourceFingerprint(documentId, sourceRef, normalizedSentence, occurrenceIndex = 1) {
  const norm = String(normalizedSentence || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const occSuffix = occurrenceIndex > 1 ? `|occ=${occurrenceIndex}` : '';
  return crypto
    .createHash('sha256')
    .update(`${String(documentId)}|${String(sourceRef || '')}|${norm}${occSuffix}`)
    .digest('hex');
}

function inferRequirementCategory(candidate) {
  if (candidate?.preliminaryCategory === 'Functional' || candidate?.preliminaryCategory === 'Non-Functional') {
    return candidate.preliminaryCategory;
  }
  const detId = String(candidate?.detectedRequirementId || '').toUpperCase();
  if (detId.startsWith('NFR')) return 'Non-Functional';
  const text = `${candidate?.normalizedSentence || candidate?.originalSentence || ''} ${candidate?.source?.sheetName || ''}`.toLowerCase();
  if (
    /\b(?:non-functional|performance|latency|response time|load time|uptime|availability|scalability|scalable|security|bcrypt|encrypt|wcag|accessibility|throughput|user[\s-]?friendly|easy to use|intuitive|usability|reliable|reliability|unauthorized access|role-based access)\b/.test(
      text
    ) ||
    (/\b(?:respond|load|render|process|complete|execute|handle)\b/.test(text) &&
      /\b(?:quickly|fast|rapidly|immediately|efficiently|efficient|within\s+\d+(?:\.\d+)?\s*(?:ms|millisecond|milliseconds|sec|second|seconds|min|minute|minutes)|under\s+\d+(?:\.\d+)?\s*(?:ms|sec|second|seconds))\b/.test(
        text
      ))
  ) {
    return 'Non-Functional';
  }
  return 'Functional';
}

async function allocateNextCandidateNumbers(projectObjectId, count) {
  if (count <= 0) return [];
  const existing = await RequirementCandidate.find({ project: projectObjectId })
    .select('candidateId')
    .lean();

  let maxNum = 0;
  for (const row of existing) {
    const m = /^REQ-(\d+)$/i.exec(row.candidateId || '');
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }

  const codes = [];
  for (let i = 1; i <= count; i += 1) {
    codes.push(`REQ-${String(maxNum + i).padStart(3, '0')}`);
  }
  return codes;
}

function sanitizeNlpError(err) {
  if (err?.response?.data?.detail) {
    const detail = err.response.data.detail;
    if (typeof detail === 'object' && detail.message) {
      return { code: detail.code || 'NLP_FAILED', message: String(detail.message).slice(0, 450) };
    }
    if (typeof detail === 'string') {
      return { code: 'NLP_FAILED', message: detail.slice(0, 450) };
    }
  }
  if (err?.code === 'ECONNREFUSED' || err?.code === 'ENOTFOUND') {
    return { code: 'AI_SERVICE_UNAVAILABLE', message: 'spaCy NLP service is temporarily unavailable.' };
  }
  return {
    code: err?.code || 'NLP_FAILED',
    message:
      err?.message && !/MONGO_URI|SECRET|PASS|mongodb\+srv/i.test(err.message)
        ? String(err.message).slice(0, 450)
        : 'NLP analysis failed unexpectedly.',
  };
}

async function recalculateProjectDuplicates(projectObjectId, threshold = DEFAULT_DUPLICATE_THRESHOLD) {
  const secret = getInternalSecret();
  if (!secret || secret.length < 24) return { duplicatePairsCount: 0, threshold };

  const project = await Project.findById(projectObjectId).select('projectId');
  if (!project) return { duplicatePairsCount: 0, threshold };

  const allReqs = await RequirementCandidate.find({ project: projectObjectId })
    .select('_id candidateId sourceDocumentId originalSentence editedSentence actor reviewStatus')
    .lean();

  if (allReqs.length === 0) return { duplicatePairsCount: 0, threshold };

  const payloadCandidates = allReqs.map((r) => ({
    id: r._id.toString(),
    candidateCode: r.candidateId,
    documentId: r.sourceDocumentId ? r.sourceDocumentId.toString() : '',
    text: r.editedSentence || r.originalSentence,
    actor: r.actor || null,
  }));

  const { data } = await axios.post(
    `${AI_SERVICE_URL}/internal/nlp/detect-duplicates`,
    {
      projectId: project.projectId,
      threshold,
      candidates: payloadCandidates,
    },
    {
      timeout: NLP_TIMEOUT_MS,
      headers: { 'X-Internal-Service-Token': secret },
    }
  );

  const matchesById = data.matchesById || {};
  const detectedAt = new Date();
  const bulkOps = allReqs.map((r) => {
    const rawMatches = matchesById[r._id.toString()] || [];
    const formatted = rawMatches.map((m) => ({
      relatedRequirementId: m.relatedRequirementId,
      relatedCandidateCode: m.relatedCandidateCode || '',
      similarityScore: m.similarityScore,
      method: m.method,
      matchType: m.matchType,
      crossDocument: Boolean(m.crossDocument),
      polarityConflict: Boolean(m.polarityConflict),
      actorDifference: Boolean(m.actorDifference),
      note: m.note || '',
      detectedAt,
    }));
    return {
      updateOne: {
        filter: { _id: r._id },
        update: {
          $set: {
            duplicateFlags: formatted,
            'qualityIndicators.potentialDuplicateDetected': formatted.length > 0,
          },
        },
      },
    };
  });

  if (bulkOps.length > 0) {
    await RequirementCandidate.bulkWrite(bulkOps);
  }

  return {
    duplicatePairsCount: Number(data.duplicatePairsCount) || 0,
    threshold: Number(data.threshold) || threshold,
  };
}

async function reanalyzeEditedRequirement(requirementDoc, editedSentence, explicitCategoryOverride = null) {
  const secret = getInternalSecret();
  if (!secret || secret.length < 24) {
    const err = new Error('Internal NLP service token is not configured.');
    err.status = 503;
    throw err;
  }

  const { data } = await axios.post(
    `${AI_SERVICE_URL}/internal/nlp/analyze-sentence`,
    {
      sentence: editedSentence,
      lowConfidenceOcr: Boolean(requirementDoc.qualityIndicators?.lowConfidenceOcrSource),
      sourceRef: requirementDoc.sourceRef || '',
      pageNumber: requirementDoc.sourcePageNumber || 1,
    },
    {
      timeout: NLP_TIMEOUT_MS,
      headers: { 'X-Internal-Service-Token': secret },
    }
  );

  const analysis = data.analysis;
  requirementDoc.editedSentence = editedSentence.trim();
  requirementDoc.normalizedSentence = analysis.normalizedSentence || editedSentence.trim();
  requirementDoc.category = explicitCategoryOverride || inferRequirementCategory({
    ...analysis,
    source: { sheetName: requirementDoc.sourceSheetName || '' },
  });
  requirementDoc.actor = analysis.actor ?? null;
  requirementDoc.action = analysis.action ?? null;
  requirementDoc.object = analysis.object ?? null;
  requirementDoc.linguisticAnalysis = analysis.linguisticAnalysis || requirementDoc.linguisticAnalysis;
  requirementDoc.ambiguityFlags = analysis.ambiguityFlags || [];
  requirementDoc.qualityIndicators = {
    ...requirementDoc.qualityIndicators,
    ...(analysis.qualityIndicators || {}),
    sourceReferenceAvailable: Boolean(requirementDoc.sourceRef || requirementDoc.sourcePageNumber),
    lowConfidenceOcrSource: Boolean(requirementDoc.qualityIndicators?.lowConfidenceOcrSource),
  };
  await requirementDoc.save();

  await recalculateProjectDuplicates(requirementDoc.project);
  return RequirementCandidate.findById(requirementDoc._id);
}

async function enqueueNlpProcessing({ documentId, project, userId }) {
  const fileDoc = await ProjectFile.findById(documentId);
  if (!fileDoc) {
    const err = new Error('Source document not found.');
    err.status = 404;
    err.code = 'FILE_NOT_FOUND';
    throw err;
  }

  const extraction = await DocumentExtraction.findOne({ documentId: fileDoc._id }).lean();
  if (!extraction || extraction.processingStatus === 'Failed' || !(extraction.cleanedText || '').trim()) {
    const err = new Error(
      'Cannot run spaCy NLP analysis until document text extraction completes with readable content.'
    );
    err.status = 400;
    err.code = 'EXTRACTION_REQUIRED';
    throw err;
  }

  const existingActive = await NlpProcessingJob.findOne({
    documentId: fileDoc._id,
    status: { $in: ['Queued', 'Analyzing'] },
  });
  if (existingActive) {
    scheduleNlpDrain();
    return { job: existingActive, duplicate: true };
  }

  const priorCount = await NlpProcessingJob.countDocuments({ documentId: fileDoc._id });
  const sourceRevision = priorCount + 1;

  let job;
  try {
    job = await NlpProcessingJob.create({
      documentId: fileDoc._id,
      project: project?._id || fileDoc.project,
      projectId: project?.projectId || fileDoc.projectId,
      requestedBy: userId || fileDoc.uploadedBy,
      status: 'Queued',
      sourceRevision,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const concurrent = await NlpProcessingJob.findOne({
        documentId: fileDoc._id,
        status: { $in: ['Queued', 'Analyzing'] },
      });
      scheduleNlpDrain();
      return { job: concurrent, duplicate: true };
    }
    throw err;
  }

  scheduleNlpDrain();
  return { job, duplicate: false };
}

function scheduleNlpDrain() {
  if (nlpDrainScheduled) return;
  nlpDrainScheduled = true;
  setImmediate(() => {
    nlpDrainScheduled = false;
    drainNlpQueue();
  });
}

function drainNlpQueue() {
  while (activeNlpWorkers < NLP_CONCURRENCY) {
    activeNlpWorkers += 1;
    claimNextNlpJob()
      .then((hadWork) => {
        activeNlpWorkers -= 1;
        if (hadWork) scheduleNlpDrain();
      })
      .catch((err) => {
        activeNlpWorkers -= 1;
        console.error('[NlpWorker] Unexpected worker error:', err.message);
      });
  }
}

async function claimNextNlpJob() {
  const job = await NlpProcessingJob.findOneAndUpdate(
    { status: 'Queued' },
    { $set: { status: 'Analyzing', startedAt: new Date() } },
    { sort: { createdAt: 1 }, new: true }
  );
  if (!job) return false;

  await executeNlpJob(job);
  return true;
}

async function executeNlpJob(job) {
  const startMs = Date.now();
  try {
    const secret = getInternalSecret();
    if (!secret || secret.length < 24) {
      const cfgErr = new Error('Internal NLP service token is not configured.');
      cfgErr.code = 'AI_SERVICE_UNCONFIGURED';
      throw cfgErr;
    }

    const [fileDoc, extraction, sections] = await Promise.all([
      ProjectFile.findById(job.documentId),
      DocumentExtraction.findOne({ documentId: job.documentId }).lean(),
      DocumentExtractionSection.find({ documentId: job.documentId }).sort({ sectionIndex: 1 }).lean(),
    ]);

    if (!fileDoc || !extraction || extraction.processingStatus === 'Failed' || !(extraction.cleanedText || '').trim()) {
      throw Object.assign(new Error('No valid extracted text available for NLP analysis.'), {
        code: 'EXTRACTION_UNAVAILABLE',
      });
    }

    const { data } = await axios.post(
      `${AI_SERVICE_URL}/internal/nlp/analyze-document`,
      {
        documentId: fileDoc._id.toString(),
        projectId: fileDoc.projectId,
        extractionMethod: extraction.extractionMethod || '',
        cleanedText: extraction.cleanedText || '',
        sections: sections.map((s) => ({
          pageNumber: s.pageNumber || 1,
          sheetName: s.sheetName || '',
          sourceRef: s.sourceRef || '',
          extractionMethod: s.extractionMethod || extraction.extractionMethod || '',
          cleanedText: s.cleanedText || '',
          lowConfidence: Boolean(s.lowConfidence || extraction.needsReview),
          ocrConfidence: typeof s.ocrConfidence === 'number' ? s.ocrConfidence : null,
        })),
      },
      {
        timeout: NLP_TIMEOUT_MS,
        headers: { 'X-Internal-Service-Token': secret },
      }
    );

    const extractedCandidates = Array.isArray(data.candidates) ? data.candidates : [];

    // Reprocessing safeguard: match by sourceFingerprint so we NEVER duplicate candidates
    // and ALWAYS preserve Manager-reviewed (Accepted / Edited / Rejected) records!
    const existingDocs = await RequirementCandidate.find({ sourceDocumentId: fileDoc._id });
    const existingByFingerprint = new Map();
    for (const doc of existingDocs) {
      existingByFingerprint.set(doc.sourceFingerprint, doc);
    }

    const seenFingerprints = new Set();
    const baseOccurrences = new Map();
    const toCreate = [];
    let preservedCount = 0;

    for (const cand of extractedCandidates) {
      const src = cand.source || {};
      const normText = cand.normalizedSentence || cand.originalSentence;
      const baseKey = `${String(src.sourceRef || '')}|${String(normText || '').toLowerCase().replace(/\s+/g, ' ').trim()}`;
      const occIdx = (baseOccurrences.get(baseKey) || 0) + 1;
      baseOccurrences.set(baseKey, occIdx);

      const fp = buildSourceFingerprint(fileDoc._id, src.sourceRef || '', normText, occIdx);
      if (seenFingerprints.has(fp)) continue;
      seenFingerprints.add(fp);

      const existing = existingByFingerprint.get(fp);
      if (existing) {
        preservedCount += 1;
        existing.sourceRevision = job.sourceRevision;
        // Preserve Manager decisions on reviewed items; refresh linguistic/ambiguity metadata on Pending items
        if (existing.reviewStatus === 'Pending') {
          existing.normalizedSentence = cand.normalizedSentence || existing.normalizedSentence;
          existing.category = inferRequirementCategory(cand);
          existing.actor = cand.actor ?? null;
          existing.action = cand.action ?? null;
          existing.object = cand.object ?? null;
          existing.matchedRules = cand.matchedRules || [];
          existing.identificationReason = cand.identificationReason || '';
          existing.uncertain = Boolean(cand.uncertain);
          existing.linguisticAnalysis = cand.linguisticAnalysis || existing.linguisticAnalysis;
          existing.ambiguityFlags = cand.ambiguityFlags || [];
          existing.qualityIndicators = {
            ...(cand.qualityIndicators || {}),
            sourceReferenceAvailable: Boolean(src.sourceRef || src.pageNumber),
          };
        }
        await existing.save();
      } else {
        toCreate.push({ cand, src, fp });
      }
    }

    // Remove obsolete Pending candidates from previous revision of the same document (keep reviewed history!)
    const stalePendingIds = existingDocs
      .filter((d) => d.reviewStatus === 'Pending' && !seenFingerprints.has(d.sourceFingerprint))
      .map((d) => d._id);
    if (stalePendingIds.length > 0) {
      await RequirementCandidate.deleteMany({ _id: { $in: stalePendingIds } });
    }

    let createdCount = 0;
    if (toCreate.length > 0) {
      const codes = await allocateNextCandidateNumbers(fileDoc.project, toCreate.length);
      const docsToInsert = toCreate.map(({ cand, src, fp }, idx) => ({
        candidateId: codes[idx],
        project: fileDoc.project,
        projectId: fileDoc.projectId,
        sourceDocumentId: fileDoc._id,
        sourceDocumentName: fileDoc.originalName,
        sourcePageNumber: Number(src.pageNumber) || 1,
        sourceParagraphRef: src.paragraphRef || '',
        sourceSheetName: src.sheetName || '',
        sourceRowRef: src.rowRef || '',
        sourceRef: src.sourceRef || `Page ${Number(src.pageNumber) || 1}`,
        sourceFingerprint: fp,
        sourceRevision: job.sourceRevision,
        detectedRequirementId: cand.detectedRequirementId || null,
        originalSentence: cand.originalSentence,
        normalizedSentence: cand.normalizedSentence,
        category: inferRequirementCategory(cand),
        actor: cand.actor ?? null,
        action: cand.action ?? null,
        object: cand.object ?? null,
        matchedRules: cand.matchedRules || [],
        identificationReason: cand.identificationReason || '',
        uncertain: Boolean(cand.uncertain),
        linguisticAnalysis: cand.linguisticAnalysis || {},
        ambiguityFlags: cand.ambiguityFlags || [],
        duplicateFlags: [],
        qualityIndicators: {
          ...(cand.qualityIndicators || {}),
          sourceReferenceAvailable: Boolean(src.sourceRef || src.pageNumber),
        },
        reviewStatus: 'Pending',
        sharedWithClient: false,
      }));
      await RequirementCandidate.insertMany(docsToInsert);
      createdCount = docsToInsert.length;
    }

    // Re-run project-scoped TF-IDF cosine similarity duplicate detection across ALL project candidates
    const dupSummary = await recalculateProjectDuplicates(fileDoc.project);

    const finishedAt = new Date();
    const durationMs = Date.now() - startMs;

    await NlpProcessingJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'Completed',
          totalSentencesAnalyzed: Number(data.totalSentencesAnalyzed) || 0,
          candidatesCreated: createdCount,
          candidatesPreserved: preservedCount,
          ambiguousCount: Number(data.ambiguousCount) || 0,
          duplicatePairsCount: dupSummary.duplicatePairsCount,
          completedAt: finishedAt,
          durationMs,
          errorCode: '',
          errorMessage: '',
        },
      }
    );

    await pushProjectActivity(fileDoc.project, {
      action: 'nlp_requirements_extracted',
      message: `spaCy NLP identified ${createdCount + preservedCount} requirement candidate(s) from "${fileDoc.originalName}"`,
      category: 'requirements',
    });
  } catch (err) {
    const sanitized = sanitizeNlpError(err);
    await NlpProcessingJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'Failed',
          errorCode: sanitized.code,
          errorMessage: sanitized.message,
          completedAt: new Date(),
          durationMs: Date.now() - startMs,
        },
      }
    );
  }
}

async function recoverInterruptedNlpJobs() {
  try {
    const interrupted = await NlpProcessingJob.find({ status: 'Analyzing' });
    if (interrupted.length > 0) {
      await NlpProcessingJob.updateMany(
        { status: 'Analyzing' },
        { $set: { status: 'Queued', errorCode: 'RECOVERED_AFTER_RESTART', errorMessage: '' } }
      );
    }
    const queued = await NlpProcessingJob.countDocuments({ status: 'Queued' });
    if (queued > 0) {
      console.log(`[NlpWorker] Recovering ${queued} queued/interrupted NLP job(s)...`);
      scheduleNlpDrain();
    }
  } catch (err) {
    console.error('[NlpWorker] Failed to recover interrupted NLP jobs:', err.message);
  }
}

async function cleanupDocumentNlpData(documentId, projectObjectId = null) {
  await Promise.all([
    RequirementCandidate.deleteMany({ sourceDocumentId: documentId }),
    NlpProcessingJob.deleteMany({ documentId }),
  ]);
  if (projectObjectId) {
    await recalculateProjectDuplicates(projectObjectId).catch(() => {});
  }
}

module.exports = {
  DEFAULT_DUPLICATE_THRESHOLD,
  enqueueNlpProcessing,
  recalculateProjectDuplicates,
  reanalyzeEditedRequirement,
  recoverInterruptedNlpJobs,
  cleanupDocumentNlpData,
};
