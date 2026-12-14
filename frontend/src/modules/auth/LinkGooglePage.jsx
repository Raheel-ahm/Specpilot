import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../components/NotificationProvider';
import {
  cancelGoogleLink,
  confirmGoogleLink,
  fetchGoogleLinkSession,
} from '../../services/authApi';
import { normalizeApiError } from '../../api/client';
import Icon from '../../components/icons';
import AuthShell from './AuthShell';
import { AlertBanner, PasswordInput, PrimaryButton } from './PasswordFields';

export default function LinkGooglePage() {
  const { refreshUser } = useAuth();
  const notify = useNotification();
  const navigate = useNavigate();

  const [sessionState, setSessionState] = useState('checking'); // checking | valid | invalid
  const [linkInfo, setLinkInfo] = useState(null);
  const [sessionError, setSessionError] = useState('');

  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchGoogleLinkSession();
        if (active) {
          setLinkInfo(data);
          setSessionState('valid');
        }
      } catch (err) {
        if (active) {
          setSessionError(normalizeApiError(err).message);
          setSessionState('invalid');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!password) {
      setFieldError('Please enter your current SpecPilot password.');
      return;
    }

    setFieldError('');
    setSubmitting(true);
    try {
      await confirmGoogleLink(password);
      await refreshUser();
      notify.success('Google Account Linked', 'Your Google account has been linked securely.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Linking Failed', normalized.message);
      if (normalized.code === 'GOOGLE_LINK_SESSION_INVALID' || normalized.code === 'GOOGLE_LINK_UNAVAILABLE') {
        setSessionError(normalized.message);
        setSessionState('invalid');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await cancelGoogleLink();
    } catch {
      // Ignore cleanup errors and return cleanly to sign-in
    } finally {
      notify.info('Linking Cancelled', 'Google account linking was cancelled.');
      navigate('/login', { replace: true });
    }
  };

  if (sessionState === 'checking') {
    return (
      <AuthShell
        title="Verifying Account Linking"
        subtitle="Checking your Google sign-in verification status."
      >
        <div className="flex flex-col items-center justify-center py-8 text-brand-muted">
          <Icon name="loader" className="h-6 w-6 animate-spin text-brand-primary" />
          <p className="mt-3 text-sm">Loading linking details...</p>
        </div>
      </AuthShell>
    );
  }

  if (sessionState === 'invalid') {
    return (
      <AuthShell
        title="Linking Session Expired"
        subtitle="Your temporary Google linking session is no longer active."
      >
        <div className="space-y-4">
          <AlertBanner tone="error">
            {sessionError || 'Please return to Sign In and click Continue with Google again.'}
          </AlertBanner>
          <PrimaryButton type="button" onClick={() => navigate('/login', { replace: true })}>
            Back to Sign In
          </PrimaryButton>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Link Your Google Account"
      subtitle={`Confirm your existing SpecPilot password for ${linkInfo?.maskedEmail || linkInfo?.email} to link Google Sign-In securely.`}
      footer={
        <Link to="/login" className="font-semibold text-brand-primary hover:text-brand-dark hover:underline">
          Back to Sign In
        </Link>
      }
    >
      <div className="mb-4 rounded-lg border border-berry-200 bg-berry-50/70 px-3.5 py-3 text-xs leading-relaxed text-brand-dark">
        For your security, SpecPilot never automatically merges accounts based on email alone. Your existing password and account history will remain intact.
      </div>

      <form onSubmit={handleConfirm} noValidate className="space-y-4">
        <PasswordInput
          id="link-google-password"
          name="password"
          label="Current SpecPilot password"
          placeholder="Enter your existing password"
          autoComplete="current-password"
          value={password}
          disabled={submitting || cancelling}
          error={fieldError}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldError) setFieldError('');
          }}
        />

        <div className="space-y-2.5 pt-1">
          <PrimaryButton
            type="submit"
            loading={submitting}
            disabled={cancelling}
            loadingText="Verifying & linking..."
          >
            Verify Password & Link Google
          </PrimaryButton>

          <button
            type="button"
            disabled={submitting || cancelling}
            onClick={handleCancel}
            className="flex h-10 w-full items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-brand-muted transition-colors hover:bg-stone-50 hover:text-brand-text disabled:opacity-60"
          >
            {cancelling ? 'Cancelling...' : 'Cancel'}
          </button>
        </div>
      </form>
    </AuthShell>
  );
}
