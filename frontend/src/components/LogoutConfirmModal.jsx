import { useEffect } from 'react';
import Icon from './icons';

export default function LogoutConfirmModal({
  open,
  loading = false,
  error = '',
  portalLabel = 'Manager Workspace',
  onCancel,
  onConfirm,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) {
        onCancel?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-900/10 p-4"
      onClick={() => !loading && onCancel?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="logout-confirm-title"
        className="w-full max-w-sm overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-berry-50 text-brand-primary ring-1 ring-berry-100">
              <Icon name="logout" className="h-4 w-4" />
            </span>
            <div>
              <h3 id="logout-confirm-title" className="text-sm font-bold text-brand-text">
                Sign out of SpecPilot?
              </h3>
              <p className="mt-0.5 text-xs text-brand-muted">{portalLabel}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => onCancel?.()}
            aria-label="Close sign out confirmation"
            className="rounded-md p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-brand-text disabled:opacity-50"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <p className="text-xs leading-relaxed text-brand-muted">
            Your current session will be ended securely and you will be returned to the sign-in screen.
          </p>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
            >
              <Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-stone-100 bg-stone-50 px-5 py-3.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => onCancel?.()}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-xs font-semibold text-brand-text transition-colors hover:bg-brand-bg disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onConfirm?.()}
            className="inline-flex h-9 min-w-[104px] items-center justify-center gap-1.5 rounded-lg bg-brand-accent px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-70"
          >
            {loading && <Icon name="loader" className="h-3.5 w-3.5 animate-spin" />}
            <span>{loading ? 'Signing out...' : error ? 'Retry Sign Out' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
