const crypto = require('crypto');
const path = require('path');
const { Readable } = require('stream');
const mongoose = require('mongoose');

const GRIDFS_BUCKET_NAME = 'project_files';

function getPositiveInt(envVal, fallback) {
  const parsed = Number(envVal);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

const MAX_FILE_SIZE_MB = getPositiveInt(process.env.MAX_FILE_SIZE_MB, 10);
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = getPositiveInt(process.env.MAX_FILES_PER_UPLOAD, 10);
const MAX_IMAGE_DIMENSION = getPositiveInt(process.env.MAX_IMAGE_DIMENSION, 8192);
const MAX_IMAGE_PIXELS = getPositiveInt(process.env.MAX_IMAGE_PIXELS, 40000000);

const FILE_TYPE_RULES = {
  '.pdf': {
    canonicalMime: 'application/pdf',
    allowedMimes: ['application/pdf', 'application/x-pdf'],
    category: 'document',
    kind: 'PDF',
  },
  '.docx': {
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
      'application/x-zip-compressed',
      'application/octet-stream',
    ],
    category: 'document',
    kind: 'DOCX',
  },
  '.xlsx': {
    canonicalMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
      'application/x-zip-compressed',
      'application/octet-stream',
    ],
    category: 'document',
    kind: 'XLSX',
  },
  '.xls': {
    canonicalMime: 'application/vnd.ms-excel',
    allowedMimes: [
      'application/vnd.ms-excel',
      'application/msexcel',
      'application/x-msexcel',
      'application/octet-stream',
    ],
    category: 'document',
    kind: 'XLS',
  },
  '.txt': {
    canonicalMime: 'text/plain',
    allowedMimes: ['text/plain', 'application/octet-stream'],
    category: 'document',
    kind: 'TXT',
  },
  '.csv': {
    canonicalMime: 'text/csv',
    allowedMimes: [
      'text/csv',
      'application/csv',
      'text/plain',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ],
    category: 'document',
    kind: 'CSV',
  },
  '.png': {
    canonicalMime: 'image/png',
    allowedMimes: ['image/png'],
    category: 'image',
    kind: 'Image',
  },
  '.jpg': {
    canonicalMime: 'image/jpeg',
    allowedMimes: ['image/jpeg', 'image/pjpeg'],
    category: 'image',
    kind: 'Image',
  },
  '.jpeg': {
    canonicalMime: 'image/jpeg',
    allowedMimes: ['image/jpeg', 'image/pjpeg'],
    category: 'image',
    kind: 'Image',
  },
  '.tif': {
    canonicalMime: 'image/tiff',
    allowedMimes: ['image/tiff', 'image/x-tiff', 'application/octet-stream'],
    category: 'image',
    kind: 'Image',
  },
  '.tiff': {
    canonicalMime: 'image/tiff',
    allowedMimes: ['image/tiff', 'image/x-tiff', 'application/octet-stream'],
    category: 'image',
    kind: 'Image',
  },
  '.bmp': {
    canonicalMime: 'image/bmp',
    allowedMimes: ['image/bmp', 'image/x-ms-bmp', 'image/x-bmp', 'application/octet-stream'],
    category: 'image',
    kind: 'Image',
  },
};

function sanitizeOriginalFilename(rawName = 'file') {
  const base = path.basename(String(rawName || 'file')).replace(/[\x00-\x1f\x7f]/g, '');
  const cleaned = base
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 200) || 'uploaded_file';
}

function buildStoredFilename(projectId, originalName, extension) {
  const safeBase =
    path
      .basename(originalName, path.extname(originalName))
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'file';
  const rand = crypto.randomBytes(6).toString('hex');
  return `${String(projectId).toUpperCase()}_${Date.now()}_${rand}_${safeBase}${extension}`;
}

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function hasExecutableSignature(buffer) {
  if (!buffer || buffer.length < 2) return false;
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    return true;
  }
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0xcf && buffer[1] === 0xfa && buffer[2] === 0xed && buffer[3] === 0xfe) ||
      (buffer[0] === 0xfe && buffer[1] === 0xed && buffer[2] === 0xfa && buffer[3] === 0xcf))
  ) {
    return true;
  }
  if (buffer[0] === 0x23 && buffer[1] === 0x21) return true;
  return false;
}

function parsePngDimensions(buffer) {
  if (buffer.length < 24) return null;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buffer.subarray(0, 8).equals(sig)) return null;
  if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') return null;

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

