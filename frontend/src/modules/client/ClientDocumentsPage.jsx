import WorkspaceLoader from '../../components/WorkspaceLoader';
import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import {
  deleteProjectFile,
  downloadProjectFile,
  fetchProjectFilePreviewBlob,
  listProjectFiles,
  retryProjectFileProcessing,
  uploadProjectFiles,
} from '../../services/projectsApi';

const ALLOWED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.xlsx',
  '.xls',
  '.txt',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
  '.tif',
  '.tiff',
  '.bmp',
];
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.tif', '.tiff', '.bmp'];
const BROWSER_PREVIEW_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.bmp'];
const ACCEPT_ATTR = ALLOWED_EXTENSIONS.join(',');
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ACTIVE_PROCESSING_STATUSES = ['Queued', 'Extracting', 'OCR Processing', 'Processing'];

function getFileExtension(name = '') {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? `.${parts.pop()}` : '';
}

function getFileKind(name = '') {
  const ext = getFileExtension(name);
  if (IMAGE_EXTENSIONS.includes(ext)) return { kind: 'Image', category: 'image' };
  return { kind: ext.replace('.', '').toUpperCase() || 'FILE', category: 'document' };
}

function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const KIND_BADGE = {
  PDF: 'bg-red-50 text-red-700 border-red-200',
  DOCX: 'bg-berry-50 text-brand-primary border-berry-200',
  XLSX: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  XLS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CSV: 'bg-stone-100 text-brand-text border-stone-200',
  TXT: 'bg-stone-100 text-brand-text border-stone-200',
  Image: 'bg-berry-50 text-brand-dark border-berry-200',
};

