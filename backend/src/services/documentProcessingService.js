const axios = require('axios');
const Project = require('../models/Project');
const ProjectFile = require('../models/ProjectFile');
const DocumentExtraction = require('../models/DocumentExtraction');
const DocumentExtractionSection = require('../models/DocumentExtractionSection');
const DocumentProcessingJob = require('../models/DocumentProcessingJob');
const { readGridFSBuffer } = require('./gridfsService');
const { getLocalExtractionHealth, processDocumentLocally } = require('./localDocumentExtractor');
const {
  createClientNotification,
  pushProjectActivity,
  getProjectAuthorizedClientIds,
} = require('./notificationService');
const { enqueueNlpProcessing, cleanupDocumentNlpData } = require('./nlpProcessingService');

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, '');
const EXTRACTION_CONCURRENCY = Math.max(1, Math.min(Number(process.env.EXTRACTION_CONCURRENCY) || 2, 6));
const MAX_PARENT_TEXT_CHARS = 500000; // Keep parent summary well below 16MB MongoDB BSON limit

let activeWorkers = 0;
let drainScheduled = false;

function sanitizeProcessingError(err) {
  if (err?.response?.data?.detail) {
    const detail = err.response.data.detail;
    if (typeof detail === 'object' && detail.message) {
      return {
        code: detail.code || 'EXTRACTION_FAILED',
        message: String(detail.message).slice(0, 450),
      };
    }
    if (typeof detail === 'string') {
      return {
        code: 'EXTRACTION_FAILED',
        message: detail.slice(0, 450),
      };
    }
  }
  if (err?.code === 'ECONNABORTED') {
    return {
      code: 'PROCESSING_TIMEOUT',
      message: 'Document processing timed out. You can retry processing this file.',
    };
  }
  if (err?.code === 'ECONNREFUSED' || err?.code === 'ENOTFOUND' || err?.code === 'ECONNRESET') {
    return {
      code: 'AI_SERVICE_UNAVAILABLE',
      message: 'Document processing service is temporarily unavailable. Please retry shortly.',
    };
  }
  return {
    code: err?.code || 'PROCESSING_FAILED',
    message:
      err?.message && !/MONGO_URI|SECRET|PASS|mongodb\+srv/i.test(err.message)
        ? String(err.message).slice(0, 450)
        : 'Unable to extract text from this document. Please verify the file and retry.',
  };
}

async function checkAiServiceHealth() {
  try {
    const { data } = await axios.get(`${AI_SERVICE_URL}/health`, { timeout: 5000 });
    return {
      reachable: true,
      url: AI_SERVICE_URL,
      ...data,
    };
  } catch {
    return {
      reachable: false,
      url: AI_SERVICE_URL,
      status: 'unavailable',
      tesseract: { available: false },
    };
  }
}

