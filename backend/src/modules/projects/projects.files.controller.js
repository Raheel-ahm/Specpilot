const multer = require('multer');
const mongoose = require('mongoose');
const Project = require('../../models/Project');
const ProjectFile = require('../../models/ProjectFile');
const DocumentExtraction = require('../../models/DocumentExtraction');
const DocumentExtractionSection = require('../../models/DocumentExtractionSection');
const DocumentProcessingJob = require('../../models/DocumentProcessingJob');
const {
  MAX_FILE_SIZE_MB,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_UPLOAD,
  buildStoredFilename,
  validateUploadedFile,
  uploadBufferToGridFS,
  openGridFSDownloadStream,
  deleteGridFSFile,
  gridFSFileExists,
} = require('../../services/gridfsService');
const {
  enqueueDocumentProcessing,
  cleanupDocumentProcessingData,
} = require('../../services/documentProcessingService');
const {
  createClientNotification,
  appendProjectActivity,
  getProjectAuthorizedClientIds,
  isUserAuthorizedForProject,
} = require('../../services/notificationService');

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_UPLOAD,
    fields: 30,
  },
});

function formatFileKind(extension, category) {
  if (category === 'image') return 'Image';
  return String(extension || '').replace('.', '').toUpperCase() || 'FILE';
}

function serializeProjectFile(doc) {
  const id = doc._id.toString();
  const projectCode = doc.projectId;
  return {
    id,
    gridFsFileId: doc.gridFsFileId.toString(),
    projectId: projectCode,
    name: doc.originalName,
    originalName: doc.originalName,
    storedName: doc.storedName,
    mimeType: doc.mimeType,
    extension: doc.extension,
    kind: formatFileKind(doc.extension, doc.category),
    category: doc.category,
    size: doc.size,
    description: doc.description || '',
    checksum: doc.checksum,
    imageDimensions:
      doc.imageDimensions && doc.imageDimensions.width
        ? { width: doc.imageDimensions.width, height: doc.imageDimensions.height }
        : null,
    processingStatus: doc.processingStatus || 'Uploaded',
    extractionMethod: doc.extractionMethod || '',
    ocrConfidence: typeof doc.ocrConfidence === 'number' ? doc.ocrConfidence : null,
    needsReview: Boolean(doc.needsReview),
    pageCount: typeof doc.pageCount === 'number' ? doc.pageCount : null,
    processingError: doc.processingError || '',
    processedAt: doc.processedAt || null,
    uploadedBy: {
      id: doc.uploadedBy ? String(doc.uploadedBy._id || doc.uploadedBy) : '',
      name: doc.uploadedByName || doc.uploadedBy?.name || '',
      role: doc.uploadedByRole,
    },
    uploadedAt: doc.createdAt,
    previewPath:
      doc.category === 'image'
        ? `/projects/${encodeURIComponent(projectCode)}/files/${encodeURIComponent(id)}/preview`
        : null,
    downloadPath: `/projects/${encodeURIComponent(projectCode)}/files/${encodeURIComponent(id)}/download`,
  };
}

async function resolveProjectByParam(projectIdParam) {
  const raw = String(projectIdParam || '').trim();
  if (!raw) return null;

  const byCode = await Project.findOne({ projectId: raw.toUpperCase() });
  if (byCode) return byCode;

  if (mongoose.Types.ObjectId.isValid(raw)) {
    return Project.findById(raw);
  }
  return null;
}

// Middleware: Enforce strict project-level authorization (Project Owner Manager OR Assigned Client)
exports.authorizeProjectMember = async (req, res, next) => {
  try {
    const project = await resolveProjectByParam(req.params.projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    if (!isUserAuthorizedForProject(project, req.user)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to access this project.',
      });
    }

    req.project = project;
    return next();
  } catch (err) {
    return next(err);
  }
};

// Middleware: Parse multipart/form-data cleanly and return structured JSON errors
exports.parseFileUpload = (req, res, next) => {
  memoryUpload.any()(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          code: 'FILE_TOO_LARGE',
          message: `One or more files exceed the maximum allowed size of ${MAX_FILE_SIZE_MB} MB.`,
        });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          code: 'TOO_MANY_FILES',
          message: `You can upload at most ${MAX_FILES_PER_UPLOAD} files per request.`,
        });
      }
      return res.status(400).json({
        success: false,
        code: 'UPLOAD_ERROR',
        message: err.message || 'Unable to process uploaded file(s).',
      });
    }
    return next(err);
  });
};

