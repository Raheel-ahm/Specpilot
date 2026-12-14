import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { resendResetOtp, verifyResetOtp } from '../../services/authApi';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import Icon from '../../components/icons';
import AuthShell from './AuthShell';
import { PrimaryButton } from './PasswordFields';

const RECOVERY_KEY = 'specpilot.recovery_context';
const OTP_LENGTH = 6;

function loadRecoveryContext(locationState) {
  if (locationState?.email) return locationState;
  try {
    const raw = sessionStorage.getItem(RECOVERY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function VerifyOtpPage() {
  const notify = useNotification();
  const navigate = useNavigate();
  const location = useLocation();
  const [context, setContext] = useState(() => loadRecoveryContext(location.state));

  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [cooldown, setCooldown] = useState(() => {
    const ctx = loadRecoveryContext(location.state);
    if (!ctx?.requestedAt) return ctx?.cooldownSeconds || 60;
    const elapsed = Math.floor((Date.now() - ctx.requestedAt) / 1000);
    return Math.max((ctx.cooldownSeconds || 60) - elapsed, 0);
  });
  const [expiresIn, setExpiresIn] = useState(() => {
    const ctx = loadRecoveryContext(location.state);
    if (!ctx?.requestedAt) return ctx?.expiresInSeconds || 300;
    const elapsed = Math.floor((Date.now() - ctx.requestedAt) / 1000);
    return Math.max((ctx.expiresInSeconds || 300) - elapsed, 0);
  });

  const [fieldError, setFieldError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  const inputsRef = useRef([]);

  useEffect(() => {
    if (!context?.email) {
      navigate('/forgot-password', { replace: true });
    }
  }, [context, navigate]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (expiresIn <= 0) return undefined;
    const timer = setInterval(() => {
      setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresIn]);

  if (!context?.email) return null;

  const focusInput = (idx) => {
    if (idx >= 0 && idx < OTP_LENGTH) {
      inputsRef.current[idx]?.focus();
      inputsRef.current[idx]?.select();
    }
  };

  const handleDigitChange = (idx, rawValue) => {
    setFieldError('');

    // Strip non-digits
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      setDigits(next);
      return;
    }

    // Handle typing or auto-fill of multiple digits into one box
    const next = [...digits];
    const chars = clean.slice(0, OTP_LENGTH - idx).split('');
    chars.forEach((ch, offset) => {
      next[idx + offset] = ch;
    });
    setDigits(next);

    const nextIdx = Math.min(idx + chars.length, OTP_LENGTH - 1);
    if (idx + chars.length < OTP_LENGTH) {
      focusInput(nextIdx);
    } else {
      inputsRef.current[OTP_LENGTH - 1]?.focus();
    }
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === 'Backspace') {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = '';
        setDigits(next);
      } else if (idx > 0) {
        const next = [...digits];
        next[idx - 1] = '';
        setDigits(next);
        focusInput(idx - 1);
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      focusInput(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < OTP_LENGTH - 1) {
      e.preventDefault();
      focusInput(idx + 1);
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) {
      setFieldError('Please paste a 6-digit numeric verification code.');
      return;
    }
    setFieldError('');
    const next = Array(OTP_LENGTH).fill('');
    pasted.split('').forEach((ch, i) => {
      next[i] = ch;
    });
    setDigits(next);
    focusInput(Math.min(pasted.length, OTP_LENGTH - 1));
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    const otp = digits.join('');
    if (otp.length !== OTP_LENGTH || !/^\d{6}$/.test(otp)) {
      setFieldError('Please enter all 6 numeric digits of the verification code.');
      return;
    }

    setFieldError('');
    setVerifying(true);
    try {
      await verifyResetOtp({ email: context.email, otp });
      sessionStorage.removeItem(RECOVERY_KEY);
      notify.success('Email Verified', 'Your verification code has been confirmed.');
      navigate('/reset-password', {
        replace: true,
        state: { maskedEmail: context.maskedEmail },
      });
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Verification Failed', normalized.message);
      if (normalized.code === 'OTP_EXPIRED' || normalized.code === 'OTP_MAX_ATTEMPTS') {
        setDigits(Array(OTP_LENGTH).fill(''));
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setFieldError('');
    setResending(true);
    try {
      const data = await resendResetOtp(context.email);
      const nextContext = {
        ...context,
        maskedEmail: data.maskedEmail || context.maskedEmail,
        cooldownSeconds: data.cooldownSeconds || 60,
        expiresInSeconds: data.expiresInSeconds || 300,
        requestedAt: Date.now(),
      };
      setContext(nextContext);
      sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(nextContext));
      setCooldown(nextContext.cooldownSeconds);
      setExpiresIn(nextContext.expiresInSeconds);
      setDigits(Array(OTP_LENGTH).fill(''));
      notify.success('Verification Code Sent', 'Please check your email for the verification code.');
      focusInput(0);
    } catch (err) {
      const normalized = normalizeApiError(err);
      if (normalized.code === 'OTP_COOLDOWN') {
        notify.warning('Please Wait', normalized.message);
      } else {
        notify.error('Resend Failed', normalized.message);
      }
      if (normalized.retryAfterSeconds) {
        setCooldown(normalized.retryAfterSeconds);
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      title="Verify your email"
      subtitle={`Enter the 6-digit verification code sent to ${context.maskedEmail || context.email}.`}
      footer={
        <div className="flex items-center justify-center gap-4 text-xs">
          <Link
            to="/forgot-password"
            state={{ email: context.email }}
            className="font-semibold text-brand-primary hover:text-brand-dark hover:underline"
          >
            Change Email
          </Link>
          <span className="text-stone-300">|</span>
          <Link
            to="/login"
            className="font-semibold text-brand-muted hover:text-brand-text hover:underline"
          >
            Back to Sign In
          </Link>
        </div>
      }
    >
      <form onSubmit={handleVerify} noValidate className="space-y-4">

        <div>
          <label className="mb-2 block text-xs font-semibold text-brand-text">
            Verification code
          </label>
          <div
            className="grid grid-cols-6 gap-2 sm:gap-2.5"
            onPaste={handlePaste}
            role="group"
            aria-label="Six-digit verification code"
          >
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputsRef.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                value={digit}
                disabled={verifying}
                aria-label={`Digit ${idx + 1} of ${OTP_LENGTH}`}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                className={`h-12 w-full rounded-lg border bg-white text-center text-lg font-bold text-brand-text outline-none transition ${
                  fieldError
                    ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-100'
                    : 'border-stone-300 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20'
                }`}
              />
            ))}
          </div>
          {fieldError && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
              <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
              <span>{fieldError}</span>
            </p>
          )}
        </div>

        {/* Expiry and Resend Information */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 text-brand-muted">
            <Icon name="clock" className="h-3.5 w-3.5 text-brand-primary" />
            {expiresIn > 0 ? (
              <span>
                Expires in <strong className="font-semibold text-brand-text">{formatTimer(expiresIn)}</strong>
              </span>
            ) : (
              <span className="font-medium text-red-600">Code expired — request a new one</span>
            )}
          </span>

          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="inline-flex items-center gap-1 font-semibold text-brand-primary transition-colors hover:text-brand-dark disabled:cursor-not-allowed disabled:text-stone-400"
          >
            <Icon name="refresh" className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
            <span>
              {resending
                ? 'Sending...'
                : cooldown > 0
                ? `Resend in ${cooldown}s`
                : 'Resend Code'}
            </span>
          </button>
        </div>

        <div className="pt-1">
          <PrimaryButton type="submit" loading={verifying} loadingText="Verifying code...">
            Verify Code
          </PrimaryButton>
        </div>
      </form>
    </AuthShell>
  );
}
