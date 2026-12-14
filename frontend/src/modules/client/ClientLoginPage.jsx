import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { loginClient } from '../../services/clientApi';
import { FormInput, PasswordInput, PrimaryButton } from '../auth/PasswordFields';
import ClientAuthShell from './ClientAuthShell';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function ClientLoginPage({ previewMode = false }) {
  const { refreshUser } = useAuth();
  const notify = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const isDevPreview = previewMode && import.meta.env.DEV;

  const [form, setForm] = useState({
    email: location.state?.email || (isDevPreview ? 'ayesha.khan@acmelogistics.com' : ''),
    password: '',
    rememberMe: false,
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const errors = {};
    const trimmed = form.email.trim();
    if (!trimmed) errors.email = 'Email address is required.';
    else if (!EMAIL_REGEX.test(trimmed)) errors.email = 'Please enter a valid email address.';

    if (!form.password) errors.password = 'Password is required.';

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    if (isDevPreview) {
      setLoading(true);
      setTimeout(() => {
        setLoading(false);
        notify.success('Client UI Preview Opened', 'Displaying isolated Client workspace preview.');
        navigate('/dev/client-preview/dashboard');
      }, 350);
      return;
    }

    setLoading(true);
    try {
      await loginClient({
        email: form.email.trim(),
        password: form.password,
        rememberMe: form.rememberMe,
      });
      await refreshUser();
      notify.success('Sign In Successful', 'Welcome back to SpecPilot.');
      const project = location.state?.project;
      navigate(project ? '/client/dashboard/project?project=' + encodeURIComponent(project)
        : '/client/dashboard/overview', { replace: true });
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Sign In Failed', normalized.message);
      if (normalized.errors.length > 0) {
        const mapped = {};
        normalized.errors.forEach((item) => {
          if (item.field) mapped[item.field] = item.message;
        });
        setFieldErrors((prev) => ({ ...prev, ...mapped }));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotClick = () => {
    if (isDevPreview) {
      notify.info('Password Recovery', 'Client OTP password recovery is available at /client/forgot-password.');
      return;
    }
    navigate('/client/forgot-password', {
      state: { email: form.email.trim() },
    });
  };

  return (
    <div>
      {isDevPreview && (
        <div className="border-b border-berry-200 bg-brand-dark px-4 py-2 text-center text-xs font-medium text-berry-100">
          DEV Preview Mode &bull; Isolated Client Sign In UI
        </div>
      )}

      <ClientAuthShell
        title="Client Portal Sign In"
        subtitle="Access your assigned project workspace, documents, and shared requirements."
        badge="Client Portal"
        footer={
          <p className="text-xs leading-relaxed text-brand-muted">
            Client access is by Manager invitation only. Check your email for an invitation link if you have not activated your account yet.
          </p>
        }
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormInput
            id="client-login-email"
            name="email"
            type="email"
            label="Email address"
            icon="mail"
            placeholder="Enter your invited email"
            autoComplete="email"
            value={form.email}
            disabled={loading}
            error={fieldErrors.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              if (fieldErrors.email) setFieldErrors((fe) => ({ ...fe, email: '' }));
            }}
          />

          <PasswordInput
            id="client-login-password"
            name="password"
            label="Password"
            placeholder="Enter your password"
            autoComplete="current-password"
            value={form.password}
            disabled={loading}
            error={fieldErrors.password}
            onChange={(e) => {
              setForm((f) => ({ ...f, password: e.target.value }));
              if (fieldErrors.password) setFieldErrors((fe) => ({ ...fe, password: '' }));
            }}
          />

          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-brand-text">
              <input
                type="checkbox"
                checked={form.rememberMe}
                disabled={loading}
                onChange={(e) => setForm((f) => ({ ...f, rememberMe: e.target.checked }))}
                className="h-4 w-4 rounded border-stone-300 text-brand-primary accent-brand-primary focus:ring-brand-accent"
              />
              <span>Remember me</span>
            </label>

            <button
              type="button"
              onClick={handleForgotClick}
              className="text-xs font-semibold text-brand-primary transition-colors hover:text-brand-dark hover:underline"
            >
              Forgot password?
            </button>
          </div>

          <div className="pt-1">
            <PrimaryButton type="submit" loading={loading} loadingText="Signing in...">
              Sign In
            </PrimaryButton>
          </div>
        </form>
      </ClientAuthShell>
    </div>
  );
}
