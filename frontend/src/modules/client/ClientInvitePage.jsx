import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { activateClientInvitation, getClientInvitation } from '../../services/clientApi';
import {
  ConfirmPasswordStatus,
  evaluatePassword,
  PasswordInput,
  PasswordStrengthChecklist,
  PrimaryButton,
} from '../auth/PasswordFields';
import ClientAuthShell from './ClientAuthShell';
import { CLIENT_PREVIEW_INVITATION } from './clientFixtures';

const PREVIEW_STATES = [
  { id: 'valid', label: 'Valid Invite' },
  { id: 'existing_client', label: 'Existing Client' },
  { id: 'expired', label: 'Expired' },
  { id: 'invalid', label: 'Invalid' },
  { id: 'already_accepted', label: 'Already Accepted' },
  { id: 'loading', label: 'Loading' },
  { id: 'success', label: 'Activated' },
];

export default function ClientInvitePage({ previewMode = false }) {
  const { token } = useParams();
  const notify = useNotification();
  const navigate = useNavigate();

  const isDevPreview = previewMode && import.meta.env.DEV;
  const [viewState, setViewState] = useState(isDevPreview ? 'valid' : 'loading');
  const [invitation, setInvitation] = useState(isDevPreview ? CLIENT_PREVIEW_INVITATION : null);
  const [authenticatedAsInvitedClient, setAuthenticatedAsInvitedClient] = useState(false);
  const [existingPassword, setExistingPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [form, setForm] = useState({ password: '', confirmPassword: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isDevPreview) return undefined;
    let active = true;
    (async () => {
      setViewState('loading');
      try {
        const data = await getClientInvitation(token || '');
        if (!active) return;
        setInvitation(data.invitation);
        setAuthenticatedAsInvitedClient(Boolean(data.authenticatedAsInvitedClient));
        setViewState(data.state || 'valid');
      } catch (err) {
        if (!active) return;
        const responseData = err?.response?.data;
        if (responseData?.invitation) {
          setInvitation(responseData.invitation);
        }
        setStatusMessage(normalizeApiError(err).message);
        const serverState = responseData?.state;
        if (['expired', 'invalid', 'already_accepted'].includes(serverState)) {
          setViewState(serverState);
        } else {
          setViewState('invalid');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isDevPreview, token]);

  const activeInvitation = invitation || CLIENT_PREVIEW_INVITATION;
  const pwStatus = evaluatePassword(form.password);
  const clientLoginPath = isDevPreview ? '/dev/client-preview/login' : '/client/login';

  const validate = () => {
    const errors = {};
    if (!form.password) errors.password = 'Password is required.';
    else if (!pwStatus.maxBytes) errors.password = 'Password must not exceed 72 bytes.';
    else if (!pwStatus.isValid) errors.password = 'Password must satisfy all five requirements below.';

    if (!form.confirmPassword) errors.confirmPassword = 'Please confirm your password.';
    else if (form.confirmPassword !== form.password) errors.confirmPassword = 'Passwords do not match.';

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleActivate = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (!validate()) return;

    if (isDevPreview) {
      setSubmitting(true);
      setTimeout(() => {
        setSubmitting(false);
        setViewState('success');
        notify.success('Account Activated', 'Your Client account is ready. Please sign in to access your project.');
      }, 450);
      return;
    }

    setSubmitting(true);
    try {
      await activateClientInvitation(token, {
        password: form.password,
        confirmPassword: form.confirmPassword,
      });
      setViewState('success');
      notify.success('Account Activated', 'Your password has been set. Please sign in to the Client Portal.');
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Activation Failed', normalized.message);
      if (normalized.field) {
        setFieldErrors((prev) => ({ ...prev, [normalized.field]: normalized.message }));
      }
      if (normalized.code === 'INVITATION_EXPIRED') setViewState('expired');
      else if (normalized.code === 'INVITATION_ALREADY_ACCEPTED') setViewState('already_accepted');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptExisting = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    if (isDevPreview) {
      setSubmitting(true);
      setTimeout(() => {
        setSubmitting(false);
        notify.success(
          'Project Access Added',
          `Project ${activeInvitation.projectId} has been added to your existing Client account.`
        );
        navigate(clientLoginPath, { state: { email: activeInvitation.clientEmail } });
      }, 450);
      return;
    }

    if (!authenticatedAsInvitedClient && !existingPassword) {
      setFieldErrors({ password: 'Enter your existing Client password to verify your identity.' });
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    try {
      const payload = authenticatedAsInvitedClient ? {} : { password: existingPassword };
      const data = await activateClientInvitation(token, payload);
      notify.success('Project Access Added', data.message);
      if (authenticatedAsInvitedClient) {
        navigate('/client/dashboard/overview', { replace: true });
      } else {
        navigate(clientLoginPath, { state: { email: data.clientEmail || activeInvitation.clientEmail } });
      }
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Could Not Accept Invitation', normalized.message);
      if (normalized.field) {
        setFieldErrors((prev) => ({ ...prev, [normalized.field]: normalized.message }));
      }
      if (normalized.code === 'INVITATION_EXPIRED') setViewState('expired');
      else if (normalized.code === 'INVITATION_ALREADY_ACCEPTED') setViewState('already_accepted');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {/* Development-Only State Switcher Bar */}
      {isDevPreview && (
        <div className="border-b border-blue-200 bg-[#163B70] px-4 py-2 text-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-blue-100">
              DEV Preview &bull; Client Invitation UI States
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PREVIEW_STATES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setViewState(st.id);
                    setSubmitted(false);
                    setFieldErrors({});
                  }}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    viewState === st.id
                      ? 'bg-white text-[#163B70]'
                      : 'bg-white/10 text-blue-100 hover:bg-white/20'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {viewState === 'loading' && (
        <ClientAuthShell
          title="Validating Invitation"
          subtitle="Please wait while we verify your project invitation link."
          badge="Client Invitation"
        >
          <div className="flex flex-col items-center justify-center py-10 text-[#64748B]">
            <Icon name="loader" className="h-7 w-7 animate-spin text-[#1E4F91]" />
            <p className="mt-3 text-sm font-medium text-[#172B4D]">Checking invitation status...</p>
            <p className="mt-1 text-xs text-[#64748B]">Verifying project assignment and link validity.</p>
          </div>
        </ClientAuthShell>
      )}

      {viewState === 'invalid' && (
        <ClientAuthShell
          title="Invalid Invitation Link"
          subtitle="This Client invitation link is invalid or cannot be verified."
          badge="Client Invitation"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
              <div className="flex items-start gap-3">
                <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                <div>
                  <p className="text-sm font-semibold text-red-800">Invitation not found</p>
                  <p className="mt-1 text-xs leading-relaxed text-red-700">
                    {statusMessage ||
                      'The link may have been mistyped or revoked by your Project Manager. Please request a fresh invitation email from your Manager.'}
                  </p>
                </div>
              </div>
            </div>
            <PrimaryButton type="button" onClick={() => navigate(clientLoginPath)}>
              Go to Client Sign In
            </PrimaryButton>
          </div>
        </ClientAuthShell>
      )}

      {viewState === 'expired' && (
        <ClientAuthShell
          title="Invitation Link Expired"
          subtitle="For security, Client invitation links expire after a limited period."
          badge="Client Invitation"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4">
              <div className="flex items-start gap-3">
                <Icon name="clock" className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="text-sm font-semibold text-amber-900">This invitation has expired</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-800">
                    Please contact your Project Manager ({activeInvitation.managerName}) and ask them to use <strong>Resend Invitation</strong> to send you a new link.
                  </p>
                </div>
              </div>
            </div>
            <PrimaryButton type="button" onClick={() => navigate(clientLoginPath)}>
              Go to Client Sign In
            </PrimaryButton>
          </div>
        </ClientAuthShell>
      )}

      {viewState === 'already_accepted' && (
        <ClientAuthShell
          title="Invitation Already Accepted"
          subtitle="Your Client account has already been activated for this project."
          badge="Client Invitation"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
              <div className="flex items-start gap-3">
                <Icon name="checkCircle" className="mt-0.5 h-5 w-5 shrink-0 text-[#1E4F91]" />
                <div>
                  <p className="text-sm font-semibold text-[#172B4D]">Account already active</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                    This invitation for <strong>{activeInvitation.projectName}</strong> ({activeInvitation.projectId}) was already accepted. Sign in with your email and password to open your workspace.
                  </p>
                </div>
              </div>
            </div>
            <PrimaryButton
              type="button"
              onClick={() => navigate(clientLoginPath, { state: { email: activeInvitation.clientEmail } })}
            >
              Sign In to Client Portal
            </PrimaryButton>
          </div>
        </ClientAuthShell>
      )}

      {viewState === 'success' && (
        <ClientAuthShell
          title="Account Activated"
          subtitle="Your Client account is now active and linked to your assigned project."
          badge="Client Invitation"
        >
          <div className="space-y-5">
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                <Icon name="shieldCheck" className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-[#172B4D]">Welcome to {activeInvitation.projectName}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                You can now sign in to the Client Portal using <strong>{activeInvitation.clientEmail}</strong> and the password you just created.
              </p>
            </div>
            <PrimaryButton
              type="button"
              onClick={() => navigate(clientLoginPath, { state: { email: activeInvitation.clientEmail } })}
            >
              Continue to Client Sign In
            </PrimaryButton>
          </div>
        </ClientAuthShell>
      )}

      {viewState === 'existing_client' && (
        <ClientAuthShell
          title="New Project Invitation"
          subtitle={`${activeInvitation.managerName} invited your existing SpecPilot Client account to a new project.`}
          badge="Existing Client Account"
          footer={
            <Link
              to={clientLoginPath}
              state={{ email: activeInvitation.clientEmail }}
              className="font-semibold text-[#1E4F91] hover:text-[#163B70] hover:underline"
            >
              Sign in to Client Portal
            </Link>
          }
        >
          <form onSubmit={handleAcceptExisting} noValidate className="space-y-4">
            <ProjectAssignmentCard invitation={activeInvitation} />

            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-3 text-xs leading-relaxed text-[#163B70]">
              An active SpecPilot Client account already exists for <strong>{activeInvitation.clientEmail}</strong>.{' '}
              {authenticatedAsInvitedClient
                ? 'Your current Client session is verified. Confirm below to add this project to your workspace.'
                : 'Enter your existing Client password to verify your identity and link this project to your account.'}
            </div>

            {!authenticatedAsInvitedClient && (
              <PasswordInput
                id="existing-client-password"
                name="password"
                label="Existing Client password"
                placeholder="Enter your existing Client password"
                autoComplete="current-password"
                value={existingPassword}
                disabled={submitting}
                error={fieldErrors.password}
                onChange={(e) => {
                  setExistingPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((fe) => ({ ...fe, password: '' }));
                }}
              />
            )}

            <PrimaryButton
              type="submit"
              loading={submitting}
              loadingText="Verifying & accepting invitation..."
            >
              {authenticatedAsInvitedClient ? 'Accept Invitation & Open Workspace' : 'Verify & Accept Invitation'}
            </PrimaryButton>
          </form>
        </ClientAuthShell>
      )}

      {viewState === 'valid' && (
        <ClientAuthShell
          scrollableRight
          title="Activate Your Client Account"
          subtitle={`${activeInvitation.managerName} has invited you to collaborate on a SpecPilot project.`}
          badge="Client Invitation"
          footer={
            <>
              Already activated?{' '}
              <Link
                to={clientLoginPath}
                state={{ email: activeInvitation.clientEmail }}
                className="font-semibold text-[#1E4F91] hover:text-[#163B70] hover:underline"
              >
                Client Sign In
              </Link>
            </>
          }
        >
          <div className="space-y-4">
            <ProjectAssignmentCard invitation={activeInvitation} />

            {/* Pre-filled Read-Only Client Identity */}
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Client Name</p>
                <p className="mt-0.5 text-sm font-semibold text-[#172B4D]">{activeInvitation.clientName}</p>
              </div>
              <div className="min-w-0 sm:col-span-7">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Client Email</p>
                <p className="mt-0.5 break-all text-sm font-medium text-[#172B4D]">{activeInvitation.clientEmail}</p>
              </div>
            </div>

            <form onSubmit={handleActivate} noValidate className="space-y-3.5">
              <div>
                <PasswordInput
                  id="client-invite-password"
                  name="password"
                  label="Create password"
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  value={form.password}
                  disabled={submitting}
                  error={fieldErrors.password}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, password: e.target.value }));
                    if (fieldErrors.password) setFieldErrors((fe) => ({ ...fe, password: '' }));
                  }}
                />
                <PasswordStrengthChecklist password={form.password} showInvalid={submitted} />
              </div>

              <div>
                <PasswordInput
                  id="client-invite-confirm"
                  name="confirmPassword"
                  label="Confirm password"
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  disabled={submitting}
                  error={fieldErrors.confirmPassword}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, confirmPassword: e.target.value }));
                    if (fieldErrors.confirmPassword) setFieldErrors((fe) => ({ ...fe, confirmPassword: '' }));
                  }}
                />
                {!fieldErrors.confirmPassword && (
                  <ConfirmPasswordStatus
                    password={form.password}
                    confirmPassword={form.confirmPassword}
                    submitted={submitted}
                  />
                )}
              </div>

              <div className="pt-1">
                <PrimaryButton type="submit" loading={submitting} loadingText="Activating account...">
                  Activate Account
                </PrimaryButton>
              </div>
            </form>
          </div>
        </ClientAuthShell>
      )}
    </div>
  );
}

function ProjectAssignmentCard({ invitation }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(23,43,77,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
          Assigned Project
        </span>
        <span className="rounded bg-[#F4F6F9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E4F91] ring-1 ring-slate-200">
          {invitation.projectId}
        </span>
      </div>
      <p className="mt-1.5 text-sm font-bold text-[#172B4D]">{invitation.projectName}</p>
      <p className="mt-1 text-xs leading-relaxed text-[#64748B]">{invitation.projectDescription}</p>
    </div>
  );
}
