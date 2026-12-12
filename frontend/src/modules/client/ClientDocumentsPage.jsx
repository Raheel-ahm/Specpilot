import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.png', '.jpg', '.jpeg'];
const ACCEPT_ATTR = ALLOWED_EXTENSIONS.join(',');
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function getFileExtension(name = '') {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? `.${parts.pop()}` : '';
}

function getFileKind(name = '') {
  const ext = getFileExtension(name);
  if (['.png', '.jpg', '.jpeg'].includes(ext)) return { kind: 'Image', category: 'image' };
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
  DOCX: 'bg-blue-50 text-[#1E4F91] border-blue-200',
  TXT: 'bg-slate-100 text-[#172B4D] border-slate-200',
  Image: 'bg-sky-50 text-[#163B70] border-sky-200',
};

export default function ClientDocumentsPage() {
  const { activeProject, files, setFiles, appendActivity } = useOutletContext();
  const notify = useNotification();
  const inputRef = useRef(null);

  const [dragging, setDragging] = useState(false);
  const [staged, setStaged] = useState([]); // { id, file, name, size, kind, category, previewUrl, description, status, progress, error }
  const [unsupportedError, setUnsupportedError] = useState('');
  const [filter, setFilter] = useState('all'); // all | document | image
  const [previewImage, setPreviewImage] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [uploading, setUploading] = useState(false);

  const blobUrlsRef = useRef([]);
  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const addSelectedFiles = (fileList) => {
    setUnsupportedError('');
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const rejectedNames = [];
    const nextItems = [];

    incoming.forEach((file) => {
      const ext = getFileExtension(file.name);
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        rejectedNames.push(`${file.name} (unsupported type)`);
        return;
      }
      if (file.size > MAX_SIZE_BYTES) {
        rejectedNames.push(`${file.name} (exceeds 10 MB limit)`);
        return;
      }
      const { kind, category } = getFileKind(file.name);
      let previewUrl = null;
      if (category === 'image') {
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
        status: 'ready', // ready | uploading | failed
        progress: 0,
        error: '',
      });
    });

    if (rejectedNames.length > 0) {
      const message = `Unsupported or oversized file skipped: ${rejectedNames.join(', ')}. Allowed formats: PDF, DOCX, TXT, PNG, JPG, JPEG (max 10 MB).`;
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

    setUploading(true);
    for (const item of toUpload) {
      setStaged((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, status: 'uploading', progress: 25, error: '' } : s))
      );
      await new Promise((r) => setTimeout(r, 220));
      setStaged((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, progress: 70 } : s))
      );
      await new Promise((r) => setTimeout(r, 220));

      if (simulateFailure) {
        setStaged((prev) =>
          prev.map((s) =>
            s.id === item.id
              ? {
                  ...s,
                  status: 'failed',
                  progress: 0,
                  error: 'Upload failed (simulated preview state). Check connection or retry.',
                }
              : s
          )
        );
        notify.error('Upload Failed', `Could not upload ${item.name}. You can retry below.`);
        continue;
      }

      setStaged((prev) => prev.map((s) => (s.id === item.id ? { ...s, progress: 100 } : s)));
      await new Promise((r) => setTimeout(r, 150));

      const uploadedRecord = {
        id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        projectId: activeProject?.projectId || 'UNASSIGNED',
        name: item.name,
        kind: item.kind,
        category: item.category,
        size: item.size,
        description: item.description.trim() || 'Uploaded via Client workspace',
        uploadedAt: new Date().toISOString(),
        previewUrl: item.previewUrl,
        rawFile: item.file,
      };

      setFiles((prev) => [uploadedRecord, ...prev]);
      setStaged((prev) => prev.filter((s) => s.id !== item.id));
      appendActivity(`Uploaded ${item.name} (${formatSize(item.size)})`, 'files');
      notify.success('File Added (UI Preview)', `${item.name} added to your project workspace.`);
    }
    setUploading(false);
  };

  const handleDownload = (item) => {
    if (item.rawFile) {
      const url = URL.createObjectURL(item.rawFile);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    notify.info(
      'Backend Download Pending (Phase 2)',
      `GridFS download for ${item.name} will be connected once Client file APIs are implemented.`
    );
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    setFiles((prev) => prev.filter((f) => f.id !== deleteTarget.id));
    appendActivity(`Removed ${deleteTarget.name} from workspace`, 'files');
    notify.success('File Removed', `${deleteTarget.name} was removed from the workspace list.`);
    setDeleteTarget(null);
  };

  const visibleFiles = files.filter((f) => (filter === 'all' ? true : f.category === filter));

  return (
    <div className="space-y-6">
      {/* Phase 1 Clarity Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-[#163B70]">
        <div className="flex items-start gap-2.5">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-[#1E4F91]" />
          <p>
            Upload requirement documents (PDF, DOCX, TXT) or visual references (handwritten notes, workflow sketches, UI screenshots in PNG/JPG). <strong>Frontend UI Preview:</strong> MongoDB GridFS storage and Tesseract OCR extraction will be connected in Phase 2.
          </p>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#1E4F91]">
          <input
            type="checkbox"
            checked={simulateFailure}
            onChange={(e) => setSimulateFailure(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1E4F91]"
          />
          <span>Test upload failure state</span>
        </label>
      </div>

      {/* Drag-and-Drop Upload Area */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#172B4D]">Upload Documents &amp; Images</h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Attach requirement briefs, diagrams, screenshots, or handwritten sketches (up to 10 MB per file).
            </p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#163B70]"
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
              ? 'border-[#1E4F91] bg-blue-50/70'
              : 'border-slate-300 bg-[#F8FAFC] hover:border-[#3478C5] hover:bg-blue-50/30'
          }`}
        >
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#1E4F91] ring-1 ring-slate-200">
            <Icon name="upload" className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-[#172B4D]">
            Drag and drop files here, or click to browse
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Supported: PDF, DOCX, TXT, PNG, JPG, JPEG &bull; Multiple files allowed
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
          <div className="mt-5 space-y-3 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
                Selected Files ({staged.length}) — Add Context Before Uploading
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => runUpload()}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#163B70] disabled:opacity-60"
              >
                <Icon name={uploading ? 'loader' : 'upload'} className={`h-3.5 w-3.5 ${uploading ? 'animate-spin' : ''}`} />
                <span>{uploading ? 'Uploading...' : `Upload ${staged.length} File${staged.length > 1 ? 's' : ''}`}</span>
              </button>
            </div>

            <div className="space-y-3">
              {staged.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5"
                >
                  <div className="flex flex-wrap items-start gap-3">
                    {/* Thumbnail or File Icon */}
                    {item.previewUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewImage({ name: item.name, url: item.previewUrl, description: item.description })}
                        className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white"
                        title="Preview image"
                      >
                        <img src={item.previewUrl} alt={item.name} className="h-full w-full object-cover" />
                      </button>
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#1E4F91]">
                        <Icon name="file" className="h-5 w-5" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <p className="truncate text-sm font-semibold text-[#172B4D]">{item.name}</p>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              KIND_BADGE[item.kind] || KIND_BADGE.TXT
                            }`}
                          >
                            {item.kind}
                          </span>
                          <span className="text-xs text-[#64748B]">{formatSize(item.size)}</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {item.status === 'failed' && (
                            <button
                              type="button"
                              disabled={uploading}
                              onClick={() => runUpload([item.id])}
                              className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[#1E4F91] hover:bg-blue-100"
                            >
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={item.status === 'uploading'}
                            onClick={() => removeStaged(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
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
                        placeholder="Add short description or context (e.g., handwritten workflow sketch, screen mockup)..."
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-[#172B4D] placeholder-[#94A3B8] outline-none focus:border-[#1E4F91] focus:ring-2 focus:ring-[#1E4F91]/15"
                      />

                      {item.status === 'uploading' && (
                        <div>
                          <div className="mb-1 flex justify-between text-[11px] font-medium text-[#1E4F91]">
                            <span>Uploading...</span>
                            <span>{item.progress}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-[#1E4F91] transition-all duration-200"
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
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-sm font-bold text-[#172B4D]">Uploaded Files ({files.length})</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Documents and requirement images shared for {activeProject?.projectId}
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F4F6F9] p-1 text-xs">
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
                  filter === key ? 'bg-white text-[#1E4F91] shadow-sm' : 'text-[#64748B] hover:text-[#172B4D]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visibleFiles.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B]">
              <Icon name="file" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-[#172B4D]">No files in this view</p>
            <p className="mt-1 text-xs text-[#64748B]">
              Use the upload area above to add requirement documents or reference images.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleFiles.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-4 px-6 py-4 transition-colors hover:bg-[#F8FAFC]"
              >
                {item.previewUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewImage({
                        name: item.name,
                        url: item.previewUrl,
                        description: item.description,
                      })
                    }
                    className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white transition hover:border-[#1E4F91]"
                    title="Click to preview image"
                  >
                    <img src={item.previewUrl} alt={item.name} className="h-full w-full object-cover" />
                  </button>
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F6F9] text-[#1E4F91]">
                    <Icon name="file" className="h-5 w-5" />
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-[#172B4D]">{item.name}</p>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        KIND_BADGE[item.kind] || KIND_BADGE.TXT
                      }`}
                    >
                      {item.kind}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">{item.description}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {formatSize(item.size)} &bull; Uploaded {formatDate(item.uploadedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {item.previewUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          name: item.name,
                          url: item.previewUrl,
                          description: item.description,
                        })
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#1E4F91] hover:bg-blue-50"
                    >
                      <Icon name="eye" className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    title="Download file"
                    className="rounded-lg border border-slate-200 bg-white p-2 text-[#64748B] hover:bg-[#F4F6F9] hover:text-[#172B4D]"
                  >
                    <Icon name="download" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    title="Delete file"
                    className="rounded-lg border border-slate-200 bg-white p-2 text-[#64748B] hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <Icon name="trash" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/60 p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-[#172B4D]">{previewImage.name}</h3>
                {previewImage.description && (
                  <p className="mt-0.5 truncate text-xs text-[#64748B]">{previewImage.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close preview"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[70vh] items-center justify-center bg-[#F4F6F9] p-4">
              <img
                src={previewImage.url}
                alt={previewImage.name}
                className="max-h-[62vh] max-w-full rounded-lg border border-slate-200 bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/45 p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                <Icon name="trash" className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#172B4D]">Delete File?</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                  Are you sure you want to remove <strong>{deleteTarget.name}</strong> from your workspace?
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#64748B] hover:bg-[#F4F6F9]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="h-9 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700"
              >
                Delete File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