function parseDescriptionsField(body) {
  if (!body) return [];
  if (Array.isArray(body.descriptions)) {
    return body.descriptions.map((d) => String(d || '').trim().slice(0, 500));
  }
  if (typeof body.descriptions === 'string' && body.descriptions.trim()) {
    try {
      const parsed = JSON.parse(body.descriptions);
      if (Array.isArray(parsed)) {
        return parsed.map((d) => String(d || '').trim().slice(0, 500));
      }
    } catch {
      return [body.descriptions.trim().slice(0, 500)];
    }
  }
  if (typeof body.description === 'string') {
    return [body.description.trim().slice(0, 500)];
  }
  return [];
}

// POST /api/projects/:projectId/files — Upload files to GridFS & enqueue non-blocking extraction/OCR jobs
exports.uploadProjectFiles = async (req, res, next) => {
  const uploadedGridIds = [];
  const createdMetaIds = [];

  try {
    const incomingFiles = (req.files || []).filter(
      (f) => f.fieldname === 'files' || f.fieldname === 'file'
    );

    if (incomingFiles.length === 0) {
      return res.status(400).json({
        success: false,
        code: 'NO_FILES_PROVIDED',
        message: 'Please select at least one supported file to upload.',
      });
    }

    if (incomingFiles.length > MAX_FILES_PER_UPLOAD) {
      return res.status(400).json({
        success: false,
        code: 'TOO_MANY_FILES',
        message: `You can upload at most ${MAX_FILES_PER_UPLOAD} files per request.`,
      });
    }

    const descriptions = parseDescriptionsField(req.body);
    const validatedBatch = [];
    const seenBatchChecksums = new Set();

    for (let i = 0; i < incomingFiles.length; i += 1) {
      const file = incomingFiles[i];
      const check = validateUploadedFile({
        originalname: file.originalname,
        mimetype: file.mimetype,
        buffer: file.buffer,
      });

      if (!check.valid) {
        const status = check.code === 'FILE_TOO_LARGE' ? 413 : 400;
        return res.status(status).json({
          success: false,
          code: check.code,
          message: check.message,
          fileName: file.originalname,
        });
      }

      if (seenBatchChecksums.has(check.checksum)) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_FILE',
          message: `Duplicate file detected in this upload batch: "${check.originalName}".`,
          fileName: check.originalName,
        });
      }
      seenBatchChecksums.add(check.checksum);

      validatedBatch.push({
        buffer: file.buffer,
        description: descriptions[i] ?? (incomingFiles.length === 1 ? descriptions[0] || '' : ''),
        ...check,
      });
    }

    const existingDupes = await ProjectFile.find({
      project: req.project._id,
      checksum: { $in: validatedBatch.map((v) => v.checksum) },
    })
      .select('originalName checksum')
      .lean();

    if (existingDupes.length > 0) {
      const matched = existingDupes[0];
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_FILE',
        message: `An identical file ("${matched.originalName}") has already been uploaded to project ${req.project.projectId}.`,
        existingFileName: matched.originalName,
      });
    }

    const savedDocs = [];
    for (const item of validatedBatch) {
      const storedName = buildStoredFilename(req.project.projectId, item.originalName, item.extension);

      const gridFsFileId = await uploadBufferToGridFS({
        buffer: item.buffer,
        storedName,
        contentType: item.mimeType,
        metadata: {
          projectId: req.project.projectId,
          projectObjectId: req.project._id.toString(),
          uploadedBy: req.user._id.toString(),
          uploadedByRole: req.user.role,
          originalName: item.originalName,
          category: item.category,
          checksum: item.checksum,
        },
      });
      uploadedGridIds.push(gridFsFileId);

      const metaDoc = await ProjectFile.create({
        gridFsFileId,
        project: req.project._id,
        projectId: req.project.projectId,
        uploadedBy: req.user._id,
        uploadedByName: req.user.name,
        uploadedByRole: req.user.role,
        originalName: item.originalName,
        storedName,
        mimeType: item.mimeType,
        extension: item.extension,
        size: item.size,
        category: item.category,
        description: item.description,
        checksum: item.checksum,
        imageDimensions: item.imageDimensions || { width: null, height: null },
        processingStatus: 'Uploaded',
      });
      createdMetaIds.push(metaDoc._id);

      // Enqueue background text extraction / OCR job (non-blocking)
      await enqueueDocumentProcessing({ fileDoc: metaDoc, userId: req.user._id });
      metaDoc.processingStatus = 'Queued';
      savedDocs.push(metaDoc);
    }

    const summaryNames =
      savedDocs.length === 1
        ? savedDocs[0].originalName
        : `${savedDocs.length} files (${savedDocs.map((d) => d.originalName).slice(0, 2).join(', ')}${savedDocs.length > 2 ? ', ...' : ''})`;

    appendProjectActivity(req.project, {
      action: 'files_uploaded',
      message: `${req.user.name} uploaded ${summaryNames} (queued for text extraction)`,
      category: 'files',
      actor: req.user,
    });
    await req.project.save();

    const clientIds = getProjectAuthorizedClientIds(req.project);
    await Promise.all(
      clientIds.map((cid) =>
        createClientNotification({
          userId: cid,
          project: req.project._id,
          projectId: req.project.projectId,
          category: 'files',
          title: savedDocs.length === 1 ? 'File Uploaded to Project' : `${savedDocs.length} Files Uploaded`,
          message: `${summaryNames} ${savedDocs.length === 1 ? 'was' : 'were'} securely stored in project ${req.project.projectId} and queued for extraction.`,
        }).catch(() => {})
      )
    );

    return res.status(201).json({
      success: true,
      message:
        savedDocs.length === 1
          ? `"${savedDocs[0].originalName}" uploaded and queued for text extraction.`
          : `${savedDocs.length} files uploaded and queued for text extraction.`,
      files: savedDocs.map(serializeProjectFile),
    });
  } catch (err) {
    await Promise.all([
      ...uploadedGridIds.map((gid) => deleteGridFSFile(gid).catch(() => {})),
      ...(createdMetaIds.length > 0
        ? [
            ProjectFile.deleteMany({ _id: { $in: createdMetaIds } }).catch(() => {}),
            ...createdMetaIds.map((id) => cleanupDocumentProcessingData(id).catch(() => {})),
          ]
        : []),
    ]);

    if (err && err.code === 11000) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_FILE',
        message: 'An identical file has already been uploaded to this project.',
      });
    }
    return next(err);
  }
};

