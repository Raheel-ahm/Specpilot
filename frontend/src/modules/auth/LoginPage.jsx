import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import AuthShell from './AuthShell';
import GoogleAuthButton, { getGoogleOAuthErrorMessage } from './GoogleAuthButton';
import { FormInput, PasswordInput, PrimaryButton } from './PasswordFields';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function LoginPage() {
  const { login } = useAuth();
  const notify = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const consumedMessageRef = useRef('');

  const [form, setForm] = useState({
    email: location.state?.email || '',
    password: '',
    rememberMe: false,
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const incomingMessage = location.state?.message;
    if (incomingMessage && consumedMessageRef.current !== incomingMessage) {
      consumedMessageRef.current = incomingMessage;
      if (/signed out/i.test(incomingMessage)) {
        notify.success('Signed Out', 'You have been signed out securely.');
      } else if (/password/i.test(incomingMessage)) {
        notify.success('Password Updated', 'Your password has been reset successfully.');
      } else if (/cancel/i.test(incomingMessage)) {
        notify.info('Action Cancelled', incomingMessage);
      } else {
        notify.info('Notification', incomingMessage);
      }
      navigate(location.pathname, {
        replace: true,
        state: location.state?.email ? { email: location.state.email } : {},
      });
    }
  }, [location.pathname, location.state, navigate, notify]);

  useEffect(() => {
    const oauthErr = searchParams.get('oauth_error');
    if (oauthErr) {
      const msg = getGoogleOAuthErrorMessage(oauthErr);
      if (oauthErr === 'cancelled') {
        notify.info('Google Sign-In Cancelled', msg);
      } else {
        notify.error('Google Sign-In Failed', msg);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('oauth_error');
      setSearchParams(next, { replace: true });
    }
  }, [notify, searchParams, setSearchParams]);

  const validate = () => {
    const errors = {};
    const trimmedEmail = form.email.trim();
    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!form.password) {
      errors.password = 'Password is required.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      await login({
        email: form.email.trim(),
        password: form.password,
        rememberMe: form.rememberMe,
      });
      notify.success('Sign In Successful', 'Welcome back to SpecPilot.');
      const destination = location.state?.from || '/dashboard';
      navigate(destination, { replace: true });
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

  return (
    <AuthShell
      activeTab="login"
      scrollableRight
      title="Sign In to Your Account"
      subtitle="Continue to manage your requirements and projects."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link to="/register" className="font-semibold text-brand-primary hover:text-brand-dark hover:underline">
            Sign Up
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">

        <FormInput
          id="login-email"
          name="email"
          type="email"
          label="Email address"
          icon="mail"
          placeholder="Enter your email"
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
          id="login-password"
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

          <Link
            to="/forgot-password"
            state={{ email: form.email.trim() }}
            className="text-xs font-semibold text-brand-primary transition-colors hover:text-brand-dark hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <div className="pt-1">
          <PrimaryButton type="submit" loading={loading} loadingText="Signing in...">
            Sign In
          </PrimaryButton>
        </div>
      </form>
      <GoogleAuthButton intent="login" disabled={loading} />
    </AuthShell>
  );
}
