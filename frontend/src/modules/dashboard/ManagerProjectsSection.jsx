import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import {
  createProjectAndInvite,
  downloadProjectFile,
  fetchProjectFilePreviewBlob,
  getProjectFileExtraction,
  listProjectFiles,
  listProjects,
  resendProjectInvitation,
  retryProjectFileProcessing,
  revokeProjectInvitation,
} from '../../services/projectsApi';
import { FormInput, PrimaryButton } from '../auth/PasswordFields';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ACTIVE_STATUSES = ['Queued', 'Extracting', 'OCR Processing', 'Processing'];
const BROWSER_PREVIEW_EXTS = ['.png', '.jpg', '.jpeg', '.bmp'];

const INVITE_STATUS_STYLES = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Resent: 'bg-blue-50 text-[#1E4F91] border-blue-200',
  Expired: 'bg-red-50 text-red-700 border-red-200',
  Revoked: 'bg-slate-100 text-slate-600 border-slate-200',
};

const PROCESSING_STYLES = {
  Uploaded: 'bg-slate-100 text-[#172B4D] border-slate-200',
  Queued: 'bg-amber-50 text-amber-700 border-amber-200',
  Extracting: 'bg-blue-50 text-[#1E4F91] border-blue-200',
  'OCR Processing': 'bg-blue-50 text-[#1E4F91] border-blue-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Review': 'bg-amber-50 text-amber-800 border-amber-300',
  Failed: 'bg-red-50 text-red-700 border-red-200',
};

const METHOD_LABELS = {
  native_pdf: 'Native PDF Extraction',
  ocr_pdf: 'Scanned PDF OCR',
  mixed_pdf_ocr: 'Mixed Digital + OCR PDF',
  word_docx: 'Word (.docx) Parser',
  word_docx_with_ocr: 'Word (.docx) + Embedded Image OCR',
  excel_xlsx: 'Excel (.xlsx) Structured Parser',
  excel_xls: 'Legacy Excel (.xls) Parser',
  plain_text: 'Plain Text Extractor',
  csv_table: 'CSV Structured Extractor',
  ocr_image: 'Image OCR (Tesseract)',
};

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

