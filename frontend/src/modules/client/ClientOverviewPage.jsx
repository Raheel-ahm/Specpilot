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
  const { clientUser, activeProject, files, requirements, activity } = useOutletContext();

  const docsCount = files.filter((f) => f.category === 'document').length;
  const imagesCount = files.filter((f) => f.category === 'image').length;

  const stats = [
    { label: 'Uploaded Documents', value: docsCount, icon: 'file', to: '../documents' },
    { label: 'Uploaded Images', value: imagesCount, icon: 'image', to: '../documents' },
    { label: 'Shared Requirements', value: requirements.length, icon: 'review', to: '../requirements' },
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
      {/* Compact Welcome & Assigned Project Banner */}
      <section className="rounded-xl border border-[#1E4F91]/15 bg-[#1E4F91] px-6 py-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-xs font-semibold text-white ring-1 ring-white/20">
                {activeProject?.projectId || 'UNASSIGNED'}
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-blue-100">
                Status: {activeProject?.status || 'Active'}
              </span>
            </div>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight">
              Welcome back, {clientUser?.name}
            </h2>
            <p className="mt-1 text-sm font-medium text-blue-100">
              {activeProject?.name || 'No assigned project selected'}
            </p>
            {activeProject?.description && (
              <p className="mt-1.5 text-xs leading-relaxed text-blue-100/90">
                {activeProject.description}
              </p>
            )}
          </div>

          {activeProject?.manager && (
            <div className="rounded-lg border border-white/15 bg-[#163B70]/70 px-4 py-3 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                Project Manager
              </p>
              <p className="mt-1 font-semibold text-white">{activeProject.manager.name}</p>
              <p className="mt-0.5 text-blue-200">{activeProject.manager.email}</p>
            </div>
          )}
        </div>
      </section>

      {/* Compact 4-Metric Summary Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Link
            key={s.label}
            to={s.to}
            className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-[#3478C5]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#64748B]">{s.label}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F4F6F9] text-[#1E4F91] transition-colors group-hover:bg-blue-50">
                <Icon name={s.icon} className="h-4 w-4" />
              </span>
            </div>
            <p
              className={`mt-2.5 font-bold text-[#172B4D] ${
                s.isText ? 'text-base leading-snug' : 'text-2xl'
              }`}
            >
              {s.value}
            </p>
          </Link>
        ))}
      </section>

      {/* Lower Two-Column Compact Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Project Activity */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#172B4D]">Recent Project Activity</h3>
              <p className="mt-0.5 text-xs text-[#64748B]">Latest updates in your assigned project</p>
            </div>
          </div>

          {activity.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">No recent activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activity.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F4F6F9] text-[#1E4F91]">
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
                    <p className="break-words text-xs font-semibold text-[#172B4D]">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">{formatDate(item.timestamp)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick Actions */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-[#172B4D]">Workspace Actions</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">Common tasks for your project</p>
          </div>

          <div className="space-y-2.5">
            <Link
              to="../documents"
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-3 transition-colors hover:border-[#3478C5] hover:bg-blue-50/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#1E4F91] ring-1 ring-slate-200">
                  <Icon name="upload" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#172B4D]">Upload Documents &amp; Images</p>
                  <p className="text-[11px] text-[#64748B]">PDF, DOCX, Excel, TXT/CSV, or requirement images</p>
                </div>
              </div>
              <Icon name="chevronRight" className="h-4 w-4 text-slate-400" />
            </Link>

            <Link
              to="../consultation"
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-3 transition-colors hover:border-[#3478C5] hover:bg-blue-50/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#1E4F91] ring-1 ring-slate-200">
                  <Icon name="chat" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#172B4D]">Open AI Consultation</p>
                  <p className="text-[11px] text-[#64748B]">Clarify goals and review consultation history</p>
                </div>
              </div>
              <Icon name="chevronRight" className="h-4 w-4 text-slate-400" />
            </Link>

            <Link
              to="../requirements"
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-3 transition-colors hover:border-[#3478C5] hover:bg-blue-50/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#1E4F91] ring-1 ring-slate-200">
                  <Icon name="file" className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#172B4D]">View Shared Requirements</p>
                  <p className="text-[11px] text-[#64748B]">Read-only approved requirements from Manager</p>
                </div>
              </div>
              <Icon name="chevronRight" className="h-4 w-4 text-slate-400" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
