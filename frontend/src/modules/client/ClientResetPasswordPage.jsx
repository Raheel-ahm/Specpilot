import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { checkClientResetSession, clientResetPassword } from '../../services/clientApi';
import {
  ConfirmPasswordStatus,
  evaluatePassword,
  PasswordInput,
  PasswordStrengthChecklist,
  PrimaryButton,
} from '../auth/PasswordFields';
import ClientAuthShell from './ClientAuthShell';

export default function ClientResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const notify = useNotification();

  const [checking, setChecking] = useState(true);
  const [sessionValid, setSessionValid] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState(location.state?.maskedEmail || '');
  const [form, setForm] = useState({ newPassword: '', confirmPassword: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await checkClientResetSession();
        if (!active) return;
        setSessionValid(true);
        if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
      } catch {
        if (!active) return;
        setSessionValid(false);
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const pwStatus = evaluatePassword(form.newPassword);

  const validate = () => {
    const errors = {};
    if (!form.newPassword) errors.newPassword = 'New password is required.';
    else if (!pwStatus.maxBytes) errors.newPassword = 'Password must not exceed 72 bytes.';
    else if (!pwStatus.isValid) errors.newPassword = 'Password must satisfy all five requirements below.';

    if (!form.confirmPassword) errors.confirmPassword = 'Please confirm your new password.';
    else if (form.confirmPassword !== form.newPassword) errors.confirmPassword = 'Passwords do not match.';

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (!validate()) return;

    setSaving(true);
    try {
      await clientResetPassword({
        newPassword: form.newPassword,
        confirmPassword: form.confirmPassword,
      });
      setDone(true);
      notify.success('Password Updated', 'Your Client password has been reset successfully.');
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Reset Failed', normalized.message);
      if (normalized.code === 'INVALID_RESET_SESSION') {
        setSessionValid(false);
      }
      if (normalized.field) {
        setFieldErrors((prev) => ({ ...prev, [normalized.field]: normalized.message }));
      }
    } finally {
      setSaving(false);
    }
  };

  if (checking) {
    return (
      <ClientAuthShell title="Verifying Reset Session" subtitle="Please wait a moment..." badge="Client Password Recovery">
        <div className="flex flex-col items-center justify-center py-10 text-[#64748B]">
          <Icon name="loader" className="h-6 w-6 animate-spin text-[#1E4F91]" />
          <p className="mt-3 text-xs font-medium">Checking password reset authorization...</p>
        </div>
      </ClientAuthShell>
    );
  }

  if (done) {
    return (
      <ClientAuthShell
        title="Password Reset Successful"
        subtitle="Your Client account password has been updated securely."
        badge="Client Password Recovery"
      >
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <Icon name="shieldCheck" className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-[#172B4D]">Password Updated</p>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Existing sessions have been signed out for your security. Sign in with your new password to access your project workspace.
            </p>
          </div>
          <PrimaryButton
            type="button"
            onClick={() => navigate('/client/login', { replace: true, state: { email: location.state?.email } })}
          >
            Back to Client Sign In
          </PrimaryButton>
        </div>
      </ClientAuthShell>
    );
  }

  if (!sessionValid) {
    return (
      <ClientAuthShell
        title="Reset Session Expired"
        subtitle="Your password reset authorization is invalid, expired, or has already been used."
        badge="Client Password Recovery"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs leading-relaxed text-amber-800">
            For security, password reset sessions expire quickly and can only be used once. Please request a new verification code.
          </div>
          <PrimaryButton type="button" onClick={() => navigate('/client/forgot-password', { replace: true })}>
            Request New Code
          </PrimaryButton>
        </div>
      </ClientAuthShell>
    );
  }

  return (
    <ClientAuthShell
      title="Set a New Password"
      subtitle={maskedEmail ? `Create a strong new password for ${maskedEmail}.` : 'Create a strong new password for your Client account.'}
      badge="Client Password Recovery"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <PasswordInput
            id="client-reset-password"
            name="newPassword"
            label="New password"
            placeholder="Create a strong new password"
            autoComplete="new-password"
            value={form.newPassword}
            disabled={saving}
            error={fieldErrors.newPassword}
            onChange={(e) => {
              setForm((f) => ({ ...f, newPassword: e.target.value }));
              if (fieldErrors.newPassword) setFieldErrors((fe) => ({ ...fe, newPassword: '' }));
            }}
          />
          <PasswordStrengthChecklist password={form.newPassword} showInvalid={submitted} />
        </div>

        <div>
          <PasswordInput
            id="client-reset-confirm"
            name="confirmPassword"
            label="Confirm new password"
            placeholder="Re-enter your new password"
            autoComplete="new-password"
            value={form.confirmPassword}
            disabled={saving}
            error={fieldErrors.confirmPassword}
            onChange={(e) => {
              setForm((f) => ({ ...f, confirmPassword: e.target.value }));
              if (fieldErrors.confirmPassword) setFieldErrors((fe) => ({ ...fe, confirmPassword: '' }));
            }}
          />
          {!fieldErrors.confirmPassword && (
            <ConfirmPasswordStatus
              password={form.newPassword}
              confirmPassword={form.confirmPassword}
              submitted={submitted}
            />
          )}
        </div>

        <div className="pt-1">
          <PrimaryButton type="submit" loading={saving} loadingText="Resetting password...">
            Reset Password
          </PrimaryButton>
        </div>
      </form>
    </ClientAuthShell>
  );
}
