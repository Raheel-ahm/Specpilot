import OverviewMetric from '../../components/OverviewMetric';
import { Link, useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ClientOverviewPage() {
  const { clientUser, activeProject, files, requirements, activity, refreshWorkspace, refreshing, isDevPreview } = useOutletContext();

  const docsCount = activeProject?.documentsCount ?? files.filter((f) => f.category === 'document').length;
  const imagesCount = activeProject?.imagesCount ?? files.filter((f) => f.category === 'image').length;

  const stats = [
    { label: 'Uploaded Documents', value: docsCount, icon: 'file', to: '../documents' },
    { label: 'Uploaded Images', value: imagesCount, icon: 'image', to: '../documents' },
    { label: 'Shared Requirements', value: activeProject?.sharedRequirementsCount ?? requirements.length, icon: 'review', to: '../requirements' },
    {
      label: 'Consultation Status',
      value: activeProject?.consultationStatus || 'Pending',
      icon: 'chat',
      to: '../consultation',
      isText: true,
    },
  ];

  return (
    <div className="space-y-6">
      <header className="overview-welcome flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 text-white sm:p-6">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight">Welcome back, {clientUser?.name?.trim().split(' ')[0] || 'client'}</h2>
          <p className="mt-1 text-sm text-brand-muted">
            {activeProject ? 'Share your project ideas, upload files and review requirements.' : 'Your assigned projects will appear here.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isDevPreview && (
            <button type="button" aria-label="Refresh workspace" title="Refresh workspace"
              className="grid h-10 w-10 place-items-center rounded-lg border border-stone-200 bg-white text-brand-primary hover:bg-[var(--workspace-tone-surface)]"
              disabled={refreshing} onClick={refreshWorkspace}>
              <Icon name="refresh" className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />
            </button>
          )}
          {activeProject && (
            <Link to="../documents" className="inline-flex items-center gap-2 rounded-lg dashboard-action px-4 py-2.5 text-sm font-semibold text-white shadow-sm ring-1 ring-white/40 ">
              <Icon name="plus" className="h-4 w-4" /> Upload files
            </Link>
          )}
        </div>
      </header>

      {/* Compact 4-Metric Summary Strip */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <OverviewMetric key={s.label} {...s} />
        ))}
      </section>

      {/* Lower Two-Column Compact Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Project Activity */}
        <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="mb-4 flex items-center justify-between border-b border-stone-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-brand-text">Recent Project Activity</h3>
              <p className="mt-0.5 text-xs text-brand-muted">Latest updates in your assigned project</p>
            </div>
          </div>

          {activity.length === 0 ? (
            <p className="py-6 text-center text-xs text-brand-muted">No recent activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {activity.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-bg text-brand-primary">
                    <Icon
                      name={
                        item.type === 'files'
                          ? 'upload'
                          : item.type === 'requirements'
                          ? 'file'
                          : 'shieldCheck'
                      }
                      className="h-3.5 w-3.5"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-xs font-semibold text-brand-text">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-brand-muted">{formatDate(item.timestamp)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick Actions */}
        <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="mb-4 border-b border-stone-100 pb-3">
            <h3 className="text-sm font-bold text-brand-text">Workspace Actions</h3>
            <p className="mt-0.5 text-xs text-brand-muted">Common tasks for your project</p>
          </div>

          <div className="space-y-2.5">
            <Link
              to="../documents"
              className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 transition-colors hover:border-brand-accent hover:bg-berry-50/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-brand-primary ring-1 ring-stone-200">
                  <Icon name="upload" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-brand-text">Upload Documents &amp; Images</p>
                  <p className="text-[11px] text-brand-muted">PDF, DOCX, Excel, TXT/CSV, or requirement images</p>
                </div>
              </div>
              <Icon name="chevronRight" className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              to="../consultation"
              className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 transition-colors hover:border-brand-accent hover:bg-berry-50/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-brand-primary ring-1 ring-stone-200">
                  <Icon name="chat" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-brand-text">Open AI Consultation</p>
                  <p className="text-[11px] text-brand-muted">Clarify goals and review consultation history</p>
                </div>
              </div>
              <Icon name="chevronRight" className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              to="../requirements"
              className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 transition-colors hover:border-brand-accent hover:bg-berry-50/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-brand-primary ring-1 ring-stone-200">
                  <Icon name="file" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-brand-text">View Shared Requirements</p>
                  <p className="text-[11px] text-brand-muted">Read-only approved requirements from Manager</p>
                </div>
              </div>
              <Icon name="chevronRight" className="h-4 w-4 text-stone-400" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
