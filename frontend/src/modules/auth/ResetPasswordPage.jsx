import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { checkResetSession, resetPassword } from '../../services/authApi';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import Icon from '../../components/icons';
import AuthShell from './AuthShell';
import {
  AlertBanner,
  ConfirmPasswordStatus,
  evaluatePassword,
  PasswordInput,
  PasswordStrengthChecklist,
  PrimaryButton,
} from './PasswordFields';

export default function ResetPasswordPage() {
  const notify = useNotification();
  const location = useLocation();
  const navigate = useNavigate();

  const [sessionState, setSessionState] = useState('checking'); // checking | valid | invalid
  const [maskedEmail, setMaskedEmail] = useState(location.state?.maskedEmail || '');
  const [sessionError, setSessionError] = useState('');

  const [form, setForm] = useState({ password: '', confirmPassword: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await checkResetSession();
        if (active) {
          if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
          setSessionState('valid');
        }
      } catch (err) {
        if (active) {
          const normalized = normalizeApiError(err);
          setSessionError(normalized.message);
          setSessionState('invalid');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const pwStatus = evaluatePassword(form.password);

  const validate = () => {
    const errors = {};
    if (!form.password) {
      errors.password = 'New password is required.';
    } else if (!pwStatus.maxBytes) {
      errors.password = 'Password must not exceed 72 bytes.';
    } else if (!pwStatus.isValid) {
      errors.password = 'Password must satisfy all five requirements below.';
    }

    if (!form.confirmPassword) {
      errors.confirmPassword = 'Please confirm your new password.';
    } else if (form.confirmPassword !== form.password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);

    if (!validate()) return;

    setLoading(true);
    try {
      await resetPassword({
        password: form.password,
        confirmPassword: form.confirmPassword,
      });
      notify.success('Password Updated', 'Your password has been reset successfully.');
      setCompleted(true);
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Password Reset Failed', normalized.message);
      if (normalized.status === 401) {
        setSessionError(normalized.message);
        setSessionState('invalid');
      }
    } finally {
      setLoading(false);
    }
  };

  if (sessionState === 'checking') {
    return (
      <AuthShell title="Verifying reset session" subtitle="Please wait while we validate your security token.">
        <div className="flex flex-col items-center justify-center py-8 text-brand-muted">
          <Icon name="loader" className="h-6 w-6 animate-spin text-brand-primary" />
          <p className="mt-3 text-sm">Checking authorization...</p>
        </div>
      </AuthShell>
    );
  }

  if (sessionState === 'invalid') {
    return (
      <AuthShell
        title="Reset session unavailable"
        subtitle="You must verify your email with a valid 6-digit code before resetting your password."
      >
        <div className="space-y-4">
          <AlertBanner tone="error">
            {sessionError || 'Your password reset authorization is missing, expired, or already used.'}
          </AlertBanner>
          <PrimaryButton type="button" onClick={() => navigate('/forgot-password', { replace: true })}>
            Request New Verification Code
          </PrimaryButton>
          <div className="text-center">
            <Link to="/login" className="text-xs font-semibold text-brand-primary hover:underline">
              Back to Sign In
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  if (completed) {
    return (
      <AuthShell
        title="Password Reset Successful"
        subtitle="Your Manager account password has been updated and all prior sessions have been signed out."
      >
        <div className="space-y-5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Icon name="shieldCheck" className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-emerald-900">Your new password is active</p>
            <p className="mt-1 text-xs leading-relaxed text-emerald-800">
              Please sign in again using your new password to access your SpecPilot dashboard.
            </p>
          </div>
          <PrimaryButton type="button" onClick={() => navigate('/login', { replace: true })}>
            Back to Sign In
          </PrimaryButton>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      scrollableRight
      title="Set a New Password"
      subtitle={
        maskedEmail
          ? `Create a strong new password for ${maskedEmail}.`
          : 'Create a strong new password for your Manager account.'
      }
      footer={
        <Link to="/login" className="font-semibold text-brand-primary hover:text-brand-dark hover:underline">
          Back to Sign In
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">

        <div>
          <PasswordInput
            id="reset-new-password"
            name="password"
            label="New password"
            placeholder="Enter a new strong password"
            autoComplete="new-password"
            value={form.password}
            disabled={loading}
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
            id="reset-confirm-password"
            name="confirmPassword"
            label="Confirm new password"
            placeholder="Re-enter your new password"
            autoComplete="new-password"
            value={form.confirmPassword}
            disabled={loading}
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
          <PrimaryButton type="submit" loading={loading} loadingText="Updating password...">
            Reset Password
          </PrimaryButton>
        </div>
      </form>
    </AuthShell>
  );
}
