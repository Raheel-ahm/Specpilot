import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { clientForgotPassword } from '../../services/clientApi';
import { FormInput, PrimaryButton } from '../auth/PasswordFields';
import ClientAuthShell from './ClientAuthShell';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ClientForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const notify = useNotification();

  const [email, setEmail] = useState(location.state?.email || '');
  const [fieldError, setFieldError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setFieldError('Registered Client email address is required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setFieldError('');
    setLoading(true);
    try {
      const data = await clientForgotPassword(trimmed);
      notify.success('Verification Code Sent', 'Please check your email for the 6-digit verification code.');
      navigate('/client/verify-otp', {
        state: {
          email: trimmed.toLowerCase(),
          maskedEmail: data.maskedEmail,
          cooldownSeconds: data.cooldownSeconds || 60,
          expiresInSeconds: data.expiresInSeconds || 300,
        },
      });
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Could Not Send Code', normalized.message);
      if (normalized.field === 'email') {
        setFieldError(normalized.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <ClientAuthShell
      title="Forgot your password?"
      subtitle="Enter your registered Client email address and we will send you a 6-digit verification code."
      badge="Client Password Recovery"
      footer={
        <Link
          to="/client/login"
          className="inline-flex items-center gap-1.5 font-semibold text-brand-primary hover:text-brand-dark hover:underline"
        >
          <Icon name="arrowLeft" className="h-3.5 w-3.5" />
          <span>Back to Client Sign In</span>
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormInput
          id="client-forgot-email"
          name="email"
          type="email"
          label="Registered Client email"
          icon="mail"
          placeholder="Enter your invited Client email"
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
    </ClientAuthShell>
  );
}
