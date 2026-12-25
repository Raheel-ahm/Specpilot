const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const XLSX = require('xlsx');

const execFileAsync = promisify(execFile);

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.tif', '.tiff', '.bmp']);

const STANDARD_WINDOWS_TESSERACT_PATHS = [
  'C:\\Program Files\\Tesseract-OCR\\tesseract.exe',
  'C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe',
];

function getIntEnv(name, fallback, minimum = 1) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= minimum ? Math.floor(n) : fallback;
}

function getExtractionConfig() {
  const maxFileSizeMB = getIntEnv('MAX_FILE_SIZE_MB', 15);
  return {
    tesseractCmd: (process.env.TESSERACT_CMD || '').trim(),
    ocrLanguage: (process.env.OCR_LANGUAGE || 'eng').trim() || 'eng',
    lowConfidenceThreshold: getIntEnv('OCR_LOW_CONFIDENCE_THRESHOLD', 65),
    maxFileSizeMB,
    maxFileSizeBytes: maxFileSizeMB * 1024 * 1024,
    maxPdfPages: getIntEnv('MAX_PDF_PAGES', 100),
    maxExcelSheets: getIntEnv('MAX_EXCEL_SHEETS', 20),
    maxExcelRowsPerSheet: getIntEnv('MAX_EXCEL_ROWS_PER_SHEET', 5000),
    maxImageDimension: getIntEnv('MAX_IMAGE_DIMENSION', 8192),
    ocrTimeoutMs: getIntEnv('EXTRACTION_TIMEOUT_MS', 120000, 15000),
  };
}