async function enqueueDocumentProcessing({ fileDoc, userId, forceRetry = false }) {
  const existingActive = await DocumentProcessingJob.findOne({
    documentId: fileDoc._id,
    status: { $in: ['Queued', 'Extracting', 'OCR Processing'] },
  });

  if (existingActive) {
    scheduleDrain();
    return { job: existingActive, duplicate: true };
  }

  if (!forceRetry && ['Completed', 'Needs Review'].includes(fileDoc.processingStatus)) {
    const latest = await DocumentProcessingJob.findOne({ documentId: fileDoc._id }).sort({ createdAt: -1 });
    return { job: latest, alreadyProcessed: true };
  }

  let job;
  try {
    job = await DocumentProcessingJob.create({
      documentId: fileDoc._id,
      project: fileDoc.project,
      projectId: fileDoc.projectId,
      requestedBy: userId || fileDoc.uploadedBy,
      status: 'Queued',
      attempts: 0,
      maxAttempts: 3,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const concurrent = await DocumentProcessingJob.findOne({
        documentId: fileDoc._id,
        status: { $in: ['Queued', 'Extracting', 'OCR Processing'] },
      });
      scheduleDrain();
      return { job: concurrent, duplicate: true };
    }
    throw err;
  }

  await ProjectFile.updateOne(
    { _id: fileDoc._id },
    {
      $set: {
        processingStatus: 'Queued',
        processingError: '',
      },
    }
  );

  scheduleDrain();
  return { job, duplicate: false };
}

function scheduleDrain() {
  if (drainScheduled) return;
  drainScheduled = true;
  setImmediate(() => {
    drainScheduled = false;
    drainQueue();
  });
}

function drainQueue() {
  while (activeWorkers < EXTRACTION_CONCURRENCY) {
    activeWorkers += 1;
    claimAndProcessNext()
      .then((hadWork) => {
        activeWorkers -= 1;
        if (hadWork) {
          scheduleDrain();
        }
      })
      .catch((err) => {
        activeWorkers -= 1;
        console.error('[DocProcessingWorker] Unexpected worker error:', err.message);
      });
  }
}

async function claimAndProcessNext() {
  const job = await DocumentProcessingJob.findOneAndUpdate(
    { status: 'Queued' },
    {
      $set: { status: 'Extracting', startedAt: new Date() },
      $inc: { attempts: 1 },
    },
    { sort: { createdAt: 1 }, new: true }
  );

  if (!job) return false;

  await executeJob(job);
  return true;
}

async function executeJob(job) {
  const startMs = Date.now();
  const fileDoc = await ProjectFile.findById(job.documentId);

  if (!fileDoc) {
    await DocumentProcessingJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'Failed',
          errorCode: 'FILE_DELETED',
          errorMessage: 'Source document was deleted before processing completed.',
          completedAt: new Date(),
          durationMs: Date.now() - startMs,
        },
      }
    );
    return;
  }

  const activeStage = fileDoc.category === 'image' ? 'OCR Processing' : 'Extracting';
  await Promise.all([
    DocumentProcessingJob.updateOne({ _id: job._id }, { $set: { status: activeStage } }),
    ProjectFile.updateOne({ _id: fileDoc._id }, { $set: { processingStatus: activeStage } }),
  ]);

  try {
    const fileBuffer = await readGridFSBuffer(fileDoc.gridFsFileId);
    const result = await processDocumentLocally({
      filename: fileDoc.originalName,
      buffer: fileBuffer,
    });
    const finalStatus = result.needsReview ? 'Needs Review' : 'Completed';
    const rawText = String(result.rawText || '');
    const cleanedText = String(result.cleanedText || '');
    const isTruncatedSummary =
      rawText.length > MAX_PARENT_TEXT_CHARS || cleanedText.length > MAX_PARENT_TEXT_CHARS;
    const sections = Array.isArray(result.sections) ? result.sections : [];
    const sourceReferences = sections.map((s) => s.sourceRef).filter(Boolean);
    const processedAt = new Date();
    const durationMs = result.processingDurationMs || Date.now() - startMs;

    const extractionDoc = await DocumentExtraction.findOneAndUpdate(
      { documentId: fileDoc._id },
      {
        $set: {
          documentId: fileDoc._id,
          project: fileDoc.project,
          projectId: fileDoc.projectId,
          uploadedBy: fileDoc.uploadedBy,
          originalFilename: fileDoc.originalName,
          fileType: result.fileType || fileDoc.extension.replace('.', '').toUpperCase(),
          extractionMethod: result.extractionMethod || 'unknown',
          rawText: rawText.slice(0, MAX_PARENT_TEXT_CHARS),
          cleanedText: cleanedText.slice(0, MAX_PARENT_TEXT_CHARS),
          isTruncatedSummary,
          sourceReferences,
          ocrConfidence: typeof result.ocrConfidence === 'number' ? result.ocrConfidence : null,
          needsReview: Boolean(result.needsReview),
          warnings: Array.isArray(result.warnings) ? result.warnings.slice(0, 50) : [],
          pageCount: Number(result.pageCount) || sections.length || 1,
          processingStatus: finalStatus,
          processingDurationMs: durationMs,
          processingErrors: [],
          processedAt,
        },
      },
      { upsert: true, new: true }
    );

    // Replace bounded section records atomically per document
    await DocumentExtractionSection.deleteMany({ documentId: fileDoc._id });
    if (sections.length > 0) {
      const sectionDocs = sections.map((sec, idx) => ({
        extractionId: extractionDoc._id,
        documentId: fileDoc._id,
        project: fileDoc.project,
        projectId: fileDoc.projectId,
        sectionIndex: idx,
        pageNumber: Number(sec.pageNumber) || idx + 1,
        sheetName: sec.sheetName || '',
        sourceRef: sec.sourceRef || `Section ${idx + 1}`,
        extractionMethod: sec.extractionMethod || result.extractionMethod || '',
        rawText: String(sec.rawText || '').slice(0, 250000),
        cleanedText: String(sec.cleanedText || '').slice(0, 250000),
        ocrConfidence: typeof sec.ocrConfidence === 'number' ? sec.ocrConfidence : null,
        lowConfidence: Boolean(sec.lowConfidence),
        warnings: Array.isArray(sec.warnings) ? sec.warnings : [],
      }));
      await DocumentExtractionSection.insertMany(sectionDocs);
    }

    await Promise.all([
      ProjectFile.updateOne(
        { _id: fileDoc._id },
        {
          $set: {
            processingStatus: finalStatus,
            extractionMethod: result.extractionMethod || '',
            ocrConfidence: typeof result.ocrConfidence === 'number' ? result.ocrConfidence : null,
            needsReview: Boolean(result.needsReview),
            pageCount: Number(result.pageCount) || sections.length || 1,
            processingError: '',
            processedAt,
          },
        }
      ),
      DocumentProcessingJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: finalStatus,
            completedAt: processedAt,
            durationMs,
            errorCode: '',
            errorMessage: '',
          },
        }
      ),
    ]);

    const project = await Project.findById(fileDoc.project);
    if (project) {
      await pushProjectActivity(project._id, {
        action: finalStatus === 'Needs Review' ? 'document_needs_review' : 'document_processed',
        message:
          finalStatus === 'Needs Review'
            ? `Extracted "${fileDoc.originalName}" (flagged for Manager review)`
            : `Extracted text from "${fileDoc.originalName}" (${result.extractionMethod})`,
        category: 'files',
      });

      const clientIds = getProjectAuthorizedClientIds(project);
      await Promise.all(
        clientIds.map((cid) =>
          createClientNotification({
            userId: cid,
            project: project._id,
            projectId: project.projectId,
            category: 'files',
            title:
              finalStatus === 'Needs Review'
                ? 'Document Processed (Needs Review)'
                : 'Document Processing Completed',
            message:
              finalStatus === 'Needs Review'
                ? typeof result.ocrConfidence === 'number' || result.extractionMethod?.includes('ocr')
                  ? `"${fileDoc.originalName}" was processed with low OCR confidence and flagged for Manager review.`
                  : `"${fileDoc.originalName}" was extracted with review notices and flagged for Manager review.`
                : `Text extraction for "${fileDoc.originalName}" completed successfully.`,
          }).catch(() => {})
        )
      );
    }

    // Automatically chain Phase 6 spaCy NLP analysis on non-empty extracted text
    if (cleanedText.trim().length > 0) {
      await enqueueNlpProcessing({
        documentId: fileDoc._id,
        project,
        userId: job.requestedBy,
      }).catch((nlpErr) => {
        console.error('[DocProcessingWorker] Failed to enqueue NLP job:', nlpErr.message);
      });
    }
  } catch (err) {
    const sanitized = sanitizeProcessingError(err);
    const finishedAt = new Date();
    const durationMs = Date.now() - startMs;

    await Promise.all([
      ProjectFile.updateOne(
        { _id: fileDoc._id },
        {
          $set: {
            processingStatus: 'Failed',
            processingError: sanitized.message,
            processedAt: finishedAt,
          },
        }
      ),
      DocumentProcessingJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'Failed',
            errorCode: sanitized.code,
            errorMessage: sanitized.message,
            completedAt: finishedAt,
            durationMs,
          },
        }
      ),
    ]);

    const project = await Project.findById(fileDoc.project);
    if (project) {
      await pushProjectActivity(project._id, {
        action: 'document_processing_failed',
        message: `Text extraction failed for "${fileDoc.originalName}": ${sanitized.message}`,
        category: 'files',
      });

      const clientIds = getProjectAuthorizedClientIds(project);
      await Promise.all(
        clientIds.map((cid) =>
          createClientNotification({
            userId: cid,
            project: project._id,
            projectId: project.projectId,
            category: 'files',
            title: 'Document Processing Failed',
            message: `Could not extract text from "${fileDoc.originalName}". ${sanitized.message}`,
          }).catch(() => {})
        )
      );
    }
  }
}