function parseJpegDimensions(buffer) {
  if (buffer.length < 4) return null;
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) return null;

  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset += 1;

    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }

    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      break;
    }

    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;

    if (isSof && segmentLength >= 7) {
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (width > 0 && height > 0) {
        return { width, height };
      }
      return null;
    }

    offset += segmentLength;
  }

  return null;
}

function parseBmpDimensions(buffer) {
  if (buffer.length < 26) return null;
  if (buffer[0] !== 0x42 || buffer[1] !== 0x4d) return null; // "BM"
  const width = Math.abs(buffer.readInt32LE(18));
  const height = Math.abs(buffer.readInt32LE(22));
  if (!width || !height) return null;
  return { width, height };
}

function isValidTiff(buffer) {
  if (buffer.length < 8) return false;
  const littleEndian = buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00;
  const bigEndian = buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a;
  return littleEndian || bigEndian;
}

function isValidPlainText(buffer) {
  // Allow UTF-16 BOM text files safely
  const hasUtf16Bom =
    buffer.length >= 2 &&
    ((buffer[0] === 0xff && buffer[1] === 0xfe) || (buffer[0] === 0xfe && buffer[1] === 0xff));
  if (hasUtf16Bom) return true;

  const sampleLen = Math.min(buffer.length, 65536);
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    const byte = buffer[i];
    if (byte === 0x00) return false;
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20 && byte !== 0x1b)) {
      controlCount += 1;
    }
  }
  return controlCount / Math.max(sampleLen, 1) < 0.02;
}

function isValidPdf(buffer) {
  if (buffer.length < 5) return false;
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1');
  return headerSlice.includes('%PDF-');
}

function isValidZipArchive(buffer) {
  return buffer.length >= 30 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
}

function isValidDocx(buffer) {
  if (!isValidZipArchive(buffer)) return false;
  const asLatin1 = buffer.toString('latin1');
  return asLatin1.includes('[Content_Types].xml') && asLatin1.includes('word/');
}

function isValidXlsx(buffer) {
  if (!isValidZipArchive(buffer)) return false;
  const asLatin1 = buffer.toString('latin1');
  return asLatin1.includes('[Content_Types].xml') && asLatin1.includes('xl/');
}

function isValidXls(buffer) {
  // OLE2 Compound Document magic bytes: D0 CF 11 E0 A1 B1 1A E1
  if (buffer.length < 8) return false;
  const oleSig = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  return buffer.subarray(0, 8).equals(oleSig);
}

function validateUploadedFile({ originalname, mimetype, buffer }) {
  const safeOriginalName = sanitizeOriginalFilename(originalname);
  const ext = path.extname(safeOriginalName).toLowerCase();

  if (ext === '.doc') {
    return {
      valid: false,
      code: 'UNSUPPORTED_LEGACY_DOC',
      message:
        'Legacy .doc files are not supported directly. Please convert the document to .docx (Word) and upload again.',
    };
  }

  const rule = FILE_TYPE_RULES[ext];

  if (!rule) {
    return {
      valid: false,
      code: 'UNSUPPORTED_FILE_TYPE',
      message: `Unsupported file format (${ext || 'unknown'}). Allowed formats: PDF, DOCX, XLSX, XLS, TXT, CSV, PNG, JPG, JPEG, TIF, TIFF, BMP.`,
    };
  }

  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      code: 'EMPTY_FILE',
      message: `${safeOriginalName} is empty and cannot be uploaded.`,
    };
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      code: 'FILE_TOO_LARGE',
      message: `${safeOriginalName} exceeds the maximum file size limit of ${MAX_FILE_SIZE_MB} MB.`,
    };
  }

  const normalizedMime = String(mimetype || '').toLowerCase().trim();
  if (normalizedMime && !rule.allowedMimes.includes(normalizedMime)) {
    return {
      valid: false,
      code: 'INVALID_MIME_TYPE',
      message: `MIME type "${normalizedMime}" is not permitted for ${ext.toUpperCase()} files.`,
    };
  }

  if (hasExecutableSignature(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" failed security signature verification.`,
    };
  }

  let imageDimensions = null;

  if (ext === '.pdf' && !isValidPdf(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" is not a valid PDF document.`,
    };
  }

  if (ext === '.docx' && !isValidDocx(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" is not a valid Word (.docx) document.`,
    };
  }

  if (ext === '.xlsx' && !isValidXlsx(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" is not a valid Excel (.xlsx) workbook.`,
    };
  }

  if (ext === '.xls' && !isValidXls(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" is not a valid legacy Excel (.xls) workbook.`,
    };
  }

  if ((ext === '.txt' || ext === '.csv') && !isValidPlainText(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" does not contain valid readable text.`,
    };
  }

  if (ext === '.png') {
    imageDimensions = parsePngDimensions(buffer);
    if (!imageDimensions) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: `File "${safeOriginalName}" is not a valid PNG image.`,
      };
    }
  }

  if (ext === '.jpg' || ext === '.jpeg') {
    imageDimensions = parseJpegDimensions(buffer);
    if (!imageDimensions) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: `File "${safeOriginalName}" is not a valid JPEG image.`,
      };
    }
  }

  if ((ext === '.tif' || ext === '.tiff') && !isValidTiff(buffer)) {
    return {
      valid: false,
      code: 'INVALID_FILE_SIGNATURE',
      message: `File "${safeOriginalName}" is not a valid TIFF image.`,
    };
  }

  if (ext === '.bmp') {
    imageDimensions = parseBmpDimensions(buffer);
    if (!imageDimensions) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: `File "${safeOriginalName}" is not a valid BMP image.`,
      };
    }
  }

  if (imageDimensions) {
    const { width, height } = imageDimensions;
    if (
      width > MAX_IMAGE_DIMENSION ||
      height > MAX_IMAGE_DIMENSION ||
      width * height > MAX_IMAGE_PIXELS
    ) {
      return {
        valid: false,
        code: 'IMAGE_DIMENSIONS_EXCEEDED',
        message: `Image "${safeOriginalName}" (${width}x${height}) exceeds maximum supported dimensions (${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION}).`,
      };
    }
  }

  return {
    valid: true,
    originalName: safeOriginalName,
    extension: ext,
    mimeType: rule.canonicalMime,
    category: rule.category,
    kind: rule.kind,
    size: buffer.length,
    checksum: computeSha256(buffer),
    imageDimensions,
  };
}

