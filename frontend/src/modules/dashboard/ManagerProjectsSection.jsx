import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import {
  createProjectAndInvite,
  listProjects,
  resendProjectInvitation,
} from '../../services/projectsApi';
import { FormInput, PrimaryButton } from '../auth/PasswordFields';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INVITE_STATUS_STYLES = {
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Resent: 'bg-blue-50 text-[#1E4F91] border-blue-200',
  Expired: 'bg-red-50 text-red-700 border-red-200',
  Revoked: 'bg-slate-100 text-slate-600 border-slate-200',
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

export default function ManagerProjectsSection() {
  const notify = useNotification();
  const [projects, setProjects] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendingId, setResendingId] = useState(null);
  const [inviteUrlMap, setInviteUrlMap] = useState({});
  const [form, setForm] = useState({
    name: '',
    description: '',
    clientName: '',
    clientEmail: '',
  });
  const [errors, setErrors] = useState({});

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
      const normalized = normalizeApiError(err);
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
      notify.error('Resend Failed', normalizeApiError(err).message);
    } finally {
      setResendingId(null);
    }
  };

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
                    </div>
                    <h4 className="mt-2 text-base font-bold text-[#172B4D]">{p.name}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B]">{p.description}</p>
                  </div>

                  {!isAccepted && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(p)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#172B4D] transition-colors hover:bg-[#F4F6F9]"
                      >
                        <Icon name="copy" className="h-3.5 w-3.5 text-[#1E4F91]" />
                        <span>Copy Invite Link</span>
                      </button>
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
                        <span>{resendingId === p.projectId ? 'Sending...' : 'Resend Invitation'}</span>
                      </button>
                    </div>
                  )}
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
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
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

            <form onSubmit={handleCreate} noValidate className="space-y-4 px-6 py-5">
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
    </div>
  );
}
