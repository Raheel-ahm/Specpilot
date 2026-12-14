import { useState } from 'react';
import Icon from '../../components/icons';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

const OAUTH_ERROR_MESSAGES = {
  cancelled: 'Google sign-in was cancelled. You can try again or use your email and password.',
  unavailable: 'Google Sign-In is temporarily unavailable. Please use email and password or try again later.',
  invalid_state: 'Your Google sign-in session expired or could not be verified. Please try again.',
  unverified_email: 'Your Google account email must be verified before signing in to SpecPilot.',
  expired: 'Your Google sign-in session expired. Please click Continue with Google again.',
  unauthorized_role: 'This portal is restricted to Manager/Engineer accounts.',
  account_conflict: 'This email is already associated with a different Google account.',
  duplicate_account: 'An account with this email already exists. Please sign in to continue.',
  failed: 'We could not complete Google sign-in right now. Please try again.',
};

export function getGoogleOAuthErrorMessage(code) {
  if (!code) return '';
  return OAUTH_ERROR_MESSAGES[code] || OAUTH_ERROR_MESSAGES.failed;
}

function GoogleLogo() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function GoogleAuthButton({ intent = 'login', disabled = false }) {
  const [redirecting, setRedirecting] = useState(false);

  const handleClick = () => {
    if (disabled || redirecting) return;
    setRedirecting(true);
    const safeIntent = intent === 'register' ? 'register' : 'login';
    window.location.assign(`${API_BASE}/auth/google/start?intent=${safeIntent}`);
  };

  return (
    <div className="mt-4">
      <div className="relative my-4 flex items-center">
        <div className="flex-1 border-t border-stone-200" />
        <span className="px-3 text-xs font-medium text-brand-muted">or</span>
        <div className="flex-1 border-t border-stone-200" />
      </div>

      <button
        type="button"
        disabled={disabled || redirecting}
        onClick={handleClick}
        className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-brand-text shadow-[0_1px_2px_rgba(36,35,32,0.04)] transition-colors hover:border-stone-400 hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-brand-accent focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-65"
      >
        {redirecting ? (
          <>
            <Icon name="loader" className="h-4 w-4 animate-spin text-brand-primary" />
            <span>Connecting to Google...</span>
          </>
        ) : (
          <>
            <GoogleLogo />
            <span>Continue with Google</span>
          </>
        )}
      </button>
    </div>
  );
}