function getGridFSBucket() {
  if (!mongoose.connection || mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    const err = new Error('Database service is temporarily unavailable.');
    err.status = 503;
    err.code = 'DATABASE_UNAVAILABLE';
    throw err;
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: GRIDFS_BUCKET_NAME,
  });
}

function uploadBufferToGridFS({ buffer, storedName, contentType, metadata = {} }) {
  return new Promise((resolve, reject) => {
    const bucket = getGridFSBucket();
    const uploadStream = bucket.openUploadStream(storedName, {
      contentType,
      metadata,
    });

    const readable = Readable.from(buffer);

    uploadStream.on('error', (err) => {
      reject(err);
    });

    uploadStream.on('finish', () => {
      resolve(uploadStream.id);
    });

    readable.on('error', (err) => {
      uploadStream.destroy(err);
      reject(err);
    });

    readable.pipe(uploadStream);
  });
}

function openGridFSDownloadStream(gridFsFileId) {
  const bucket = getGridFSBucket();
  const objectId =
    gridFsFileId instanceof mongoose.Types.ObjectId
      ? gridFsFileId
      : new mongoose.Types.ObjectId(gridFsFileId);
  return bucket.openDownloadStream(objectId);
}

function readGridFSBuffer(gridFsFileId) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const stream = openGridFSDownloadStream(gridFsFileId);
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('error', (err) => reject(err));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function deleteGridFSFile(gridFsFileId) {
  if (!gridFsFileId) return;
  const bucket = getGridFSBucket();
  const objectId =
    gridFsFileId instanceof mongoose.Types.ObjectId
      ? gridFsFileId
      : new mongoose.Types.ObjectId(gridFsFileId);
  try {
    await bucket.delete(objectId);
  } catch (err) {
    if (!/not found/i.test(err.message || '')) {
      throw err;
    }
  }
}

async function gridFSFileExists(gridFsFileId) {
  if (!gridFsFileId) return false;
  const bucket = getGridFSBucket();
  const objectId =
    gridFsFileId instanceof mongoose.Types.ObjectId
      ? gridFsFileId
      : new mongoose.Types.ObjectId(gridFsFileId);
  const docs = await bucket.find({ _id: objectId }).limit(1).toArray();
  return docs.length > 0;
}

module.exports = {
  GRIDFS_BUCKET_NAME,
  MAX_FILE_SIZE_MB,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_UPLOAD,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PIXELS,
  FILE_TYPE_RULES,
  sanitizeOriginalFilename,
  buildStoredFilename,
  computeSha256,
  validateUploadedFile,
  getGridFSBucket,
  uploadBufferToGridFS,
  openGridFSDownloadStream,
  readGridFSBuffer,
  deleteGridFSFile,
  gridFSFileExists,
};
