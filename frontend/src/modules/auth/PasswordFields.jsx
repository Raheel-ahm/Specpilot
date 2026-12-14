import { useState } from 'react';
import Icon from '../../components/icons';

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function getByteLength(str) {
  if (typeof str !== 'string') return 0;
  return utf8Encoder ? utf8Encoder.encode(str).length : str.length;
}

export function evaluatePassword(password = '') {
  const byteLength = getByteLength(password);
  const rules = {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const maxBytes = byteLength <= 72;
  const passedCount = Object.values(rules).filter(Boolean).length;

  let strength = null;
  if (password.length > 0) {
    if (passedCount <= 2 || !maxBytes) strength = 'Weak';
    else if (passedCount <= 4) strength = 'Medium';
    else strength = 'Strong';
  }

  return {
    ...rules,
    maxBytes,
    byteLength,
    passedCount,
    strength,
    isValid: passedCount === 5 && maxBytes,
  };
}

const REQUIREMENT_ITEMS = [
  { key: 'minLength', label: 'At least 8 characters' },
  { key: 'uppercase', label: 'At least one uppercase letter (A–Z)' },
  { key: 'lowercase', label: 'At least one lowercase letter (a–z)' },
  { key: 'number', label: 'At least one numeric digit (0–9)' },
  { key: 'special', label: 'At least one special character (!@#$%^&*)' },
];

export function FormInput({
  id,
  label,
  icon,
  error,
  className = '',
  ...props
}) {
  return (
    <div>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-brand-text">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-brand-muted">
            <Icon name={icon} className="h-4 w-4" />
          </span>
        )}
        <input
          id={id}
          className={`h-10 w-full rounded-lg border bg-white text-sm text-brand-text placeholder-stone-400 outline-none transition ${
            icon ? 'pl-10 pr-3.5' : 'px-3.5'
          } ${
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-100'
              : 'border-stone-300 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15'
          } ${className}`}
          aria-invalid={error ? 'true' : 'false'}
          {...props}
        />
      </div>
      {error && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function PasswordInput({
  id,
  label,
  error,
  value,
  onChange,
  placeholder = 'Enter your password',
  autoComplete,
  name,
  disabled = false,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-brand-text">
          {label}
        </label>
      )}
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-brand-muted">
          <Icon name="lock" className="h-4 w-4" />
        </span>
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={error ? 'true' : 'false'}
          className={`h-10 w-full rounded-lg border bg-white pl-10 pr-10 text-sm text-brand-text placeholder-stone-400 outline-none transition ${
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-2 focus:ring-red-100'
              : 'border-stone-300 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${label || 'password'}` : `Show ${label || 'password'}`}
          className="absolute inset-y-0 right-0 flex items-center pr-3 text-brand-muted transition-colors hover:text-brand-text"
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} className="h-4 w-4" />
        </button>
      </div>
      {error && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600" role="alert">
          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function PasswordStrengthChecklist({ password, showInvalid = false }) {
  const status = evaluatePassword(password);
  const strengthStyles = {
    Weak: { text: 'text-red-600', bar: 'bg-red-500', width: 'w-1/3' },
    Medium: { text: 'text-mist-600', bar: 'bg-mist-500', width: 'w-2/3' },
    Strong: { text: 'text-emerald-600', bar: 'bg-emerald-600', width: 'w-full' },
  };
  const currentStyle = status.strength ? strengthStyles[status.strength] : null;

  return (
    <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5">
      {/* Strength Indicator */}
      <div className="mb-2">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="font-medium text-brand-muted">Password strength</span>
          <span
            data-testid="password-strength-label"
            className={`font-semibold ${currentStyle ? currentStyle.text : 'text-stone-400'}`}
          >
            {status.strength || 'Not entered'}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              currentStyle ? `${currentStyle.bar} ${currentStyle.width}` : 'w-0'
            }`}
          />
        </div>
      </div>

      {/* Five Mandatory Requirements (Compact Grid) */}
      <ul className="grid gap-x-3 gap-y-1 sm:grid-cols-2" aria-label="Password requirements">
        {REQUIREMENT_ITEMS.map(({ key, label }) => {
          const met = status[key];
          const isError = !met && showInvalid;
          return (
            <li
              key={key}
              className={`flex items-start gap-1.5 text-[11px] leading-snug transition-colors ${
                key === 'special' ? 'sm:col-span-2' : ''
              } ${
                met
                  ? 'font-medium text-emerald-700'
                  : isError
                  ? 'font-medium text-red-600'
                  : 'text-brand-muted'
              }`}
            >
              {met ? (
                <Icon name="checkCircle" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              ) : isError ? (
                <Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
              ) : (
                <Icon name="circle" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" />
              )}
              <span>{label}</span>
            </li>
          );
        })}
      </ul>

      {!status.maxBytes && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-red-600" role="alert">
          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
          <span>Password exceeds the 72-byte security limit ({status.byteLength} bytes).</span>
        </p>
      )}
    </div>
  );
}

export function ConfirmPasswordStatus({ password, confirmPassword, submitted = false }) {
  if (!confirmPassword && !submitted) return null;
  if (!confirmPassword && submitted) return null;

  const matches = password === confirmPassword;
  return (
    <p
      className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${
        matches ? 'text-emerald-700' : 'text-red-600'
      }`}
    >
      <Icon
        name={matches ? 'checkCircle' : 'alert'}
        className={`h-3.5 w-3.5 shrink-0 ${matches ? 'text-emerald-600' : 'text-red-500'}`}
      />
      <span>{matches ? 'Passwords match' : 'Passwords do not match'}</span>
    </p>
  );
}

export function AlertBanner({ tone = 'error', children }) {
  if (!children) return null;
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-700',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    info: 'border-berry-200 bg-berry-50 text-brand-dark',
  };
  const iconName = tone === 'success' ? 'checkCircle' : 'alert';
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed font-medium ${styles[tone]}`}
    >
      <Icon name={iconName} className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function PrimaryButton({ dashboard = false, loading = false, loadingText = 'Please wait...', children, disabled, ...props }) {
  return (
    <button
      disabled={disabled || loading}
      className={`auth-primary flex h-10 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition-colors focus:outline-none focus:ring-2 ${dashboard ? 'dashboard-action focus:ring-cyan-700' : 'bg-brand-accent hover:bg-blue-700 focus:ring-brand-accent'} focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-65`}
      {...props}
    >
      {loading && <Icon name="loader" className="h-4 w-4 animate-spin" />}
      <span>{loading ? loadingText : children}</span>
    </button>
  );
}
