import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { clientResendOtp, clientVerifyOtp } from '../../services/clientApi';
import { PrimaryButton } from '../auth/PasswordFields';
import ClientAuthShell from './ClientAuthShell';

export default function ClientVerifyOtpPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const notify = useNotification();

  const email = location.state?.email || '';
  const maskedEmail = location.state?.maskedEmail || email;

  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(location.state?.cooldownSeconds || 60);
  const inputsRef = useRef([]);

  useEffect(() => {
    if (!email) {
      navigate('/client/forgot-password', { replace: true });
    }
  }, [email, navigate]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleChange = (index, rawValue) => {
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6 && i < clean.length; i += 1) {
        if (index + i < 6) next[index + i] = clean[i];
      }
      setDigits(next);
      setError('');
      const focusIdx = Math.min(index + clean.length, 5);
      inputsRef.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    setError('');
    if (index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setError('');
    inputsRef.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length !== 6) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }

    setError('');
    setVerifying(true);
    try {
      await clientVerifyOtp({ email, otp: code });
      notify.success('Code Verified', 'You may now set a new Client account password.');
      navigate('/client/reset-password', { replace: true, state: { email, maskedEmail } });
    } catch (err) {
      const normalized = normalizeApiError(err);
      setError(normalized.message);
      notify.error('Verification Failed', normalized.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setError('');
    try {
      const data = await clientResendOtp(email);
      setCooldown(data.cooldownSeconds || 60);
      setDigits(['', '', '', '', '', '']);
      inputsRef.current[0]?.focus();
      notify.success('Verification Code Sent', 'A new 6-digit verification code has been sent to your email.');
    } catch (err) {
      const normalized = normalizeApiError(err);
      if (normalized.retryAfterSeconds) {
        setCooldown(normalized.retryAfterSeconds);
      }
      notify.error('Resend Failed', normalized.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <ClientAuthShell
      title="Verify your email"
      subtitle={`Enter the 6-digit verification code sent to ${maskedEmail}.`}
      badge="Client Password Recovery"
      footer={
        <Link
          to="/client/forgot-password"
          state={{ email }}
          className="font-semibold text-brand-primary hover:text-brand-dark hover:underline"
        >
          Change email address
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="mb-2 block text-xs font-semibold text-brand-text">
            6-digit verification code
          </label>
          <div className="grid grid-cols-6 gap-2" onPaste={handlePaste}>
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputsRef.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={6}
                aria-label={`Digit ${idx + 1}`}
                value={digit}
                disabled={verifying}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                className={`h-11 w-full rounded-lg border text-center font-mono text-base font-bold text-brand-text outline-none transition ${
                  error
                    ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-100'
                    : 'border-stone-300 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15'
                }`}
              />
            ))}
          </div>
          {error && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
              <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          <p className="mt-2 text-[11px] text-brand-muted">
            This code expires in 5 minutes and can only be used once.
          </p>
        </div>

        <PrimaryButton type="submit" loading={verifying} loadingText="Verifying code...">
          Verify Code
        </PrimaryButton>

        <div className="flex items-center justify-between pt-1 text-xs text-brand-muted">
          <span>Didn&apos;t receive the email?</span>
          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="font-semibold text-brand-primary hover:text-brand-dark hover:underline disabled:cursor-not-allowed disabled:text-stone-400 disabled:no-underline"
          >
            {resending ? 'Sending...' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Code'}
          </button>
        </div>
      </form>
    </ClientAuthShell>
  );
}
