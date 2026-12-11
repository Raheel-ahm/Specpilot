import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router-dom';
import { getProject } from '../services/store';
import Icon from './icons';
import { cx } from './ui';

export const NAV = [
  { group: 'Gather', items: [
    { to: 'consultation', label: 'Consultation', icon: 'chat', code: '7.2' },
    { to: 'upload', label: 'Upload documents', icon: 'upload', code: '7.3' },
  ]},
  { group: 'Analyse', items: [
    { to: 'nlp', label: 'NLP results', icon: 'cpu', code: '7.4' },
    { to: 'review', label: 'Review', icon: 'review', code: '7.6' },
  ]},
  { group: 'Generate', later: true, items: [
    { to: 'validation', label: 'Validation', icon: 'shield', code: '7.5' },
    { to: 'srs', label: 'SRS and RTM', icon: 'file', code: '7.7' },
    { to: 'uml', label: 'UML studio', icon: 'diagram', code: '7.8' },
    { to: 'stories', label: 'Agile stories', icon: 'kanban', code: '7.9' },
    { to: 'tests', label: 'Test cases', icon: 'flask', code: '7.10' },
    { to: 'versions', label: 'Versions', icon: 'branch', code: '7.11' },
  ]},
];

export default function ProjectLayout() {
  const { projectId } = useParams();
  const [project, setProject] = useState(null);

  useEffect(() => {
    getProject(projectId).then(setProject);
  }, [projectId]);

  return (
    <div className="flex">
      <aside className="sticky top-14 h-[calc(100vh-3.5rem)] w-60 shrink-0 overflow-y-auto border-r border-slate-200 bg-white px-3 py-4">
        <Link to="/projects" className="mb-3 flex items-center gap-1 px-2 text-xs text-slate-500 hover:text-slate-900">
          <Icon name="chevronLeft" className="h-3.5 w-3.5" />
          All projects
        </Link>
        <div className="mb-5 px-2">
          <p className="truncate text-sm font-semibold text-slate-900">{project?.name || 'Loading...'}</p>
          <p className="font-mono text-xs text-slate-400">{projectId}</p>
        </div>
        {NAV.map((g) => (
          <div key={g.group} className="mb-4">
            <p className="mb-1 px-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">{g.group}</p>
            {g.items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                className={({ isActive }) =>
                  cx(
                    'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors',
                    isActive ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-600 hover:bg-slate-50',
                    g.later && !isActive && 'text-slate-400'
                  )
                }
              >
                <Icon name={it.icon} />
                <span className="flex-1">{it.label}</span>
                {g.later && <Icon name="lock" className="h-3 w-3 text-slate-300" />}
              </NavLink>
            ))}
          </div>
        ))}
      </aside>
      <main className="min-w-0 flex-1 px-8 py-7">
        <Outlet context={{ project }} />
      </main>
    </div>
  );
}
