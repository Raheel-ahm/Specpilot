import Icon from '../../components/icons';

const panel = 'min-w-0 overflow-hidden rounded-xl border border-stone-200 bg-white';
const icons = { project: 'folder', invitation: 'mail', files: 'file', requirements: 'review', consultation: 'chat' };

export function reviewSummary(projects) {
  const sum = field => projects.reduce((n, p) => n + (p.reviews?.[field] || 0), 0);
  const total = sum('total');
  const pending = sum('pending');
  const rejected = sum('rejected');
  return { total, pending, rejected, approved: total - pending - rejected };
}

export function ReviewBreakdown({ projects }) {
  const { total, pending, rejected, approved } = reviewSummary(projects);
  const percent = value => total ? 100 * value / total : 0;
  const approvedEnd = percent(approved);
  const pendingEnd = percent(approved + pending);
  return (
    <section className={panel + ' p-5'}>
      <h3 className="font-semibold">Requirements by status</h3>
      <div className="mt-4 flex items-center gap-5">
        <div className="grid h-24 w-24 shrink-0 place-items-center rounded-full bg-stone-100"
          style={{ backgroundImage: total ? `conic-gradient(var(--review-approved) ${approvedEnd}%, var(--review-pending) ${approvedEnd}% ${pendingEnd}%, var(--review-rejected) ${pendingEnd}% 100%)` : undefined }}>
          <div className="grid h-[74px] w-[74px] place-content-center rounded-full bg-white text-center">
            <strong className="text-xl">{total}</strong>
            <span className="text-xs text-brand-muted">Total</span>
          </div>
        </div>
        <dl className="min-w-0 flex-1 space-y-3 text-xs">
          {[['Accepted / edited', approved, 'bg-[var(--review-approved)]'], ['Pending', pending, 'bg-[var(--review-pending)]'], ['Rejected', rejected, 'bg-[var(--review-rejected)]']].map(([label, value, color]) => (
            <div key={label} className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-2"><span className={'h-2 w-2 shrink-0 rounded-full ' + color} />{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function ActivityFeed({ projects, openReview }) {
  const events = projects.flatMap(p => (p.recentActivity || []).map(event => ({ ...event, project: p })))
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 5);
  if (!events.length) return null;
  return (
    <section className={panel}>
      <h3 className="border-b border-stone-100 px-5 py-4 font-semibold">Recent project activity</h3>
      {events.map(({ project, category, timestamp, message }, index) => (
        <button key={index} onClick={() => openReview(project.projectId)}
          className="flex w-full items-start gap-3 border-b border-stone-100 px-5 py-3 text-left last:border-0">
          <Icon name={icons[category] || 'folder'} className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm">{message}</span>
            <span className="mt-1 block text-xs text-brand-muted">{project.name} · {new Date(timestamp).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
          </span>
          <Icon name="chevronRight" className="mt-1 h-4 w-4 shrink-0 text-brand-muted" />
        </button>
      ))}
    </section>
  );
}