async function recoverInterruptedJobs() {
  try {
    const interrupted = await DocumentProcessingJob.find({
      status: { $in: ['Extracting', 'OCR Processing'] },
    });

    for (const job of interrupted) {
      if (job.attempts < job.maxAttempts) {
        await Promise.all([
          DocumentProcessingJob.updateOne(
            { _id: job._id },
            { $set: { status: 'Queued', errorCode: 'RECOVERED_AFTER_RESTART', errorMessage: '' } }
          ),
          ProjectFile.updateOne(
            { _id: job.documentId },
            { $set: { processingStatus: 'Queued', processingError: '' } }
          ),
        ]);
      } else {
        const msg = 'Processing was interrupted repeatedly and exceeded retry attempts. Click Retry to run again.';
        await Promise.all([
          DocumentProcessingJob.updateOne(
            { _id: job._id },
            {
              $set: {
                status: 'Failed',
                errorCode: 'MAX_RETRIES_EXCEEDED',
                errorMessage: msg,
                completedAt: new Date(),
              },
            }
          ),
          ProjectFile.updateOne(
            { _id: job.documentId },
            { $set: { processingStatus: 'Failed', processingError: msg } }
          ),
        ]);
      }
    }

    const queuedCount = await DocumentProcessingJob.countDocuments({ status: 'Queued' });
    if (queuedCount > 0) {
      console.log(`[DocProcessingWorker] Recovering ${queuedCount} queued/interrupted processing job(s)...`);
      scheduleDrain();
    }
  } catch (err) {
    console.error('[DocProcessingWorker] Failed to recover interrupted jobs:', err.message);
  }
}

async function cleanupDocumentProcessingData(documentId, projectObjectId = null) {
  await Promise.all([
    DocumentExtractionSection.deleteMany({ documentId }),
    DocumentExtraction.deleteMany({ documentId }),
    DocumentProcessingJob.deleteMany({ documentId }),
    cleanupDocumentNlpData(documentId, projectObjectId),
  ]);
}

module.exports = {
  AI_SERVICE_URL,
  checkAiServiceHealth,
  getLocalExtractionHealth,
  enqueueDocumentProcessing,
  recoverInterruptedJobs,
  cleanupDocumentProcessingData,
};
