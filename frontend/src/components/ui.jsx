import Icon from './icons';

const cx = (...c) => c.filter(Boolean).join(' ');

export function Button({ variant = 'primary', size = 'md', icon, children, className, ...props }) {
  const styles = {
    primary: 'bg-brand-accent text-white hover:bg-blue-700 disabled:bg-stone-300',
    secondary: 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-50 disabled:text-stone-300',
    ghost: 'text-stone-600 hover:bg-stone-100',
    danger: 'bg-white text-red-600 border border-red-200 hover:bg-red-50',
    success: 'bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-50',
  };
  const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-9 px-4 text-sm' };
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed',
        styles[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {icon && <Icon name={icon} className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
      {children}
    </button>
  );
}

export function Input({ label, error, className, ...props }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-sm font-medium text-stone-700">{label}</span>}
      <input
        className={cx(
          'h-9 w-full rounded-md border border-stone-200 bg-white px-3 text-sm outline-none transition focus:border-stone-400 focus:ring-2 focus:ring-stone-100',
          error && 'border-red-300',
          className
        )}
        {...props}
      />
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export function Textarea({ label, className, ...props }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-sm font-medium text-stone-700">{label}</span>}
      <textarea
        className={cx(
          'w-full rounded-md border border-stone-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-stone-400 focus:ring-2 focus:ring-stone-100',
          className
        )}
        {...props}
      />
    </label>
  );
}

export function Card({ className, children }) {
  return <div className={cx('rounded-lg border border-stone-200 bg-white', className)}>{children}</div>;
}

export function Badge({ tone = 'slate', children }) {
  const tones = {
    slate: 'bg-stone-100 text-stone-600',
    blue: 'bg-berry-50 text-berry-700',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-mist-50 text-mist-700',
    red: 'bg-red-50 text-red-700',
    violet: 'bg-berry-50 text-berry-700',
  };
  return (
    <span className={cx('inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium', tones[tone])}>
      {children}
    </span>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-stone-500">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon = 'folder', title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 rounded-full bg-stone-100 p-3 text-stone-500">
        <Icon name={icon} className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium text-stone-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-stone-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, tone }) {
  const colors = { amber: 'text-mist-600', red: 'text-red-600', green: 'text-emerald-600' };
  return (
    <Card className="px-4 py-3">
      <p className="text-xs text-stone-500">{label}</p>
      <p className={cx('mt-1 text-2xl font-semibold', colors[tone] || 'text-stone-900')}>{value}</p>
    </Card>
  );
}

export function Modal({ open, title, onClose, children }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/10 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-stone-900">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600">
            <Icon name="x" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export { cx };