function resolveTesseractBinary() {
  const cfg = getExtractionConfig();
  if (cfg.tesseractCmd && fs.existsSync(cfg.tesseractCmd)) {
    return cfg.tesseractCmd;
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [...STANDARD_WINDOWS_TESSERACT_PATHS];
  if (localAppData) {
    candidates.push(path.join(localAppData, 'Programs', 'Tesseract-OCR', 'tesseract.exe'));
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function getTesseractStatus() {
  const cfg = getExtractionConfig();
  const cmd = resolveTesseractBinary() || 'tesseract';

  try {
    const { stdout: verOut } = await execFileAsync(cmd, ['--version'], { timeout: 8000 });
    const firstLine = String(verOut || '').split(/\r?\n/)[0] || '';
    const versionMatch = firstLine.match(/(\d+\.\d+(?:\.\d+)*)/);
    const version = versionMatch ? versionMatch[1] : firstLine.trim() || 'installed';

    let languages = [];
    try {
      const { stdout: langOut } = await execFileAsync(cmd, ['--list-langs'], { timeout: 8000 });
      languages = String(langOut || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.toLowerCase().startsWith('list of available languages'));
    } catch {
      languages = ['eng'];
    }

    return {
      available: true,
      engine: 'tesseract-cli',
      version,
      languages,
      englishReady: languages.includes(cfg.ocrLanguage) || languages.includes('eng'),
      message: 'Tesseract OCR (native CLI) is available in backend.',
    };
  } catch {
    // Fallback to tesseract.js bundled in backend/package.json
    try {
      require.resolve('tesseract.js');
      return {
        available: true,
        engine: 'tesseract.js',
        version: 'tesseract.js',
        languages: ['eng'],
        englishReady: true,
        message: 'Tesseract.js OCR fallback is available in backend.',
      };
    } catch {
      return {
        available: false,
        engine: 'none',
        version: null,
        languages: [],
        englishReady: false,
        message: 'Tesseract OCR is not installed. Install Tesseract OCR or configure TESSERACT_CMD in backend/.env.',
      };
    }
  }
}

async function getLocalExtractionHealth() {
  const cfg = getExtractionConfig();
  const tesseract = await getTesseractStatus();
  return {
    reachable: true,
    status: 'ok',
    service: 'specpilot-backend-local-extractor',
    tesseract,
    limits: {
      maxFileSizeMB: cfg.maxFileSizeMB,
      maxPdfPages: cfg.maxPdfPages,
      maxExcelSheets: cfg.maxExcelSheets,
      maxExcelRowsPerSheet: cfg.maxExcelRowsPerSheet,
      maxImageDimension: cfg.maxImageDimension,
      lowConfidenceThreshold: cfg.lowConfidenceThreshold,
    },
  };
}

function cleanExtractedText(rawText, { isOcr = false } = {}) {
  let text = String(rawText || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  if (isOcr) {
    // Rejoin words broken across lines with a trailing hyphen
    text = text.replace(/([A-Za-z])-\n([a-z])/g, '$1$2');
  }

  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

function hasMeaningfulText(text) {
  const alnum = String(text || '').replace(/[^A-Za-z0-9]/g, '');
  return alnum.length >= 3;
}

function parseTesseractTsv(tsvOutput) {
  const lines = String(tsvOutput || '').split(/\r?\n/);
  if (lines.length <= 1) {
    return { rawText: '', meanConfidence: null, wordCount: 0 };
  }

  const linesMap = new Map();
  const confidences = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split('\t');
    if (cols.length < 12) continue;

    const word = (cols.slice(11).join('\t') || '').trim();
    if (!word) continue;

    const blockNum = Number(cols[2]) || 0;
    const parNum = Number(cols[3]) || 0;
    const lineNum = Number(cols[4]) || 0;
    const conf = Number(cols[10]);

    const key = `${String(blockNum).padStart(6, '0')}:${String(parNum).padStart(6, '0')}:${String(lineNum).padStart(6, '0')}`;
    if (!linesMap.has(key)) linesMap.set(key, []);
    linesMap.get(key).push(word);

    if (Number.isFinite(conf) && conf >= 0) {
      confidences.push(conf);
    }
  }

  const sortedKeys = Array.from(linesMap.keys()).sort();
  const paragraphs = [];
  let currentPara = null;
  let currentLines = [];

  for (const key of sortedKeys) {
    const paraKey = key.slice(0, 13); // block:par
    const lineText = linesMap.get(key).join(' ');
    if (currentPara !== null && paraKey !== currentPara) {
      paragraphs.push(currentLines.join('\n'));
      currentLines = [];
    }
    currentPara = paraKey;
    currentLines.push(lineText);
  }
  if (currentLines.length > 0) {
    paragraphs.push(currentLines.join('\n'));
  }

  const rawText = paragraphs.join('\n\n').trim();
  const meanConfidence =
    confidences.length > 0
      ? Math.round((confidences.reduce((sum, c) => sum + c, 0) / confidences.length) * 100) / 100
      : null;

  return { rawText, meanConfidence, wordCount: confidences.length };
}

async function runNativeTesseractOcr(buffer, ext, cfg) {
  const cmd = resolveTesseractBinary() || 'tesseract';
  const tmpFile = path.join(os.tmpdir(), `specpilot-ocr-${crypto.randomBytes(10).toString('hex')}${ext}`);
  const labels = tmpFile + '.labels.png';
  const recognize = async (image, mode) => {
    const { stdout } = await execFileAsync(cmd,
      [image, 'stdout', '-l', cfg.ocrLanguage, '--oem', '3', '--psm', mode, 'tsv'],
      { timeout: cfg.ocrTimeoutMs, maxBuffer: 25 * 1024 * 1024, windowsHide: true });
    return parseTesseractTsv(stdout);
  };
  try {
    await fsp.writeFile(tmpFile, buffer);
    const original = await recognize(tmpFile, '3');
    if (original.meanConfidence >= 90 && original.wordCount >= 40) return original;

    // A diagram may contain separated or tilted labels missed by page segmentation.
    const root = path.resolve(__dirname, '../../..');
    const venv = path.join(root, '.venv-model1', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    const python = process.env.OCR_PYTHON || (fs.existsSync(venv) ? venv : 'python');
    try {
      await execFileAsync(python, [path.join(root, 'backend/scripts/diagram_ocr.py'), tmpFile, labels],
        { timeout: 15000, windowsHide: true });
      if (!fs.existsSync(labels)) return original;
      const diagram = await recognize(labels, '6');
      // Avoid choosing a short high-confidence fragment over a complete page.
      const score = result => (result.meanConfidence || 0) * Math.sqrt(result.wordCount);
      if (diagram.meanConfidence >= cfg.lowConfidenceThreshold &&
          diagram.wordCount >= original.wordCount * 0.8 && score(diagram) > score(original) * 1.05) {
        return diagram;
      }
    } catch (err) {
      console.warn('[OCR] Diagram pass unavailable, keeping standard OCR:', err.code || err.name);
    }
    return original;
  } finally {
    await Promise.all([tmpFile, labels].map(file => fsp.unlink(file).catch(() => {})));
  }
}

async function runTesseractJsOcr(buffer, cfg) {
  const Tesseract = require('tesseract.js');
  const { data } = await Tesseract.recognize(buffer, cfg.ocrLanguage || 'eng');
  const rawText = String(data?.text || '').trim();
  const conf = typeof data?.confidence === 'number' && Number.isFinite(data.confidence)
    ? Math.round(data.confidence * 100) / 100
    : null;
  const wordCount = Array.isArray(data?.words) ? data.words.length : rawText ? rawText.split(/\s+/).length : 0;
  return { rawText, meanConfidence: conf, wordCount };
}

async function extractImage(buffer, ext) {
  const cfg = getExtractionConfig();
  let ocrResult;

  try {
    ocrResult = await runNativeTesseractOcr(buffer, ext, cfg);
  } catch (nativeErr) {
    if (nativeErr?.code === 'ENOENT') {
      ocrResult = await runTesseractJsOcr(buffer, cfg);
    } else {
      // Retry with tesseract.js if native tesseract failed to start
      try {
        ocrResult = await runTesseractJsOcr(buffer, cfg);
      } catch {
        throw nativeErr;
      }
    }
  }

  const cleaned = cleanExtractedText(ocrResult.rawText, { isOcr: true });
  const warnings = [];
  let lowConfidence = false;

  if (!hasMeaningfulText(cleaned)) {
    lowConfidence = true;
    warnings.push('OCR could not extract meaningful readable text from this image. Manual review required.');
  } else if (
    ocrResult.meanConfidence !== null &&
    ocrResult.meanConfidence < cfg.lowConfidenceThreshold
  ) {
    lowConfidence = true;
    warnings.push(
      `Low OCR confidence (${ocrResult.meanConfidence.toFixed(1)}% < ${cfg.lowConfidenceThreshold}% threshold). Manual review recommended.`
    );
  }

  return {
    extractionMethod: 'ocr_image',
    rawText: ocrResult.rawText,
    cleanedText: cleaned,
    ocrConfidence: ocrResult.meanConfidence,
    needsReview: lowConfidence,
    warnings,
    pageCount: 1,
    sections: [
      {
        pageNumber: 1,
        sourceRef: 'Image (OCR)',
        extractionMethod: 'ocr_image',
        rawText: ocrResult.rawText,
        cleanedText: cleaned,
        ocrConfidence: ocrResult.meanConfidence,
        lowConfidence,
        warnings,
      },
    ],
  };
}

async function extractPdf(buffer) {
  const cfg = getExtractionConfig();
  const pageTexts = [];

  // pdf-parse can read the entire backing store of a pooled GridFS buffer.
  const pdfBytes = buffer.byteLength === buffer.buffer.byteLength
    ? buffer
    : Uint8Array.from(buffer);
  const data = await pdfParse(pdfBytes, {
    max: cfg.maxPdfPages,
    pagerender: async (pageData) => {
      const textContent = await pageData.getTextContent();
      let lastY;
      let text = '';
      for (const item of textContent.items) {
        if (lastY === item.transform[5] || !lastY) {
          text += item.str;
        } else {
          text += `\n${item.str}`;
        }
        lastY = item.transform[5];
      }
      pageTexts.push(text);
      return text;
    },
  });

  const sections = [];
  const rawParts = [];
  const cleanParts = [];
  const warnings = [];

  const totalPages = Math.max(pageTexts.length, data.numpages || 1);
  if (data.numpages > cfg.maxPdfPages) {
    warnings.push(`PDF has ${data.numpages} pages; only the first ${cfg.maxPdfPages} pages were processed.`);
  }

  const pagesToProcess = pageTexts.length > 0 ? pageTexts : [data.text || ''];
  pagesToProcess.forEach((rawPage, idx) => {
    const cleaned = cleanExtractedText(rawPage);
    if (rawPage) rawParts.push(rawPage);
    if (cleaned) cleanParts.push(cleaned);
    sections.push({
      pageNumber: idx + 1,
      sourceRef: `Page ${idx + 1}`,
      extractionMethod: 'pdf_text',
      rawText: rawPage,
      cleanedText: cleaned,
      ocrConfidence: null,
      lowConfidence: false,
      warnings: [],
    });
  });

  const fullRaw = rawParts.join('\n\n').trim();
  const fullCleaned = cleanParts.join('\n\n').trim();
  let needsReview = false;

  if (!hasMeaningfulText(fullCleaned)) {
    needsReview = true;
    warnings.push(
      'No selectable text was found in this PDF (it may be a scanned PDF). Please upload an image or text-selectable PDF for full extraction.'
    );
  }

  return {
    extractionMethod: 'pdf_text',
    rawText: fullRaw,
    cleanedText: fullCleaned,
    ocrConfidence: null,
    needsReview,
    warnings,
    pageCount: totalPages,
    sections,
  };
}

async function extractDocx(buffer) {
  const result = await mammoth.extractRawText({ buffer });
  const rawText = String(result.value || '').trim();
  const cleanedText = cleanExtractedText(rawText);
  const warnings = (result.messages || [])
    .filter((m) => m.type === 'warning')
    .map((m) => m.message)
    .slice(0, 10);

  let needsReview = false;
  if (!hasMeaningfulText(cleanedText)) {
    needsReview = true;
    warnings.push('No readable text could be extracted from this DOCX document.');
  }

  return {
    extractionMethod: 'docx_text',
    rawText,
    cleanedText,
    ocrConfidence: null,
    needsReview,
    warnings,
    pageCount: 1,
    sections: [
      {
        pageNumber: 1,
        sourceRef: 'DOCX Document',
        extractionMethod: 'docx_text',
        rawText,
        cleanedText,
        ocrConfidence: null,
        lowConfidence: false,
        warnings,
      },
    ],
  };
}

function extractExcel(buffer) {
  const cfg = getExtractionConfig();
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetNames = workbook.SheetNames.slice(0, cfg.maxExcelSheets);
  const warnings = [];

  if (workbook.SheetNames.length > cfg.maxExcelSheets) {
    warnings.push(
      `Workbook has ${workbook.SheetNames.length} sheets; only the first ${cfg.maxExcelSheets} were processed.`
    );
  }

  const sections = [];
  const rawParts = [];
  const cleanParts = [];

  sheetNames.forEach((sheetName, idx) => {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }).slice(0, cfg.maxExcelRowsPerSheet);
    const formattedRows = rows
      .map((row) => row.map((cell) => String(cell ?? '').trim()).filter(Boolean).join(' | '))
      .filter(Boolean);

    const rawSheet = formattedRows.join('\n');
    const cleanedSheet = cleanExtractedText(rawSheet);
    if (rawSheet) rawParts.push(`[Sheet: ${sheetName}]\n${rawSheet}`);
    if (cleanedSheet) cleanParts.push(`[Sheet: ${sheetName}]\n${cleanedSheet}`);

    sections.push({
      pageNumber: idx + 1,
      sheetName,
      sourceRef: `Sheet: ${sheetName}`,
      extractionMethod: 'excel_table',
      rawText: rawSheet,
      cleanedText: cleanedSheet,
      ocrConfidence: null,
      lowConfidence: false,
      warnings: [],
    });
  });

  const fullRaw = rawParts.join('\n\n').trim();
  const fullCleaned = cleanParts.join('\n\n').trim();
  const needsReview = !hasMeaningfulText(fullCleaned);
  if (needsReview) {
    warnings.push('No readable cell text could be extracted from this spreadsheet.');
  }

  return {
    extractionMethod: 'excel_table',
    rawText: fullRaw,
    cleanedText: fullCleaned,
    ocrConfidence: null,
    needsReview,
    warnings,
    pageCount: sections.length || 1,
    sections,
  };
}

function extractPlainText(buffer, ext) {
  const rawText = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const cleanedText = cleanExtractedText(rawText);
  const method = ext === '.csv' ? 'csv_text' : 'plain_text';
  const warnings = [];
  const needsReview = !hasMeaningfulText(cleanedText);
  if (needsReview) {
    warnings.push('Uploaded text file contains no meaningful readable text.');
  }

  return {
    extractionMethod: method,
    rawText,
    cleanedText,
    ocrConfidence: null,
    needsReview,
    warnings,
    pageCount: 1,
    sections: [
      {
        pageNumber: 1,
        sourceRef: ext === '.csv' ? 'CSV File' : 'Text File',
        extractionMethod: method,
        rawText,
        cleanedText,
        ocrConfidence: null,
        lowConfidence: false,
        warnings,
      },
    ],
  };
}

async function processDocumentLocally({ filename, buffer }) {
  const startMs = Date.now();
  const cfg = getExtractionConfig();

  if (!buffer || buffer.length === 0) {
    const err = new Error('Uploaded file is empty.');
    err.code = 'EMPTY_FILE';
    throw err;
  }

  if (buffer.length > cfg.maxFileSizeBytes) {
    const err = new Error(`File exceeds processing limit of ${cfg.maxFileSizeMB} MB.`);
    err.code = 'FILE_TOO_LARGE';
    throw err;
  }

  const ext = path.extname(path.basename(String(filename || ''))).toLowerCase();

  if (ext === '.doc') {
    const err = new Error(
      'Legacy .doc files are not supported directly for security reasons. Please save or convert the file to .docx and upload again.'
    );
    err.code = 'UNSUPPORTED_FORMAT';
    throw err;
  }

  let result;
  if (ext === '.pdf') {
    result = await extractPdf(buffer);
  } else if (ext === '.docx') {
    result = await extractDocx(buffer);
  } else if (ext === '.xlsx' || ext === '.xls') {
    result = extractExcel(buffer);
  } else if (ext === '.txt' || ext === '.csv') {
    result = extractPlainText(buffer, ext);
  } else if (IMAGE_EXTENSIONS.has(ext)) {
    result = await extractImage(buffer, ext);
  } else {
    const err = new Error(
      `Unsupported file format '${ext || 'unknown'}'. Supported formats: PDF, DOCX, XLSX, XLS, TXT, CSV, PNG, JPG, JPEG, TIF, TIFF, BMP.`
    );
    err.code = 'UNSUPPORTED_FORMAT';
    throw err;
  }

  const processingDurationMs = Date.now() - startMs;
  const status = result.needsReview ? 'Needs Review' : 'Completed';

  return {
    success: true,
    status,
    fileType: ext.replace(/^\./, '').toUpperCase(),
    extractionMethod: result.extractionMethod,
    rawText: result.rawText,
    cleanedText: result.cleanedText,
    ocrConfidence: result.ocrConfidence ?? null,
    needsReview: Boolean(result.needsReview),
    warnings: Array.isArray(result.warnings) ? result.warnings : [],
    pageCount: result.pageCount || (result.sections ? result.sections.length : 1),
    sections: Array.isArray(result.sections) ? result.sections : [],
    processingDurationMs,
  };
}

module.exports = {
  getTesseractStatus,
  getLocalExtractionHealth,
  processDocumentLocally,
};
