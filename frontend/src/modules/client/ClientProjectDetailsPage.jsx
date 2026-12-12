import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function ClientProjectDetailsPage() {
  const { activeProject, projects, setActiveProjectId, files, requirements } = useOutletContext();

  if (!activeProject) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <p className="text-sm font-semibold text-[#172B4D]">No project assigned yet.</p>
        <p className="mt-1 text-xs text-[#64748B]">
          When a Manager invites you to a project, its details will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Project Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#F4F6F9] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#1E4F91] ring-1 ring-slate-200">
                {activeProject.projectId}
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#1E4F91]">
                {activeProject.status}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-[#172B4D]">{activeProject.name}</h2>
          </div>
          <div className="text-right text-xs text-[#64748B]">
            <p>Created on</p>
            <p className="mt-0.5 font-semibold text-[#172B4D]">{formatDate(activeProject.createdAt)}</p>
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Project Description &amp; Business Problem
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#172B4D]">{activeProject.description}</p>
        </div>

        <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <div className="rounded-lg bg-[#F8FAFC] p-3.5 ring-1 ring-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Assigned Manager</p>
            <p className="mt-1 text-sm font-bold text-[#172B4D]">{activeProject.manager.name}</p>
            <p className="mt-0.5 text-xs text-[#64748B]">{activeProject.manager.email}</p>
          </div>
          <div className="rounded-lg bg-[#F8FAFC] p-3.5 ring-1 ring-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Consultation Status</p>
            <p className="mt-1 text-sm font-bold text-[#172B4D]">{activeProject.consultationStatus}</p>
            <p className="mt-0.5 text-xs text-[#64748B]">Managed with your Requirements Manager</p>
          </div>
          <div className="rounded-lg bg-[#F8FAFC] p-3.5 ring-1 ring-slate-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Workspace Summary</p>
            <p className="mt-1 text-sm font-bold text-[#172B4D]">
              {files.length} files &bull; {requirements.length} shared requirements
            </p>
            <p className="mt-0.5 text-xs text-[#64748B]">Client read-only &amp; upload access</p>
          </div>
        </div>
      </section>

      {/* Client Access Scope */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold text-[#172B4D]">Your Client Workspace Permissions</h3>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Access is scoped strictly to projects where you have been explicitly invited by a Manager.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            ['checkCircle', 'Upload requirement documents (PDF, DOCX, TXT) and images (PNG, JPG, JPEG)'],
            ['checkCircle', 'Participate in AI Consultation sessions and share project context'],
            ['checkCircle', 'Review approved requirements explicitly shared by your Manager (read-only)'],
            ['lock', 'Internal Manager reviews, drafts, and other client projects remain private'],
          ].map(([icon, text]) => (
            <div key={text} className="flex items-start gap-2.5 rounded-lg bg-[#F4F6F9] p-3 text-xs text-[#172B4D]">
              <Icon
                name={icon}
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  icon === 'checkCircle' ? 'text-[#1E4F91]' : 'text-[#64748B]'
                }`}
              />
              <span>{text}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Authorized Projects List (when invited to multiple projects) */}
      {projects.length > 1 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-sm font-bold text-[#172B4D]">Your Authorized Projects ({projects.length})</h3>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Switch between projects you have been explicitly invited to access.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {projects.map((proj) => {
              const selected = proj.projectId === activeProject.projectId;
              return (
                <button
                  key={proj.projectId}
                  type="button"
                  onClick={() => setActiveProjectId(proj.projectId)}
                  className={`rounded-lg border p-4 text-left transition-colors ${
                    selected
                      ? 'border-[#1E4F91] bg-blue-50/40 ring-1 ring-[#1E4F91]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#1E4F91]">{proj.projectId}</span>
                    {selected && (
                      <span className="rounded bg-[#1E4F91] px-2 py-0.5 text-[10px] font-semibold text-white">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-[#172B4D]">{proj.name}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-[#64748B]">{proj.description}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
