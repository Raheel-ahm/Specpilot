import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './icons';

const NotificationContext = createContext(null);

const TYPE_CONFIG = {
  success: {
    icon: 'checkCircle',
    iconClass: 'text-emerald-600',
    progressClass: 'bg-brand-primary',
    defaultDuration: 4000,
    role: 'status',
  },
  error: {
    icon: 'alert',
    iconClass: 'text-red-600',
    progressClass: 'bg-red-600',
    defaultDuration: 5000,
    role: 'alert',
  },
  warning: {
    icon: 'alert',
    iconClass: 'text-mist-600',
    progressClass: 'bg-mist-500',
    defaultDuration: 4500,
    role: 'alert',
  },
  info: {
    icon: 'shieldCheck',
    iconClass: 'text-brand-primary',
    progressClass: 'bg-brand-primary',
    defaultDuration: 4000,
    role: 'status',
  },
};

function ToastItem({ toast, onRemove }) {
  const [exiting, setExiting] = useState(false);
  const timerRef = useRef(null);
  const exitTimerRef = useRef(null);

  const config = TYPE_CONFIG[toast.type] || TYPE_CONFIG.info;
  const duration = toast.duration ?? config.defaultDuration;

  const triggerDismiss = useCallback(() => {
    if (exiting) return;
    setExiting(true);
    clearTimeout(timerRef.current);
    exitTimerRef.current = setTimeout(() => {
      onRemove(toast.id);
    }, 220);
  }, [exiting, onRemove, toast.id]);

  useEffect(() => {
    if (duration > 0) {
      timerRef.current = setTimeout(triggerDismiss, duration);
    }
    return () => {
      clearTimeout(timerRef.current);
      clearTimeout(exitTimerRef.current);
    };
  }, [duration, triggerDismiss]);

  return (
    <div
      role={config.role}
      aria-live={config.role === 'alert' ? 'assertive' : 'polite'}
      data-testid={`toast-${toast.type}`}
      className={`pointer-events-auto relative w-full overflow-hidden rounded-[10px] border border-stone-200/90 bg-white shadow-[0_10px_28px_rgba(36,35,32,0.12)] sm:w-[344px] ${
        exiting ? 'toast-exit' : 'toast-enter'
      }`}
    >
      <div className="flex items-start gap-3 px-4 py-3.5">
        <span className={`mt-0.5 shrink-0 ${config.iconClass}`}>
          <Icon name={config.icon} className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>

        <div className="min-w-0 flex-1">
          {toast.title && (
            <p className="text-[13px] font-semibold leading-snug text-brand-text">{toast.title}</p>
          )}
          {toast.message && (
            <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">{toast.message}</p>
          )}
        </div>

        <button
          type="button"
          onClick={triggerDismiss}
          aria-label="Close notification"
          className="-mr-1 -mt-0.5 shrink-0 rounded-md p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-brand-text"
        >
          <Icon name="x" className="h-3.5 w-3.5" />
        </button>
      </div>

      {duration > 0 && (
        <div className="h-[3px] w-full bg-stone-100">
          <div
            className={`toast-progress h-full ${config.progressClass}`}
            style={{ animationDuration: `${duration}ms` }}
          />
        </div>
      )}
    </div>
  );
}

export function NotificationProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idCounter = useRef(0);

  const remove = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const show = useCallback(({ type = 'info', title, message, duration }) => {
    if (!title && !message) return null;
    idCounter.current += 1;
    const id = `toast_${Date.now()}_${idCounter.current}`;
    setToasts((prev) => {
      // Avoid duplicate identical notifications stacking back-to-back
      const filtered = prev.filter((t) => !(t.type === type && t.title === title && t.message === message));
      return [...filtered.slice(-3), { id, type, title, message, duration }];
    });
    return id;
  }, []);

  const api = useMemo(
    () => ({
      show,
      remove,
      success: (title, message, duration = 4000) => show({ type: 'success', title, message, duration }),
      error: (title, message, duration = 5000) => show({ type: 'error', title, message, duration }),
      warning: (title, message, duration = 4500) => show({ type: 'warning', title, message, duration }),
      info: (title, message, duration = 4000) => show({ type: 'info', title, message, duration }),
    }),
    [show, remove]
  );

  return (
    <NotificationContext.Provider value={api}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 left-4 right-4 z-50 flex flex-col gap-2.5 sm:bottom-auto sm:left-auto sm:right-5 sm:top-[76px] sm:w-[344px]"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onRemove={remove} />
        ))}
      </div>
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return ctx;
}
