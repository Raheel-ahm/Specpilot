import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/icons';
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
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');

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
        notify.success('Client UI Preview Opened', 'Displaying isolated Phase 1 Client workspace preview.');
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
      navigate('/client/dashboard/overview', { replace: true });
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

  const handleForgotSubmit = (e) => {
    e.preventDefault();
    const trimmed = forgotEmail.trim();
    if (!trimmed || !EMAIL_REGEX.test(trimmed)) {
      setForgotError('Please enter your invited Client email address.');
      return;
    }
    setForgotError('');
    setForgotOpen(false);
    setForgotEmail('');
    notify.info(
      'Contact Your Project Manager',
      'Client password recovery via email OTP will be enabled next. Meanwhile, your Manager can assist with project access.'
    );
  };

  return (
    <div>
      {isDevPreview && (
        <div className="border-b border-blue-200 bg-[#163B70] px-4 py-2 text-center text-xs font-medium text-blue-100">
          DEV Preview Mode &bull; Isolated Client Sign In UI
        </div>
      )}

      <ClientAuthShell
        title="Client Portal Sign In"
        subtitle="Access your assigned project workspace, documents, and shared requirements."
        badge="Client Portal"
        footer={
          <p className="text-xs leading-relaxed text-[#64748B]">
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
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#172B4D]">
              <input
                type="checkbox"
                checked={form.rememberMe}
                disabled={loading}
                onChange={(e) => setForm((f) => ({ ...f, rememberMe: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-[#1E4F91] accent-[#1E4F91] focus:ring-[#3478C5]"
              />
              <span>Remember me</span>
            </label>

            <button
              type="button"
              onClick={() => {
                setForgotEmail(form.email.trim());
                setForgotError('');
                setForgotOpen(true);
              }}
              className="text-xs font-semibold text-[#1E4F91] transition-colors hover:text-[#163B70] hover:underline"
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

      {forgotOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/45 p-4"
          onClick={() => setForgotOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="client-forgot-title"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 id="client-forgot-title" className="text-sm font-bold text-[#172B4D]">
                Client Password Recovery
              </h2>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                aria-label="Close modal"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleForgotSubmit} noValidate className="space-y-4 px-5 py-5">
              <p className="text-xs leading-relaxed text-[#64748B]">
                Enter the email address associated with your Client account.
              </p>
              <FormInput
                id="client-forgot-email"
                name="forgotEmail"
                type="email"
                label="Registered Client email"
                icon="mail"
                placeholder="client@company.com"
                value={forgotEmail}
                error={forgotError}
                onChange={(e) => {
                  setForgotEmail(e.target.value);
                  if (forgotError) setForgotError('');
                }}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#64748B] hover:bg-[#F4F6F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white hover:bg-[#163B70]"
                >
                  Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