// GET /api/projects/:projectId/files — List files for an authorized project
exports.listProjectFiles = async (req, res, next) => {
  try {
    const query = { project: req.project._id };
    const category = String(req.query.category || '').toLowerCase().trim();
    if (category === 'document' || category === 'image') {
      query.category = category;
    }

    const files = await ProjectFile.find(query).sort({ createdAt: -1 });
    const documentsCount = files.filter((f) => f.category === 'document').length;
    const imagesCount = files.filter((f) => f.category === 'image').length;

    return res.status(200).json({
      success: true,
      projectId: req.project.projectId,
      counts: {
        total: files.length,
        documents: documentsCount,
        images: imagesCount,
      },
      limits: {
        maxFileSizeMB: MAX_FILE_SIZE_MB,
        maxFilesPerUpload: MAX_FILES_PER_UPLOAD,
      },
      files: files.map(serializeProjectFile),
    });
  } catch (err) {
    return next(err);
  }
};

async function findAuthorizedProjectFile(project, fileId) {
  if (!mongoose.Types.ObjectId.isValid(String(fileId || ''))) {
    return null;
  }
  return ProjectFile.findOne({ _id: fileId, project: project._id });
}

// GET /api/projects/:projectId/files/:fileId/status — Check processing status (Manager owner OR assigned Client)
exports.getFileProcessingStatus = async (req, res, next) => {
  try {
    const fileDoc = await findAuthorizedProjectFile(req.project, req.params.fileId);
    if (!fileDoc) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'File not found in this project.',
      });
    }

    const [latestJob, extraction] = await Promise.all([
      DocumentProcessingJob.findOne({ documentId: fileDoc._id }).sort({ createdAt: -1 }).lean(),
      DocumentExtraction.findOne({ documentId: fileDoc._id })
        .select('extractionMethod ocrConfidence needsReview warnings pageCount processingDurationMs processedAt')
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      fileId: fileDoc._id.toString(),
      projectId: req.project.projectId,
      processingStatus: fileDoc.processingStatus,
      extractionMethod: extraction?.extractionMethod || fileDoc.extractionMethod || '',
      ocrConfidence:
        typeof extraction?.ocrConfidence === 'number'
          ? extraction.ocrConfidence
          : typeof fileDoc.ocrConfidence === 'number'
          ? fileDoc.ocrConfidence
          : null,
      needsReview: Boolean(extraction?.needsReview || fileDoc.needsReview),
      pageCount: extraction?.pageCount || fileDoc.pageCount || null,
      warnings: extraction?.warnings || [],
      processingError: fileDoc.processingError || latestJob?.errorMessage || '',
      processedAt: extraction?.processedAt || fileDoc.processedAt || null,
      job: latestJob
        ? {
            id: latestJob._id.toString(),
            status: latestJob.status,
            attempts: latestJob.attempts,
            maxAttempts: latestJob.maxAttempts,
            startedAt: latestJob.startedAt,
            completedAt: latestJob.completedAt,
            durationMs: latestJob.durationMs,
            errorCode: latestJob.errorCode || '',
            errorMessage: latestJob.errorMessage || '',
          }
        : null,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/projects/:projectId/files/:fileId/extraction — View extracted text & sections (Manager owner ONLY)
exports.getFileExtraction = async (req, res, next) => {
  try {
    if (req.user.role !== 'engineer') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only the assigned Project Manager can view extracted document text.',
      });
    }

    const fileDoc = await findAuthorizedProjectFile(req.project, req.params.fileId);
    if (!fileDoc) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'File not found in this project.',
      });
    }

    const [extraction, sections, latestJob] = await Promise.all([
      DocumentExtraction.findOne({ documentId: fileDoc._id }).lean(),
      DocumentExtractionSection.find({ documentId: fileDoc._id }).sort({ sectionIndex: 1 }).lean(),
      DocumentProcessingJob.findOne({ documentId: fileDoc._id }).sort({ createdAt: -1 }).lean(),
    ]);

    return res.status(200).json({
      success: true,
      file: serializeProjectFile(fileDoc),
      job: latestJob
        ? {
            id: latestJob._id.toString(),
            status: latestJob.status,
            attempts: latestJob.attempts,
            durationMs: latestJob.durationMs,
            errorCode: latestJob.errorCode || '',
            errorMessage: latestJob.errorMessage || '',
            completedAt: latestJob.completedAt,
          }
        : null,
      extraction: extraction
        ? {
            id: extraction._id.toString(),
            documentId: extraction.documentId.toString(),
            projectId: extraction.projectId,
            originalFilename: extraction.originalFilename,
            fileType: extraction.fileType,
            extractionMethod: extraction.extractionMethod,
            rawText: extraction.rawText,
            cleanedText: extraction.cleanedText,
            isTruncatedSummary: Boolean(extraction.isTruncatedSummary),
            sourceReferences: extraction.sourceReferences || [],
            ocrConfidence: extraction.ocrConfidence,
            needsReview: Boolean(extraction.needsReview),
            warnings: extraction.warnings || [],
            pageCount: extraction.pageCount || sections.length,
            processingStatus: extraction.processingStatus,
            processingDurationMs: extraction.processingDurationMs,
            processedAt: extraction.processedAt,
            sections: sections.map((s) => ({
              id: s._id.toString(),
              sectionIndex: s.sectionIndex,
              pageNumber: s.pageNumber,
              sheetName: s.sheetName || '',
              sourceRef: s.sourceRef,
              extractionMethod: s.extractionMethod,
              rawText: s.rawText,
              cleanedText: s.cleanedText,
              ocrConfidence: s.ocrConfidence,
              lowConfidence: Boolean(s.lowConfidence),
              warnings: s.warnings || [],
            })),
          }
        : null,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/projects/:projectId/files/:fileId/retry — Retry extraction/OCR job safely
exports.retryFileProcessing = async (req, res, next) => {
  try {
    const fileDoc = await findAuthorizedProjectFile(req.project, req.params.fileId);
    if (!fileDoc) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'File not found in this project.',
      });
    }

    const isManager = req.user.role === 'engineer';
    const isUploader = String(fileDoc.uploadedBy) === String(req.user._id);
    if (!isManager && !isUploader) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'You are not authorized to retry processing for this file.',
      });
    }

    const { job, duplicate } = await enqueueDocumentProcessing({
      fileDoc,
      userId: req.user._id,
      forceRetry: true,
    });

    return res.status(202).json({
      success: true,
      alreadyQueued: Boolean(duplicate),
      message: duplicate
        ? `"${fileDoc.originalName}" is already queued or currently processing.`
        : `Re-queued "${fileDoc.originalName}" for text extraction.`,
      processingStatus: job?.status || 'Queued',
      jobId: job ? job._id.toString() : null,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/projects/:projectId/files/:fileId/preview — Protected image preview stream
exports.previewProjectFile = async (req, res, next) => {
  try {
    const fileDoc = await findAuthorizedProjectFile(req.project, req.params.fileId);
    if (!fileDoc) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'File not found in this project.',
      });
    }

    if (fileDoc.category !== 'image') {
      return res.status(400).json({
        success: false,
        code: 'PREVIEW_UNSUPPORTED',
        message: 'Inline preview is only supported for uploaded images.',
      });
    }

    const exists = await gridFSFileExists(fileDoc.gridFsFileId);
    if (!exists) {
      return res.status(404).json({
        success: false,
        code: 'GRIDFS_FILE_MISSING',
        message: 'Stored image binary could not be found.',
      });
    }

    const safeHeaderName = fileDoc.originalName.replace(/["\\\r\n]/g, '_');
    res.setHeader('Content-Type', fileDoc.mimeType);
    res.setHeader('Content-Length', String(fileDoc.size));
    res.setHeader('Content-Disposition', `inline; filename="${safeHeaderName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    const stream = openGridFSDownloadStream(fileDoc.gridFsFileId);
    stream.on('error', (streamErr) => {
      if (!res.headersSent) {
        return next(streamErr);
      }
      res.destroy(streamErr);
    });
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
};

// GET /api/projects/:projectId/files/:fileId/download — Protected file download stream
exports.downloadProjectFile = async (req, res, next) => {
  try {
    const fileDoc = await findAuthorizedProjectFile(req.project, req.params.fileId);
    if (!fileDoc) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'File not found in this project.',
      });
    }

    const exists = await gridFSFileExists(fileDoc.gridFsFileId);
    if (!exists) {
      return res.status(404).json({
        success: false,
        code: 'GRIDFS_FILE_MISSING',
        message: 'Stored file binary could not be found.',
      });
    }

    const safeHeaderName = fileDoc.originalName.replace(/["\\\r\n]/g, '_');
    const encodedName = encodeURIComponent(fileDoc.originalName);
    res.setHeader('Content-Type', fileDoc.mimeType);
    res.setHeader('Content-Length', String(fileDoc.size));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeHeaderName}"; filename*=UTF-8''${encodedName}`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    const stream = openGridFSDownloadStream(fileDoc.gridFsFileId);
    stream.on('error', (streamErr) => {
      if (!res.headersSent) {
        return next(streamErr);
      }
      res.destroy(streamErr);
    });
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/projects/:projectId/files/:fileId — Delete GridFS binary, metadata, extractions & jobs consistently
exports.deleteProjectFile = async (req, res, next) => {
  try {
    const fileDoc = await findAuthorizedProjectFile(req.project, req.params.fileId);
    if (!fileDoc) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message: 'File not found in this project.',
      });
    }

    const isManager = req.user.role === 'engineer';
    const isUploader = String(fileDoc.uploadedBy) === String(req.user._id);
    if (!isManager && !isUploader) {
      return res.status(403).json({
        success: false,
        code: 'FILE_DELETE_FORBIDDEN',
        message: 'You can only delete files that you uploaded to this project.',
      });
    }

    await deleteGridFSFile(fileDoc.gridFsFileId);
    await cleanupDocumentProcessingData(fileDoc._id);
    await ProjectFile.deleteOne({ _id: fileDoc._id });

    appendProjectActivity(req.project, {
      action: 'file_deleted',
      message: `${req.user.name} deleted ${fileDoc.originalName}`,
      category: 'files',
      actor: req.user,
    });
    await req.project.save();

    const clientIds = getProjectAuthorizedClientIds(req.project);
    await Promise.all(
      clientIds.map((cid) =>
        createClientNotification({
          userId: cid,
          project: req.project._id,
          projectId: req.project.projectId,
          category: 'files',
          title: 'File Deleted',
          message: `"${fileDoc.originalName}" and its extracted records were removed from project ${req.project.projectId}.`,
        }).catch(() => {})
      )
    );

    return res.status(200).json({
      success: true,
      message: `"${fileDoc.originalName}" was permanently deleted.`,
      deletedFileId: fileDoc._id.toString(),
    });
  } catch (err) {
    return next(err);
  }
};

exports.serializeProjectFile = serializeProjectFile;
