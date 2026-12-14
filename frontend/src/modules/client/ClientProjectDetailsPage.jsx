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
      <div className="rounded-xl border border-stone-200 bg-white p-10 text-center shadow-sm">
        <p className="text-sm font-semibold text-brand-text">No project assigned yet.</p>
        <p className="mt-1 text-xs text-brand-muted">
          When a Manager invites you to a project, its details will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Project Card */}
      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-brand-bg px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-primary ring-1 ring-stone-200">
                {activeProject.projectId}
              </span>
              <span className="rounded-full bg-berry-50 px-2.5 py-0.5 text-xs font-semibold text-brand-primary">
                {activeProject.status}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-brand-text">{activeProject.name}</h2>
          </div>
          <div className="text-right text-xs text-brand-muted">
            <p>Created on</p>
            <p className="mt-0.5 font-semibold text-brand-text">{formatDate(activeProject.createdAt)}</p>
          </div>
        </div>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
            Project Description &amp; Business Problem
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-brand-text">{activeProject.description}</p>
        </div>

        <div className="mt-6 grid gap-4 border-t border-stone-100 pt-5 sm:grid-cols-3">
          <div className="rounded-lg bg-stone-50 p-3.5 ring-1 ring-stone-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-muted">Assigned Manager</p>
            <p className="mt-1 text-sm font-bold text-brand-text">{activeProject.manager.name}</p>
            <p className="mt-0.5 text-xs text-brand-muted">{activeProject.manager.email}</p>
          </div>
          <div className="rounded-lg bg-stone-50 p-3.5 ring-1 ring-stone-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-muted">Consultation Status</p>
            <p className="mt-1 text-sm font-bold text-brand-text">{activeProject.consultationStatus}</p>
            <p className="mt-0.5 text-xs text-brand-muted">Managed with your Requirements Manager</p>
          </div>
          <div className="rounded-lg bg-stone-50 p-3.5 ring-1 ring-stone-200/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-muted">Workspace Summary</p>
            <p className="mt-1 text-sm font-bold text-brand-text">
              {activeProject?.filesCount ?? files.length} files &bull; {activeProject?.sharedRequirementsCount ?? requirements.length} shared requirements
            </p>
            <p className="mt-0.5 text-xs text-brand-muted">Client read-only &amp; upload access</p>
          </div>
        </div>
      </section>

      {/* Client Access Scope */}
      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <h3 className="text-sm font-bold text-brand-text">Your Client Workspace Permissions</h3>
        <p className="mt-0.5 text-xs text-brand-muted">
          Access is scoped strictly to projects where you have been explicitly invited by a Manager.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            ['checkCircle', 'Upload requirement documents (PDF, DOCX, TXT) and images (PNG, JPG, JPEG)'],
            ['checkCircle', 'Participate in AI Consultation sessions and share project context'],
            ['checkCircle', 'Review approved requirements explicitly shared by your Manager (read-only)'],
            ['lock', 'Internal Manager reviews, drafts, and other client projects remain private'],
          ].map(([icon, text]) => (
            <div key={text} className="flex items-start gap-2.5 rounded-lg bg-brand-bg p-3 text-xs text-brand-text">
              <Icon
                name={icon}
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  icon === 'checkCircle' ? 'text-brand-primary' : 'text-brand-muted'
                }`}
              />
              <span>{text}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Authorized Projects List (when invited to multiple projects) */}
      {projects.length > 1 && (
        <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
          <h3 className="text-sm font-bold text-brand-text">Your Authorized Projects ({projects.length})</h3>
          <p className="mt-0.5 text-xs text-brand-muted">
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
                      ? 'border-brand-primary bg-berry-50/40 ring-1 ring-brand-primary'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-primary">{proj.projectId}</span>
                    {selected && (
                      <span className="rounded bg-brand-primary px-2 py-0.5 text-[10px] font-semibold text-white">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-brand-text">{proj.name}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-brand-muted">{proj.description}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