const PROCESSING_BADGE = {
  Uploaded: 'bg-stone-100 text-brand-text border-stone-200',
  Queued: 'bg-mist-50 text-mist-700 border-mist-200',
  Extracting: 'bg-berry-50 text-brand-primary border-berry-200',
  'OCR Processing': 'bg-berry-50 text-brand-primary border-berry-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Review': 'bg-mist-50 text-mist-800 border-mist-300',
  Failed: 'bg-red-50 text-red-700 border-red-200',
  'Pending Processing': 'bg-mist-50 text-mist-700 border-mist-200',
  Processing: 'bg-berry-50 text-brand-primary border-berry-200',
  Processed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export default function ClientDocumentsPage() {
  const {
    isDevPreview,
    activeProject,
    files,
    setFiles,
    loadingProjectFiles,
    refreshProjectData,
    refreshNotifications,
    appendActivity,
  } = useOutletContext();
  const notify = useNotification();
  const inputRef = useRef(null);

  const [dragging, setDragging] = useState(false);
  const [staged, setStaged] = useState([]);
  const [unsupportedError, setUnsupportedError] = useState('');
  const [filter, setFilter] = useState('all'); // all | document | image
  const [previewImage, setPreviewImage] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [retryingId, setRetryingId] = useState(null);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [authPreviewUrls, setAuthPreviewUrls] = useState({});

  const prevStatusMapRef = useRef({});
  const blobUrlsRef = useRef([]);

  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // Poll gently while any project file is actively processing in the background
  useEffect(() => {
    if (isDevPreview || !activeProject?.projectId) return undefined;

    const prevMap = prevStatusMapRef.current;
    files.forEach((f) => {
      const oldStatus = prevMap[f.id];
      if (oldStatus && ACTIVE_PROCESSING_STATUSES.includes(oldStatus)) {
        if (f.processingStatus === 'Completed') {
          notify.success('Processing Complete', `"${f.name}" has been extracted and normalized.`);
          refreshNotifications();
        } else if (f.processingStatus === 'Needs Review') {
          notify.warning(
            'Processed (Needs Review)',
            `"${f.name}" completed extraction and was flagged for Manager review.`
          );
          refreshNotifications();
        } else if (f.processingStatus === 'Failed') {
          notify.error(
            'Processing Failed',
            f.processingError || `Text extraction failed for "${f.name}". You can retry.`
          );
          refreshNotifications();
        }
      }
      prevMap[f.id] = f.processingStatus;
    });

    const hasActiveJobs = files.some((f) => ACTIVE_PROCESSING_STATUSES.includes(f.processingStatus));
    if (!hasActiveJobs) return undefined;

    let current = true;
    const timer = setInterval(async () => {
      try {
        const data = await listProjectFiles(activeProject.projectId);
        if (current && Array.isArray(data?.files)) {
          setFiles(data.files);
        }
      } catch {
        // Silent retry on next tick
      }
    }, 2500);

    return () => { current = false; clearInterval(timer); };
  }, [isDevPreview, activeProject?.projectId, files, setFiles, notify, refreshNotifications]);

  // Load authenticated GridFS image thumbnails cleanly via cookies (never exposed publicly)
  useEffect(() => {
    if (isDevPreview || !activeProject?.projectId) return undefined;
    let active = true;
    const imageFiles = files.filter(
      (f) =>
        f.category === 'image' &&
        BROWSER_PREVIEW_IMAGE_EXTS.includes((f.extension || getFileExtension(f.name)).toLowerCase()) &&
        !f.previewUrl &&
        !authPreviewUrls[f.id]
    );

    if (imageFiles.length === 0) return undefined;

    (async () => {
      for (const imgFile of imageFiles) {
        try {
          const blob = await fetchProjectFilePreviewBlob(activeProject.projectId, imgFile.id);
          if (!active) return;
          const url = URL.createObjectURL(blob);
          blobUrlsRef.current.push(url);
          setAuthPreviewUrls((prev) => ({ ...prev, [imgFile.id]: url }));
        } catch {
          // Thumbnail fallback to icon if unavailable
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isDevPreview, activeProject?.projectId, files, authPreviewUrls]);

  const addSelectedFiles = (fileList) => {
    setUnsupportedError('');
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const rejectedNames = [];
    let legacyDocDetected = false;
    const nextItems = [];

    incoming.forEach((file) => {
      const ext = getFileExtension(file.name);
      if (ext === '.doc') {
        legacyDocDetected = true;
        rejectedNames.push(`${file.name} (convert legacy .doc to .docx)`);
        return;
      }
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        rejectedNames.push(`${file.name} (unsupported type)`);
        return;
      }
      if (file.size === 0) {
        rejectedNames.push(`${file.name} (empty file)`);
        return;
      }
      if (file.size > MAX_SIZE_BYTES) {
        rejectedNames.push(`${file.name} (exceeds 10 MB limit)`);
        return;
      }
      const { kind, category } = getFileKind(file.name);
      let previewUrl = null;
      if (category === 'image' && BROWSER_PREVIEW_IMAGE_EXTS.includes(ext)) {
        previewUrl = URL.createObjectURL(file);
        blobUrlsRef.current.push(previewUrl);
      }

      nextItems.push({
        id: `stage_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name,
        size: file.size,
        kind,
        category,
        previewUrl,
        description: '',
        status: 'ready',
        progress: 0,
        error: '',
      });
    });

    if (rejectedNames.length > 0) {
      const message = legacyDocDetected
        ? `Legacy .doc files are not supported directly. Please convert to .docx and upload again. Skipped: ${rejectedNames.join(', ')}.`
        : `Unsupported or oversized file skipped: ${rejectedNames.join(', ')}. Allowed: PDF, DOCX, XLSX, XLS, TXT, CSV, PNG, JPG, JPEG, TIF, TIFF, BMP (max 10 MB).`;
      setUnsupportedError(message);
      notify.error('Unsupported File', message);
    }

    if (nextItems.length > 0) {
      setStaged((prev) => [...prev, ...nextItems]);
    }
  };

  const removeStaged = (id) => {
    setStaged((prev) => prev.filter((item) => item.id !== id));
  };

  const updateStagedDescription = (id, description) => {
    setStaged((prev) => prev.map((item) => (item.id === id ? { ...item, description } : item)));
  };

  const runUpload = async (targetIds = null) => {
    const toUpload = staged.filter((item) =>
      targetIds ? targetIds.includes(item.id) : item.status === 'ready' || item.status === 'failed'
    );
    if (!toUpload.length || uploading) return;

    if (isDevPreview) {
      setUploading(true);
      for (const item of toUpload) {
        setStaged((prev) =>
          prev.map((s) => (s.id === item.id ? { ...s, status: 'uploading', progress: 35, error: '' } : s))
        );
        await new Promise((r) => setTimeout(r, 200));
        if (simulateFailure) {
          setStaged((prev) =>
            prev.map((s) =>
              s.id === item.id
                ? { ...s, status: 'failed', progress: 0, error: 'Simulated preview upload failure.' }
                : s
            )
          );
          notify.error('Upload Failed', `Could not upload ${item.name}.`);
          continue;
        }
        setStaged((prev) => prev.map((s) => (s.id === item.id ? { ...s, progress: 100 } : s)));
        const uploadedRecord = {
          id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          projectId: activeProject?.projectId || 'UNASSIGNED',
          name: item.name,
          kind: item.kind,
          category: item.category,
          size: item.size,
          description: item.description.trim() || 'Uploaded via Client workspace',
          processingStatus: 'Uploaded',
          uploadedAt: new Date().toISOString(),
          previewUrl: item.previewUrl,
          rawFile: item.file,
        };
        setFiles((prev) => [uploadedRecord, ...prev]);
        setStaged((prev) => prev.filter((s) => s.id !== item.id));
        appendActivity(`Uploaded ${item.name} (${formatSize(item.size)})`, 'files');
        notify.success('File Added (UI Preview)', `${item.name} added to workspace.`);
      }
      setUploading(false);
      return;
    }

    if (!activeProject?.projectId) {
      notify.error('No Assigned Project', 'Select an assigned project before uploading files.');
      return;
    }

    setUploading(true);
    const idSet = new Set(toUpload.map((t) => t.id));
    setStaged((prev) =>
      prev.map((s) => (idSet.has(s.id) ? { ...s, status: 'uploading', progress: 5, error: '' } : s))
    );

    try {
      const data = await uploadProjectFiles(activeProject.projectId, toUpload, (percent) => {
        setStaged((prev) =>
          prev.map((s) => (idSet.has(s.id) ? { ...s, progress: Math.max(percent, 10) } : s))
        );
      });

      const uploadedList = data.files || [];
      uploadedList.forEach((f) => {
        prevStatusMapRef.current[f.id] = f.processingStatus || 'Queued';
      });
      setFiles((prev) => [...uploadedList, ...prev]);
      setStaged((prev) => prev.filter((s) => !idSet.has(s.id)));

      notify.success(
        uploadedList.length === 1 ? 'File Uploaded & Queued' : `${uploadedList.length} Files Uploaded & Queued`,
        data.message || 'Your file(s) have been stored in GridFS and queued for extraction.'
      );

      await Promise.all([refreshProjectData(activeProject.projectId), refreshNotifications()]);
    } catch (err) {
      const normalized = normalizeApiError(err);
      setStaged((prev) =>
        prev.map((s) =>
          idSet.has(s.id)
            ? { ...s, status: 'failed', progress: 0, error: normalized.message }
            : s
        )
      );
      notify.error(
        normalized.code === 'DUPLICATE_FILE' ? 'Duplicate File Detected' : 'Upload Failed',
        normalized.message
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRetryProcessing = async (item) => {
    if (isDevPreview || !activeProject?.projectId) return;
    setRetryingId(item.id);
    try {
      const data = await retryProjectFileProcessing(activeProject.projectId, item.id);
      prevStatusMapRef.current[item.id] = data.processingStatus || 'Queued';
      setFiles((prev) =>
        prev.map((f) =>
          f.id === item.id
            ? { ...f, processingStatus: data.processingStatus || 'Queued', processingError: '' }
            : f
        )
      );
      notify.info('Processing Re-Queued', data.message);
    } catch (err) {
      notify.error('Retry Failed', normalizeApiError(err).message);
    } finally {
      setRetryingId(null);
    }
  };

  const handleDownload = async (item) => {
    if (isDevPreview) {
      if (item.rawFile) {
        const url = URL.createObjectURL(item.rawFile);
        const a = document.createElement('a');
        a.href = url;
        a.download = item.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      notify.info('Preview Mode', 'GridFS download works on live authenticated Client accounts.');
      return;
    }

    setDownloadingId(item.id);
    try {
      await downloadProjectFile(activeProject.projectId, item.id, item.name);
      notify.success('Download Started', `Downloading ${item.name}.`);
    } catch (err) {
      notify.error('Download Failed', normalizeApiError(err).message);
    } finally {
      setDownloadingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;

    if (isDevPreview) {
      setFiles((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      appendActivity(`Removed ${deleteTarget.name} from workspace`, 'files');
      notify.success('File Removed', `${deleteTarget.name} was removed from the workspace list.`);
      setDeleteTarget(null);
      return;
    }

    setDeleting(true);
    try {
      await deleteProjectFile(activeProject.projectId, deleteTarget.id);
      setFiles((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      notify.success('File Deleted', `"${deleteTarget.name}" was permanently removed from storage.`);
      setDeleteTarget(null);
      await Promise.all([refreshProjectData(activeProject.projectId), refreshNotifications()]);
    } catch (err) {
      notify.error('Delete Failed', normalizeApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  const getResolvedPreviewUrl = (item) => item.previewUrl || authPreviewUrls[item.id] || null;

  const visibleFiles = files.filter((f) => (filter === 'all' ? true : f.category === filter));

  return (
    <div className="space-y-6">
      {isDevPreview && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-berry-200 bg-berry-50/70 px-4 py-3 text-xs text-brand-dark">
          <div className="flex items-start gap-2.5">
            <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" />
            <p>
              <strong>DEV UI Preview:</strong> Upload requirement documents or visual references using isolated local fixtures.
            </p>
          </div>
          <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-[11px] font-semibold text-brand-primary">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-stone-300 accent-brand-primary"
            />
            <span>Test upload failure state</span>
          </label>
        </div>
      )}

      {/* Drag-and-Drop Upload Area */}
      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-brand-text">Upload Documents &amp; Images</h2>
            <p className="mt-0.5 text-xs text-brand-muted">
              Attach requirement briefs, spreadsheets, scanned PDFs, diagrams, screenshots, or whiteboard photos (max 10 MB per file).
            </p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded-lg dashboard-action px-4 text-xs font-semibold text-white transition-colors"
          >
            <Icon name="upload" className="h-4 w-4" />
            <span>Browse Files</span>
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addSelectedFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
            dragging
              ? 'border-brand-primary bg-berry-50/70'
              : 'border-stone-300 bg-stone-50 hover:border-brand-accent hover:bg-berry-50/30'
          }`}
        >
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-primary ring-1 ring-stone-200">
            <Icon name="upload" className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-brand-text">
            Drag and drop files here, or click to browse
          </p>
          <p className="mt-1 text-xs text-brand-muted">
            Supported: PDF (digital &amp; scanned), DOCX, XLSX, XLS, TXT, CSV, PNG, JPG, JPEG, TIFF, BMP &bull; Multiple files allowed
          </p>
          <p className="mt-1 text-[11px] text-stone-400">
            Have a legacy .doc file? Please convert it to .docx before uploading.
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => {
              addSelectedFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {unsupportedError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700" role="alert">
            <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{unsupportedError}</span>
          </div>
        )}

        {/* Staged Queue Before Upload */}
        {staged.length > 0 && (
          <div className="mt-5 space-y-3 border-t border-stone-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-brand-muted">
                Selected Files ({staged.length}) — Add Optional Context Before Uploading
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => runUpload()}
                className="inline-flex h-9 items-center gap-2 rounded-lg dashboard-action px-4 text-xs font-semibold text-white transition-colors disabled:opacity-60"
              >
                <Icon name={uploading ? 'loader' : 'upload'} className={`h-3.5 w-3.5 ${uploading ? 'animate-spin' : ''}`} />
                <span>{uploading ? 'Uploading...' : `Upload ${staged.length} File${staged.length > 1 ? 's' : ''}`}</span>
              </button>
            </div>

            <div className="space-y-3">
              {staged.map((item) => (
                <div key={item.id} className="rounded-lg border border-stone-200 bg-stone-50 p-3.5">
                  <div className="flex flex-wrap items-start gap-3">
                    {item.previewUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewImage({ name: item.name, url: item.previewUrl, description: item.description })}
                        className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white"
                        title="Preview image"
                      >
                        <img src={item.previewUrl} alt={item.name} className="h-full w-full object-cover" />
                      </button>
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-brand-primary">
                        <Icon name={item.category === 'image' ? 'image' : 'file'} className="h-5 w-5" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <p className="truncate text-sm font-semibold text-brand-text">{item.name}</p>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              KIND_BADGE[item.kind] || KIND_BADGE.TXT
                            }`}
                          >
                            {item.kind}
                          </span>
                          <span className="text-xs text-brand-muted">{formatSize(item.size)}</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {item.status === 'failed' && (
                            <button
                              type="button"
                              disabled={uploading}
                              onClick={() => runUpload([item.id])}
                              className="rounded-md bg-berry-50 px-2.5 py-1 text-xs font-semibold text-brand-primary hover:bg-berry-100"
                            >
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={item.status === 'uploading'}
                            onClick={() => removeStaged(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="rounded-md p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                          >
                            <Icon name="x" className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={item.description}
                        disabled={item.status === 'uploading'}
                        onChange={(e) => updateStagedDescription(item.id, e.target.value)}
                        placeholder="Add short description or context (e.g., requirement spreadsheet, scanned SRS, workflow sketch)..."
                        className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs text-brand-text placeholder-stone-400 outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
                      />

                      {item.status === 'uploading' && (
                        <div>
                          <div className="mb-1 flex justify-between text-[11px] font-medium text-brand-primary">
                            <span>Uploading to GridFS...</span>
                            <span>{item.progress}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                            <div
                              className="h-full rounded-full bg-[var(--review-approved)] transition-all duration-200"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {item.status === 'failed' && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
                          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.error}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Uploaded Files List */}
      <section className="rounded-xl border border-stone-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-6 py-4">
          <div>
            <h3 className="text-sm font-bold text-brand-text">Uploaded Files ({files.length})</h3>
            <p className="mt-0.5 text-xs text-brand-muted">
              Documents and requirement images stored &amp; processed for {activeProject?.projectId}
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-brand-bg p-1 text-xs">
            {[
              ['all', `All (${files.length})`],
              ['document', `Documents (${files.filter((f) => f.category === 'document').length})`],
              ['image', `Images (${files.filter((f) => f.category === 'image').length})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  filter === key ? 'bg-white text-brand-primary shadow-sm' : 'text-brand-muted hover:text-brand-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loadingProjectFiles ? (
          <WorkspaceLoader compact label="Loading project files" />
        ) : visibleFiles.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-brand-bg text-brand-muted">
              <Icon name="file" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-brand-text">No files in this view</p>
            <p className="mt-1 text-xs text-brand-muted">
              Use the upload area above to add requirement documents, spreadsheets, or reference images.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {visibleFiles.map((item) => {
              const resolvedPreview = getResolvedPreviewUrl(item);
              const statusLabel = item.processingStatus || 'Uploaded';
              const isActivelyProcessing = ACTIVE_PROCESSING_STATUSES.includes(statusLabel);
              const canRetry = !isDevPreview && (statusLabel === 'Failed' || statusLabel === 'Uploaded');
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center gap-4 px-6 py-4 transition-colors hover:bg-stone-50"
                >
                  {item.category === 'image' && resolvedPreview ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          name: item.name,
                          url: resolvedPreview,
                          description: item.description,
                          dimensions: item.imageDimensions,
                        })
                      }
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white transition hover:border-brand-primary"
                      title="Click to preview image"
                    >
                      <img src={resolvedPreview} alt={item.name} className="h-full w-full object-cover" />
                    </button>
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-brand-bg text-brand-primary">
                      <Icon name={item.category === 'image' ? 'image' : 'file'} className="h-5 w-5" />
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-brand-text">{item.name}</p>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          KIND_BADGE[item.kind] || KIND_BADGE.TXT
                        }`}
                      >
                        {item.kind}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          PROCESSING_BADGE[statusLabel] || PROCESSING_BADGE.Uploaded
                        }`}
                      >
                        {isActivelyProcessing && <Icon name="loader" className="h-2.5 w-2.5 animate-spin" />}
                        {statusLabel}
                      </span>
                    </div>
                    {item.description && (
                      <p className="mt-0.5 text-xs text-brand-muted">{item.description}</p>
                    )}
                    {statusLabel === 'Failed' && item.processingError && (
                      <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600">
                        <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.processingError}</span>
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-stone-400">
                      {formatSize(item.size)}
                      {item.imageDimensions?.width
                        ? ` · ${item.imageDimensions.width}×${item.imageDimensions.height}px`
                        : ''}
                      {typeof item.pageCount === 'number' && item.pageCount > 0
                        ? ` · ${item.pageCount} ${item.kind === 'XLSX' || item.kind === 'XLS' ? 'sheet' : 'section'}${item.pageCount === 1 ? '' : 's'}`
                        : ''}{' '}
                      &bull; Uploaded {formatDate(item.uploadedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canRetry && (
                      <button
                        type="button"
                        disabled={retryingId === item.id}
                        onClick={() => handleRetryProcessing(item)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-berry-200 bg-berry-50 px-2.5 text-xs font-semibold text-brand-primary hover:bg-berry-100 disabled:opacity-50"
                      >
                        <Icon
                          name={retryingId === item.id ? 'loader' : 'refresh'}
                          className={`h-3.5 w-3.5 ${retryingId === item.id ? 'animate-spin' : ''}`}
                        />
                        <span>Retry</span>
                      </button>
                    )}
                    {item.category === 'image' && resolvedPreview && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImage({
                            name: item.name,
                            url: resolvedPreview,
                            description: item.description,
                            dimensions: item.imageDimensions,
                          })
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-brand-primary hover:bg-berry-50"
                      >
                        <Icon name="eye" className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={downloadingId === item.id}
                      onClick={() => handleDownload(item)}
                      title="Download file"
                      className="rounded-lg border border-stone-200 bg-white p-2 text-brand-muted hover:bg-brand-bg hover:text-brand-text disabled:opacity-50"
                    >
                      <Icon
                        name={downloadingId === item.id ? 'loader' : 'download'}
                        className={`h-3.5 w-3.5 ${downloadingId === item.id ? 'animate-spin' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      title="Delete file"
                      className="rounded-lg border border-stone-200 bg-white p-2 text-brand-muted hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Icon name="trash" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/10 p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-2xl overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-brand-text">{previewImage.name}</h3>
                {previewImage.description && (
                  <p className="mt-0.5 truncate text-xs text-brand-muted">{previewImage.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close preview"
                className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-brand-text"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[70vh] items-center justify-center bg-brand-bg p-4">
              <img
                src={previewImage.url}
                alt={previewImage.name}
                className="max-h-[62vh] max-w-full rounded-lg border border-stone-200 bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/10 p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-5 shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                <Icon name="trash" className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-brand-text">Delete File?</h3>
                <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                  Are you sure you want to permanently remove <strong>{deleteTarget.name}</strong> and its extracted content?
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-lg border border-stone-300 bg-white px-3.5 text-xs font-semibold text-brand-muted hover:bg-brand-bg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="h-9 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete File'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
