import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { requestPasswordReset } from '../../services/authApi';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import Icon from '../../components/icons';
import AuthShell from './AuthShell';
import { FormInput, PrimaryButton } from './PasswordFields';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RECOVERY_KEY = 'specpilot.recovery_context';

export default function ForgotPasswordPage() {
  const notify = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [fieldError, setFieldError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();

    if (!trimmed) {
      setFieldError('Email address is required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setFieldError('');
    setLoading(true);
    try {
      const data = await requestPasswordReset(trimmed);
      const recoveryContext = {
        email: trimmed,
        maskedEmail: data.maskedEmail,
        cooldownSeconds: data.cooldownSeconds || 60,
        expiresInSeconds: data.expiresInSeconds || 300,
        requestedAt: Date.now(),
      };
      sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(recoveryContext));
      notify.success('Verification Code Sent', 'Please check your email for the verification code.');
      navigate('/verify-otp', { state: recoveryContext });
    } catch (err) {
      const normalized = normalizeApiError(err);
      if (normalized.code === 'OTP_COOLDOWN') {
        notify.warning('Please Wait', normalized.message);
      } else {
        notify.error('Request Failed', normalized.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter the email address associated with your Manager account and we will send you a 6-digit verification code."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-brand-primary hover:text-brand-dark hover:underline"
        >
          <Icon name="arrowLeft" className="h-3.5 w-3.5" />
          <span>Back to Sign In</span>
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">

        <FormInput
          id="forgot-email"
          name="email"
          type="email"
          label="Registered email address"
          icon="mail"
          placeholder="Enter your registered email"
          autoComplete="email"
          value={email}
          disabled={loading}
          error={fieldError}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldError) setFieldError('');
          }}
        />

        <div className="pt-1">
          <PrimaryButton type="submit" loading={loading} loadingText="Sending verification code...">
            Send Verification Code
          </PrimaryButton>
        </div>
      </form>
    </AuthShell>
  );
}
