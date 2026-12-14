import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import AuthShell from './AuthShell';
import GoogleAuthButton, { getGoogleOAuthErrorMessage } from './GoogleAuthButton';
import {
  ConfirmPasswordStatus,
  evaluatePassword,
  FormInput,
  PasswordInput,
  PasswordStrengthChecklist,
  PrimaryButton,
} from './PasswordFields';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function RegisterPage() {
  const { register } = useAuth();
  const notify = useNotification();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const oauthErr = searchParams.get('oauth_error');
    if (oauthErr) {
      const msg = getGoogleOAuthErrorMessage(oauthErr);
      if (oauthErr === 'cancelled') {
        notify.info('Google Sign-Up Cancelled', msg);
      } else {
        notify.error('Google Sign-Up Failed', msg);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('oauth_error');
      setSearchParams(next, { replace: true });
    }
  }, [notify, searchParams, setSearchParams]);

  const pwStatus = evaluatePassword(form.password);

  const validate = () => {
    const errors = {};
    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();

    if (!trimmedName) {
      errors.name = 'Full name is required.';
    } else if (trimmedName.length < 2) {
      errors.name = 'Full name must be at least 2 characters.';
    }

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!form.password) {
      errors.password = 'Password is required.';
    } else if (!pwStatus.maxBytes) {
      errors.password = 'Password must not exceed 72 bytes.';
    } else if (!pwStatus.isValid) {
      errors.password = 'Password must satisfy all five requirements below.';
    }

    if (!form.confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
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
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
      });
      notify.success('Account Created', 'Your account has been created successfully.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Registration Failed', normalized.message);
      if (normalized.field) {
        setFieldErrors((prev) => ({ ...prev, [normalized.field]: normalized.message }));
      }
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
      activeTab="register"
      scrollableRight
      title="Create Manager Account"
      subtitle="Set up your SpecPilot workspace to manage projects and requirements."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-primary hover:text-brand-dark hover:underline">
            Sign In
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-3">

        <FormInput
          id="register-name"
          name="name"
          type="text"
          label="Full name"
          icon="user"
          placeholder="Enter your full name"
          autoComplete="name"
          value={form.name}
          disabled={loading}
          error={fieldErrors.name}
          onChange={(e) => {
            setForm((f) => ({ ...f, name: e.target.value }));
            if (fieldErrors.name) setFieldErrors((fe) => ({ ...fe, name: '' }));
          }}
        />

        <FormInput
          id="register-email"
          name="email"
          type="email"
          label="Email address"
          icon="mail"
          placeholder="Enter your work email"
          autoComplete="email"
          value={form.email}
          disabled={loading}
          error={fieldErrors.email}
          onChange={(e) => {
            setForm((f) => ({ ...f, email: e.target.value }));
            if (fieldErrors.email) setFieldErrors((fe) => ({ ...fe, email: '' }));
          }}
        />

        <div>
          <PasswordInput
            id="register-password"
            name="password"
            label="Password"
            placeholder="Create a strong password"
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
            id="register-confirm-password"
            name="confirmPassword"
            label="Confirm password"
            placeholder="Re-enter your password"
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
          <PrimaryButton type="submit" loading={loading} loadingText="Creating account...">
            Create Account
          </PrimaryButton>
        </div>
      </form>
      <GoogleAuthButton intent="register" disabled={loading} />
    </AuthShell>
  );
}