export default function ManagerProjectsSection({ onOpenRequirements } = {}) {
  const notify = useNotification();
  const [projects, setProjects] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendingId, setResendingId] = useState(null);
  const [revokingId, setRevokingId] = useState(null);
  const [inviteUrlMap, setInviteUrlMap] = useState({});
  const [form, setForm] = useState({
    name: '',
    description: '',
    clientName: '',
    clientEmail: '',
  });
  const [errors, setErrors] = useState({});

  // Submitted Files Modal State
  const [filesModalProject, setFilesModalProject] = useState(null);
  const [projectFiles, setProjectFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [retryingFileId, setRetryingFileId] = useState(null);

  // Extracted Text & Source Comparison Modal State (Manager Only)
  const [extractionModal, setExtractionModal] = useState(null); // { file, extraction, job, sourceImageUrl }
  const [loadingExtraction, setLoadingExtraction] = useState(false);
  const [textViewMode, setTextViewMode] = useState('cleaned'); // cleaned | raw
  const [selectedSectionIdx, setSelectedSectionIdx] = useState(-1); // -1 = full document

  const previewUrlsRef = useRef([]);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    if (!previewImage && !extractionModal && !filesModalProject && !modalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (previewImage) setPreviewImage(null);
      else if (extractionModal) setExtractionModal(null);
      else if (filesModalProject) setFilesModalProject(null);
      else if (modalOpen && !submitting) setModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage, extractionModal, filesModalProject, modalOpen, submitting]);

  const loadProjects = useCallback(async () => {
    try {
      const data = await listProjects();
      setProjects(data.projects || []);
    } catch (err) {
      notify.error('Could Not Load Projects', normalizeApiError(err).message);
    } finally {
      setLoadingList(false);
    }
  }, [notify]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // Poll open Submitted Files modal while any file is actively extracting/OCR-ing
  useEffect(() => {
    if (!filesModalProject) return undefined;
    const hasActive = projectFiles.some((f) => ACTIVE_STATUSES.includes(f.processingStatus));
    if (!hasActive) return undefined;

    const timer = setInterval(async () => {
      try {
        const data = await listProjectFiles(filesModalProject.projectId);
        if (Array.isArray(data?.files)) {
          setProjectFiles(data.files);
        }
      } catch {
        // Retry silently on next tick
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [filesModalProject, projectFiles]);

  const validate = () => {
    const next = {};
    if (!form.name.trim()) next.name = 'Project name is required.';
    else if (form.name.trim().length < 2) next.name = 'Project name must be at least 2 characters.';

    if (!form.description.trim()) next.description = 'Please enter a short description of the client problem or business.';
    else if (form.description.trim().length < 5) next.description = 'Project description must be at least 5 characters.';

    if (!form.clientName.trim()) next.clientName = 'Client name is required.';
    else if (form.clientName.trim().length < 2) next.clientName = 'Client name must be at least 2 characters.';

    if (!form.clientEmail.trim()) next.clientEmail = 'Client email address is required.';
    else if (!EMAIL_REGEX.test(form.clientEmail.trim())) next.clientEmail = 'Please enter a valid client email address.';

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    try {
      const data = await createProjectAndInvite({
        name: form.name.trim(),
        description: form.description.trim(),
        clientName: form.clientName.trim(),
        clientEmail: form.clientEmail.trim(),
      });

      const created = data.project;
      if (created?.inviteUrl) {
        setInviteUrlMap((prev) => ({ ...prev, [created.projectId]: created.inviteUrl }));
      }
      setProjects((prev) => [created, ...prev]);
      setForm({ name: '', description: '', clientName: '', clientEmail: '' });
      setErrors({});
      setModalOpen(false);
      notify.success(
        'Project Created & Invitation Sent',
        `Invitation email sent via Nodemailer to ${created.clientEmail} for ${created.projectId}.`
      );
    } catch (err) {
      const responseData = err?.response?.data;
      const normalized = normalizeApiError(err);

      if (responseData?.projectCreated && responseData?.project) {
        const created = responseData.project;
        if (created.inviteUrl) {
          setInviteUrlMap((prev) => ({ ...prev, [created.projectId]: created.inviteUrl }));
        }
        setProjects((prev) => [created, ...prev]);
        setForm({ name: '', description: '', clientName: '', clientEmail: '' });
        setErrors({});
        setModalOpen(false);
        notify.warning('Email Delivery Failed', normalized.message);
        return;
      }

      notify.error('Could Not Create Project', normalized.message);
      if (normalized.field) {
        setErrors((prev) => ({ ...prev, [normalized.field]: normalized.message }));
      }
      if (normalized.errors.length > 0) {
        const mapped = {};
        normalized.errors.forEach((item) => {
          if (item.field) mapped[item.field] = item.message;
        });
        setErrors((prev) => ({ ...prev, ...mapped }));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyLink = async (project) => {
    const link = inviteUrlMap[project.projectId] || project.inviteUrl;
    if (!link) {
      notify.info(
        'Resend to Generate New Link',
        'For security, invitation tokens are stored hashed in MongoDB. Click Resend Invitation to generate and copy a fresh link.'
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      notify.success('Invitation Link Copied', `Copied secure invite link for ${project.projectId}.`);
    } catch {
      notify.info('Invitation Link Ready', link);
    }
  };

  const handleResend = async (project) => {
    setResendingId(project.projectId);
    try {
      const data = await resendProjectInvitation(project.projectId);
      const updated = data.project;
      if (updated?.inviteUrl) {
        setInviteUrlMap((prev) => ({ ...prev, [updated.projectId]: updated.inviteUrl }));
      }
      setProjects((prev) =>
        prev.map((p) => (p.projectId === project.projectId ? updated : p))
      );
      notify.success(
        'Invitation Resent',
        `A fresh invitation email has been sent to ${updated.clientEmail}.`
      );
    } catch (err) {
      const responseData = err?.response?.data;
      if (responseData?.project) {
        setProjects((prev) =>
          prev.map((p) => (p.projectId === project.projectId ? responseData.project : p))
        );
      }
      notify.error('Resend Failed', normalizeApiError(err).message);
    } finally {
      setResendingId(null);
    }
  };

  const handleRevoke = async (project) => {
    setRevokingId(project.projectId);
    try {
      const data = await revokeProjectInvitation(project.projectId);
      if (data.project) {
        setProjects((prev) =>
          prev.map((p) => (p.projectId === project.projectId ? data.project : p))
        );
      }
      setInviteUrlMap((prev) => {
        const next = { ...prev };
        delete next[project.projectId];
        return next;
      });
      notify.info('Invitation Revoked', data.message);
    } catch (err) {
      notify.error('Revoke Failed', normalizeApiError(err).message);
    } finally {
      setRevokingId(null);
    }
  };

  const openProjectFiles = async (project) => {
    setFilesModalProject(project);
    setProjectFiles([]);
    setLoadingFiles(true);
    try {
      const data = await listProjectFiles(project.projectId);
      setProjectFiles(data.files || []);
    } catch (err) {
      notify.error('Could Not Load Files', normalizeApiError(err).message);
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleManagerPreview = async (file) => {
    if (!filesModalProject) return;
    try {
      const blob = await fetchProjectFilePreviewBlob(filesModalProject.projectId, file.id);
      const url = URL.createObjectURL(blob);
      previewUrlsRef.current.push(url);
      setPreviewImage({
        name: file.name,
        description: file.description,
        url,
      });
    } catch (err) {
      notify.error('Preview Unavailable', normalizeApiError(err).message);
    }
  };

  const handleManagerDownload = async (file) => {
    const projectCode = filesModalProject?.projectId || extractionModal?.file?.projectId;
    if (!projectCode) return;
    setDownloadingId(file.id);
    try {
      await downloadProjectFile(projectCode, file.id, file.name);
      notify.success('Download Started', `Downloading ${file.name}.`);
    } catch (err) {
      notify.error('Download Failed', normalizeApiError(err).message);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleManagerRetry = async (file) => {
    if (!filesModalProject) return;
    setRetryingFileId(file.id);
    try {
      const data = await retryProjectFileProcessing(filesModalProject.projectId, file.id);
      setProjectFiles((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? { ...f, processingStatus: data.processingStatus || 'Queued', processingError: '' }
            : f
        )
      );
      notify.info('Extraction Re-Queued', data.message);
    } catch (err) {
      notify.error('Retry Failed', normalizeApiError(err).message);
    } finally {
      setRetryingFileId(null);
    }
  };

  const handleViewExtractedText = async (file) => {
    if (!filesModalProject) return;
    setLoadingExtraction(true);
    setTextViewMode('cleaned');
    setSelectedSectionIdx(-1);
    setExtractionModal({ file, extraction: null, job: null, sourceImageUrl: null });

    try {
      const data = await getProjectFileExtraction(filesModalProject.projectId, file.id);
      let sourceImageUrl = null;
      if (
        file.category === 'image' &&
        BROWSER_PREVIEW_EXTS.includes((file.extension || '').toLowerCase())
      ) {
        try {
          const blob = await fetchProjectFilePreviewBlob(filesModalProject.projectId, file.id);
          sourceImageUrl = URL.createObjectURL(blob);
          previewUrlsRef.current.push(sourceImageUrl);
        } catch {
          // Optional comparison preview
        }
      }
      setExtractionModal({
        file: data.file || file,
        extraction: data.extraction,
        job: data.job,
        sourceImageUrl,
      });
    } catch (err) {
      notify.error('Could Not Load Extracted Text', normalizeApiError(err).message);
      setExtractionModal(null);
    } finally {
      setLoadingExtraction(false);
    }
  };

  const displayedExtractedText = (() => {
    const ext = extractionModal?.extraction;
    if (!ext) return '';
    if (selectedSectionIdx >= 0 && Array.isArray(ext.sections) && ext.sections[selectedSectionIdx]) {
      const sec = ext.sections[selectedSectionIdx];
      return textViewMode === 'raw' ? sec.rawText : sec.cleanedText;
    }
    return textViewMode === 'raw' ? ext.rawText : ext.cleanedText;
  })();

  return (
    <div className="space-y-5">
      {/* Header Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-sm">
        <div>
          <h3 className="text-sm font-bold text-[#172B4D]">Client Onboarding &amp; Projects</h3>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Create a project, generate a unique Project ID, and send a secure Client invitation email via Nodemailer.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#163B70]"
        >
          <Icon name="plus" className="h-4 w-4" />
          <span>Create Project</span>
        </button>
      </div>

      {/* Projects List or Empty / Loading State */}
      {loadingList ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-12 text-[#64748B] shadow-sm">
          <Icon name="loader" className="h-5 w-5 animate-spin text-[#1E4F91]" />
          <p className="mt-2.5 text-xs font-medium">Loading projects...</p>
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
          <div className="mx-auto mb-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-[#F4F6F9] text-[#1E4F91]">
            <Icon name="folder" className="h-5 w-5" />
          </div>
          <h4 className="text-sm font-bold text-[#172B4D]">No projects created yet</h4>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
            Create your first project to invite a Client by email. Clients cannot register publicly and activate their account through the received URL.
          </p>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#163B70]"
            >
              <Icon name="plus" className="h-4 w-4" />
              <span>Create Project</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {projects.map((p) => {
            const isAccepted = p.invitationStatus === 'Accepted';
            const isRevoked = p.invitationStatus === 'Revoked';
            const emailFailed = p.emailDeliveryStatus === 'failed';
            return (
              <div
                key={p.projectId}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#F4F6F9] px-2 py-0.5 font-mono text-xs font-semibold text-[#1E4F91] ring-1 ring-slate-200">
                        {p.projectId}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          INVITE_STATUS_STYLES[p.invitationStatus] || INVITE_STATUS_STYLES.Pending
                        }`}
                      >
                        Invitation: {p.invitationStatus}
                      </span>
                      {emailFailed && !isAccepted && (
                        <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                          Email Delivery Failed
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-semibold text-[#172B4D]">
                        <Icon name="file" className="h-3 w-3 text-[#1E4F91]" />
                        {p.filesCount || 0} file{(p.filesCount || 0) === 1 ? '' : 's'}
                      </span>
                    </div>
                    <h4 className="mt-2 text-base font-bold text-[#172B4D]">{p.name}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B]">{p.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {typeof onOpenRequirements === 'function' && (
                      <button
                        type="button"
                        onClick={() => onOpenRequirements(p.projectId)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1E4F91]/30 bg-blue-50/70 px-3 text-xs font-semibold text-[#1E4F91] transition-colors hover:bg-blue-100/70"
                      >
                        <Icon name="review" className="h-3.5 w-3.5" />
                        <span>Review Requirements</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openProjectFiles(p)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#172B4D] transition-colors hover:bg-[#F4F6F9]"
                    >
                      <Icon name="folder" className="h-3.5 w-3.5 text-[#1E4F91]" />
                      <span>Submitted Files ({p.filesCount || 0})</span>
                    </button>

                    {!isAccepted && (
                      <>
                        {!isRevoked && (
                          <button
                            type="button"
                            onClick={() => handleCopyLink(p)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#172B4D] transition-colors hover:bg-[#F4F6F9]"
                          >
                            <Icon name="copy" className="h-3.5 w-3.5 text-[#1E4F91]" />
                            <span>Copy Invite Link</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={resendingId === p.projectId}
                          onClick={() => handleResend(p)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1E4F91]/25 bg-blue-50/70 px-3 text-xs font-semibold text-[#1E4F91] transition-colors hover:bg-blue-100/70 disabled:opacity-60"
                        >
                          <Icon
                            name={resendingId === p.projectId ? 'loader' : 'refresh'}
                            className={`h-3.5 w-3.5 ${resendingId === p.projectId ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {resendingId === p.projectId
                              ? 'Sending...'
                              : emailFailed
                              ? 'Retry Email'
                              : 'Resend Invitation'}
                          </span>
                        </button>
                        {!isRevoked && (
                          <button
                            type="button"
                            disabled={revokingId === p.projectId}
                            onClick={() => handleRevoke(p)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#64748B] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-60"
                          >
                            <span>{revokingId === p.projectId ? 'Revoking...' : 'Revoke'}</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-[#64748B]">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="user" className="h-3.5 w-3.5 text-slate-400" />
                      <strong className="font-semibold text-[#172B4D]">{p.clientName}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="mail" className="h-3.5 w-3.5 text-slate-400" />
                      <span>{p.clientEmail}</span>
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">Created {formatDateTime(p.createdAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Project & Invite Client Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/45 p-4"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-project-modal-title"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 id="create-project-modal-title" className="text-base font-bold text-[#172B4D]">
                  Create Project &amp; Invite Client
                </h3>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Creates the project in MongoDB Atlas and sends a secure invitation email to the Client.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} noValidate className="space-y-4 overflow-y-auto px-6 py-5">
              <FormInput
                id="proj-name"
                name="name"
                type="text"
                label="Project name"
                icon="folder"
                placeholder="e.g. Campus Inventory & Billing Portal"
                value={form.name}
                disabled={submitting}
                error={errors.name}
                onChange={(e) => {
                  setForm((f) => ({ ...f, name: e.target.value }));
                  if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                }}
              />

              <div>
                <label htmlFor="proj-desc" className="mb-1.5 block text-xs font-semibold text-[#172B4D]">
                  Project description
                </label>
                <textarea
                  id="proj-desc"
                  name="description"
                  rows={3}
                  disabled={submitting}
                  placeholder="Briefly describe the Client's business context or problem to be solved..."
                  value={form.description}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, description: e.target.value }));
                    if (errors.description) setErrors((prev) => ({ ...prev, description: '' }));
                  }}
                  className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-[#172B4D] placeholder-[#94A3B8] outline-none transition ${
                    errors.description
                      ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-100'
                      : 'border-slate-300 focus:border-[#1E4F91] focus:ring-2 focus:ring-[#1E4F91]/15'
                  }`}
                />
                {errors.description && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
                    <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
                    <span>{errors.description}</span>
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormInput
                  id="proj-client-name"
                  name="clientName"
                  type="text"
                  label="Client name"
                  icon="user"
                  placeholder="e.g. Ayesha Khan"
                  value={form.clientName}
                  disabled={submitting}
                  error={errors.clientName}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, clientName: e.target.value }));
                    if (errors.clientName) setErrors((prev) => ({ ...prev, clientName: '' }));
                  }}
                />

                <FormInput
                  id="proj-client-email"
                  name="clientEmail"
                  type="email"
                  label="Client email"
                  icon="mail"
                  placeholder="client@company.com"
                  value={form.clientEmail}
                  disabled={submitting}
                  error={errors.clientEmail}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, clientEmail: e.target.value }));
                    if (errors.clientEmail) setErrors((prev) => ({ ...prev, clientEmail: '' }));
                  }}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-[#64748B] transition-colors hover:bg-[#F4F6F9] hover:text-[#172B4D]"
                >
                  Cancel
                </button>
                <div className="min-w-[215px]">
                  <PrimaryButton
                    type="submit"
                    loading={submitting}
                    loadingText="Creating & sending email..."
                  >
                    Create Project &amp; Invite Client
                  </PrimaryButton>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manager View: Client-Submitted Files & Extraction Status Modal */}
      {filesModalProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/45 p-4"
          onClick={() => setFilesModalProject(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#F4F6F9] px-2 py-0.5 font-mono text-xs font-semibold text-[#1E4F91] ring-1 ring-slate-200">
                    {filesModalProject.projectId}
                  </span>
                  <h3 className="text-sm font-bold text-[#172B4D]">Submitted Documents &amp; Extracted Text</h3>
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">{filesModalProject.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setFilesModalProject(null)}
                aria-label="Close files dialog"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {loadingFiles ? (
                <div className="flex flex-col items-center justify-center py-12 text-[#64748B]">
                  <Icon name="loader" className="h-5 w-5 animate-spin text-[#1E4F91]" />
                  <p className="mt-2 text-xs">Loading submitted files from GridFS...</p>
                </div>
              ) : projectFiles.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B]">
                    <Icon name="file" className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-[#172B4D]">No files submitted yet</p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Documents, spreadsheets, and images uploaded by your Client will appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {projectFiles.map((file) => {
                    const statusLabel = file.processingStatus || 'Uploaded';
                    const isRunning = ACTIVE_STATUSES.includes(statusLabel);
                    const hasExtracted = statusLabel === 'Completed' || statusLabel === 'Needs Review';
                    const canRetry = statusLabel === 'Failed' || statusLabel === 'Needs Review' || statusLabel === 'Uploaded';
                    const canPreviewImage =
                      file.category === 'image' &&
                      BROWSER_PREVIEW_EXTS.includes((file.extension || '').toLowerCase());

                    return (
                      <div key={file.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-[#172B4D]">{file.name}</p>
                            <span className="rounded border border-slate-200 bg-[#F4F6F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#1E4F91]">
                              {file.kind}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                PROCESSING_STYLES[statusLabel] || PROCESSING_STYLES.Uploaded
                              }`}
                            >
                              {isRunning && <Icon name="loader" className="h-2.5 w-2.5 animate-spin" />}
                              {statusLabel}
                            </span>
                            {typeof file.ocrConfidence === 'number' && (
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  file.needsReview
                                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                                    : 'border-slate-200 bg-slate-50 text-[#172B4D]'
                                }`}
                              >
                                OCR: {Math.round(file.ocrConfidence)}%
                              </span>
                            )}
                          </div>
                          {file.description && (
                            <p className="mt-0.5 text-xs text-[#64748B]">{file.description}</p>
                          )}
                          {statusLabel === 'Failed' && file.processingError && (
                            <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600">
                              <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
                              <span>{file.processingError}</span>
                            </p>
                          )}
                          <p className="mt-1 text-[11px] text-slate-400">
                            {formatSize(file.size)}
                            {file.extractionMethod ? ` · ${METHOD_LABELS[file.extractionMethod] || file.extractionMethod}` : ''}{' '}
                            &bull; Uploaded by {file.uploadedBy?.name || 'Client'} &bull; {formatDateTime(file.uploadedAt)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {hasExtracted && (
                            <button
                              type="button"
                              onClick={() => handleViewExtractedText(file)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1E4F91] px-2.5 text-xs font-semibold text-white hover:bg-[#163B70]"
                            >
                              <Icon name="file" className="h-3.5 w-3.5" />
                              <span>Extracted Text</span>
                            </button>
                          )}
                          {canRetry && (
                            <button
                              type="button"
                              disabled={retryingFileId === file.id}
                              onClick={() => handleManagerRetry(file)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-[#1E4F91] hover:bg-blue-100 disabled:opacity-50"
                            >
                              <Icon
                                name={retryingFileId === file.id ? 'loader' : 'refresh'}
                                className={`h-3.5 w-3.5 ${retryingFileId === file.id ? 'animate-spin' : ''}`}
                              />
                              <span>Retry</span>
                            </button>
                          )}
                          {canPreviewImage && (
                            <button
                              type="button"
                              onClick={() => handleManagerPreview(file)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#1E4F91] hover:bg-blue-50"
                            >
                              <Icon name="eye" className="h-3.5 w-3.5" />
                              <span>Preview</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={downloadingId === file.id}
                            onClick={() => handleManagerDownload(file)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#172B4D] hover:bg-[#F4F6F9] disabled:opacity-50"
                          >
                            <Icon
                              name={downloadingId === file.id ? 'loader' : 'download'}
                              className={`h-3.5 w-3.5 ${downloadingId === file.id ? 'animate-spin' : ''}`}
                            />
                            <span>Download</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manager Extracted Text & Source Comparison Modal */}
      {extractionModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#172B4D]/65 p-4"
          onClick={() => setExtractionModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-bold text-[#172B4D]">
                    Extracted Content — {extractionModal.file?.name}
                  </h3>
                  {extractionModal.extraction?.processingStatus && (
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        PROCESSING_STYLES[extractionModal.extraction.processingStatus] || PROCESSING_STYLES.Completed
                      }`}
                    >
                      {extractionModal.extraction.processingStatus}
                    </span>
                  )}
                  {typeof extractionModal.extraction?.ocrConfidence === 'number' && (
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        extractionModal.extraction.needsReview
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-[#F4F6F9] text-[#172B4D]'
                      }`}
                    >
                      OCR Confidence: {extractionModal.extraction.ocrConfidence}%
                    </span>
                  )}
                </div>
                {extractionModal.extraction && (
                  <p className="mt-1 text-xs text-[#64748B]">
                    {METHOD_LABELS[extractionModal.extraction.extractionMethod] ||
                      extractionModal.extraction.extractionMethod}{' '}
                    &bull; {extractionModal.extraction.pageCount || 1} section(s) &bull; Processed in{' '}
                    {extractionModal.extraction.processingDurationMs || 0} ms
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleManagerDownload(extractionModal.file)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#172B4D] hover:bg-[#F4F6F9]"
                >
                  <Icon name="download" className="h-3.5 w-3.5" />
                  <span>Original File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExtractionModal(null)}
                  aria-label="Close extracted text viewer"
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
                >
                  <Icon name="x" className="h-4 w-4" />
                </button>
              </div>
            </div>

            {loadingExtraction ? (
              <div className="flex flex-col items-center justify-center py-16 text-[#64748B]">
                <Icon name="loader" className="h-6 w-6 animate-spin text-[#1E4F91]" />
                <p className="mt-2 text-xs font-medium">Loading extracted text &amp; source references...</p>
              </div>
            ) : !extractionModal.extraction ? (
              <div className="px-6 py-12 text-center text-xs text-[#64748B]">
                No extracted text is available for this document yet.
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {/* Low-Confidence / Extraction Warnings Banner */}
                {extractionModal.extraction.warnings?.length > 0 && (
                  <div className="border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs text-amber-900">
                    <div className="flex items-start gap-2">
                      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <p className="font-semibold">Review Notices:</p>
                        <ul className="mt-0.5 list-disc pl-4">
                          {extractionModal.extraction.warnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {/* Controls Row: Cleaned vs Raw + Source Reference Filter */}
                <div className="flex flex-col gap-2 border-b border-slate-100 bg-[#F8FAFC] px-6 py-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex max-h-24 flex-1 flex-wrap items-center gap-1.5 overflow-y-auto pr-1">
                    <button
                      type="button"
                      onClick={() => setSelectedSectionIdx(-1)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        selectedSectionIdx === -1
                          ? 'border-[#1E4F91] bg-[#1E4F91] text-white'
                          : 'border-slate-200 bg-white text-[#64748B] hover:text-[#172B4D]'
                      }`}
                    >
                      All Sections ({extractionModal.extraction.sections?.length || 1})
                    </button>
                    {(extractionModal.extraction.sections || []).map((sec, idx) => (
                      <button
                        key={sec.id || idx}
                        type="button"
                        onClick={() => setSelectedSectionIdx(idx)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          selectedSectionIdx === idx
                            ? 'border-[#1E4F91] bg-[#1E4F91] text-white'
                            : sec.lowConfidence
                            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-slate-200 bg-white text-[#64748B] hover:text-[#172B4D]'
                        }`}
                      >
                        <span>{sec.sourceRef || `Section ${idx + 1}`}</span>
                        {typeof sec.ocrConfidence === 'number' && (
                          <span className="opacity-80">({Math.round(sec.ocrConfidence)}%)</span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="flex shrink-0 items-center gap-1 self-start rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTextViewMode('cleaned')}
                      className={`rounded px-2.5 py-1 font-semibold ${
                        textViewMode === 'cleaned'
                          ? 'bg-[#1E4F91] text-white'
                          : 'text-[#64748B] hover:text-[#172B4D]'
                      }`}
                    >
                      Cleaned (NLP-Ready)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextViewMode('raw')}
                      className={`rounded px-2.5 py-1 font-semibold ${
                        textViewMode === 'raw'
                          ? 'bg-[#1E4F91] text-white'
                          : 'text-[#64748B] hover:text-[#172B4D]'
                      }`}
                    >
                      Raw Extracted
                    </button>
                  </div>
                </div>

                {/* Body: Side-by-Side Original Image Comparison (if image) + Extracted Text */}
                <div
                  className={`grid min-h-0 flex-1 overflow-y-auto ${
                    extractionModal.sourceImageUrl ? 'lg:grid-cols-12' : ''
                  }`}
                >
                  {extractionModal.sourceImageUrl && (
                    <div className="flex flex-col border-b border-slate-200 bg-[#F4F6F9] p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                        Original Source Image
                      </p>
                      <div className="flex flex-1 items-center justify-center">
                        <img
                          src={extractionModal.sourceImageUrl}
                          alt={extractionModal.file?.name}
                          className="max-h-[48vh] max-w-full rounded-lg border border-slate-200 bg-white object-contain"
                        />
                      </div>
                    </div>
                  )}

                  <div
                    className={`flex min-h-0 flex-col p-5 ${
                      extractionModal.sourceImageUrl ? 'lg:col-span-7' : ''
                    }`}
                  >
                    <pre className="min-h-[320px] max-h-[58vh] flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#172B4D]">
                      {displayedExtractedText || '(No text content in this section)'}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manager Image Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#172B4D]/65 p-4"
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
    </div>
  );
}
