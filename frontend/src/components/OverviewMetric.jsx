import { Link } from 'react-router-dom';
import Icon from './icons';

export default function OverviewMetric({ label, value, icon, isText, to, onClick }) {
  const Control = to ? Link : 'button';
  return (
    <Control
      {...(to ? { to } : { type: 'button', onClick })}
      className="group rounded-xl border border-[var(--workspace-tone-border)] bg-white p-4 text-left transition-colors hover:border-[var(--workspace-tone)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
    >
      <span className="flex items-center gap-2 text-sm font-medium text-brand-muted">
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-primary text-white">
          <Icon name={icon} className="h-4 w-4" />
        </span>
        {label}
      </span>
      <span className="mt-3 flex min-h-8 items-center justify-between gap-2">
        <span className={`font-semibold tabular-nums text-brand-text ${isText ? 'text-base' : 'text-2xl'}`}>{value}</span>
        <span aria-hidden="true" className="-rotate-45 text-brand-muted group-hover:text-brand-primary">
          <Icon name="arrowRight" className="h-4 w-4" />
        </span>
      </span>
    </Control>
  );
}
