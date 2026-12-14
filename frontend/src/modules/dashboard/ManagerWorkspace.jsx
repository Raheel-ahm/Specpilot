import OverviewMetric from '../../components/OverviewMetric';
import { clearWorkspaceCache } from '../../api/workspaceCache';
import WorkspaceLoader from '../../components/WorkspaceLoader';
import { ActivityFeed, ReviewBreakdown, reviewSummary } from './WorkspaceInsights';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { cachedProjects, listProjects } from '../../services/projectsApi';
import { buildDirectory } from './clientDirectory';
import ProjectImages from './ProjectImages';

const count = (n, label) => `${n} ${label}${n === 1 ? '' : 's'}`;
const panel = 'min-w-0 overflow-hidden rounded-xl border border-stone-200 bg-white';
const link = 'text-xs font-semibold text-brand-primary hover:underline';

function ClientProjectLink({ code }) {
  const [status, setStatus] = useState('');
  const url = new URL('/client/dashboard/project', window.location.origin);
  url.searchParams.set('project', code);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus('Copied');
    } catch {
      setStatus('Select the link and copy it manually.');
    }
  }
  return (
    <div className="mt-4 rounded-lg bg-[var(--workspace-tone-surface)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">Client project link</span>
        <button type="button" className={link} onClick={copy}>Copy link</button>
      </div>
      <a href={url.href} target="_blank" rel="noopener noreferrer"
        className="mt-2 block break-all text-xs text-brand-primary underline">{url.href}</a>
      <p role="status" className="mt-1 text-xs text-brand-muted">{status || 'Requires sign-in with an assigned client account.'}</p>
    </div>
  );
}

function Heading({ title, action, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-2 border-b px-5 py-4 text-left hover:bg-[var(--workspace-tone-surface)]">
      <span className="min-w-0 break-words font-semibold">{title}</span>
      <span className={link + ' shrink-0'}>{action} →</span>
    </button>
  );
}

export default function ManagerWorkspace({ page, clientKey, name, openPage, openReview }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [projects, setProjects] = useState(cachedProjects);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setRefreshing(true);
    listProjects().then(data => {
      if (current) setProjects(data.projects);
    }).catch(() => { if (current) setError(true); }).finally(() => { if (current) setRefreshing(false); });
    return () => { current = false; };
  }, [attempt]);

  if (error) return <div role="alert">Could not load projects. <button className={link} onClick={() => { setError(false); setAttempt(n => n + 1); }}>Try again</button></div>;
  if (!projects) return <WorkspaceLoader />;

  const overview = page === 'overview';
  const { clients, contacts } = buildDirectory(projects);
  const invited = clients.filter(c => c.pending).length;
  const clientList = overview ? clients.slice(0, 3) : clients.filter(c => {
    if (filter !== 'All' && c.pending !== (filter === 'Invited')) return false;
    return [c.name, c.email, ...c.projects.map(p => p.name)].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const selected = !overview && clientKey && clients.find(c => c.routeId === clientKey);
  const directory = !overview && !clientKey;
  if (clientKey && !selected) return (
    <section className={panel + ' p-5'}>
      <p>This client is no longer in your directory.</p>
      <button className={link} onClick={() => openPage('clients')}>Back to clients</button>
    </section>
  );
  const showClient = client => openPage('clients', client.routeId);
  const scope = overview ? projects : selected?.projects || [];
  const projectList = overview ? projects.slice(0, 3) : scope;
  const queue = scope.filter(p => p.reviews?.pending).sort((a,b) => b.reviews.pending - a.reviews.pending);
  const { total, pending } = reviewSummary(scope);
  const documents = scope.reduce((n, p) => n + (p.documentsCount || 0), 0);
  const images = scope.reduce((n, p) => n + (p.imagesCount || 0), 0);
  const stats = [
    ['Projects', projects.length, 'folder', () => openPage('projects')],
    ['Clients', clients.length, 'clients', () => openPage('clients')],
    ['Pending review', pending, 'clock', () => document.getElementById('review-queue')?.focus()],
    ['Reviewed', total ? Math.round(100 * (total - pending) / total) + '%' : '—', 'review', () => openPage('requirements')],
  ];

  const refreshButton = (
    <button type="button" aria-label="Refresh project data" title="Refresh project data"
      className="grid h-10 w-10 place-items-center rounded-lg border border-stone-200 bg-white text-brand-primary hover:bg-[var(--workspace-tone-surface)]"
      disabled={refreshing} onClick={() => { clearWorkspaceCache(); setAttempt(n => n + 1); }}>
      <Icon name="refresh" className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />
    </button>
  );

  return (
    <div className="space-y-6">
      {overview && (
        <>
          <header className="overview-welcome flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 text-white sm:p-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">Welcome back, {name?.trim().split(' ')[0] || 'manager'}</h2>
              <p className="mt-1 text-sm text-brand-muted">
                {pending ? `${count(pending, 'requirement')} awaiting review across ${count(queue.length, 'project')}.`
                  : 'Turn client uploads into clear requirements and share them for feedback.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {refreshButton}
              <button className="inline-flex items-center gap-2 rounded-lg dashboard-action px-4 py-2.5 text-sm font-semibold text-white shadow-sm ring-1 ring-white/40 "
              onClick={() => openPage('create')}><Icon name="plus" className="h-4 w-4" /> New project</button>
            </div>
          </header>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map(([label, value, icon, action]) => (
              <OverviewMetric key={label} label={label} value={value} icon={icon} onClick={action} />
            ))}
          </div>
        </>
      )}
      {selected && (
        <section className={panel + ' p-5'}>
          <button className={link} onClick={() => openPage('clients')}>← Back to clients</button>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-dark text-lg font-bold text-white">
              {selected.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}
            </span>
            <div className="min-w-0 flex-1 break-words">
              <h2 className="text-xl font-bold">{selected.name}</h2>
              <p className="text-sm text-brand-muted">{selected.email}</p>
              <p className="mt-1 text-xs font-semibold text-brand-primary">{selected.pending ? 'Invited' : 'Connected'} · {count(scope.length, 'project')}</p>
            </div>
            {refreshButton}
          </div>
        </section>
      )}
      {directory && (
        <section className="brand-depth flex flex-wrap items-center justify-between gap-4 rounded-xl border border-berry-100 px-5 py-4">
          <div>
            <h2 className="text-xl font-bold">Client directory</h2>
            <p className="mt-1 text-sm text-brand-muted">{clients.length - invited} connected · {invited} invited · {count(projects.length, 'project')} in your workspace</p>
          </div>
          <div className="flex items-center gap-2">
              {refreshButton}
              <button className="inline-flex items-center gap-2 rounded-lg workspace-accent px-4 py-2 text-sm font-semibold text-white" onClick={() => openPage('create')}>
            <Icon name="plus" className="h-4 w-4" /> Invite with new project
          </button>
            </div>
        </section>
      )}
      <div className={directory ? '' : 'grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}>
        <div className="min-w-0 space-y-5">
          {directory && (
            <section className={panel}>
              <div className="space-y-3 border-b border-stone-100 p-4">
                <input type="search" aria-label="Find a client or project" placeholder="Search name, email or project" value={query}
                  onChange={e => setQuery(e.target.value)} className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm focus:outline-brand-primary" />
                <div className="flex flex-wrap gap-2">
                  {['All', 'Connected', 'Invited'].map((label,i) => (
                    <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold text-brand-muted hover:bg-[var(--workspace-tone-surface)] aria-pressed:bg-berry-100 aria-pressed:text-brand-dark">
                      {label} {[clients.length, clients.length - invited, invited][i]}
                    </button>
                  ))}
                </div>
              </div>
              {!clientList.length && <p className="p-5 text-sm text-brand-muted">{clients.length ? 'No matching clients. Try another name or filter.' : 'Create a project to invite your first client.'}</p>}
              <div>
              {clientList.map(c => (
                <button key={c.key} onClick={() => showClient(c)}
                  className="flex w-full items-center gap-3 border-b border-stone-100 px-5 py-4 text-left last:border-0 aria-pressed:bg-[var(--workspace-tone-surface)]">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-dark text-sm font-semibold text-white">
                    {c.name.split(/\s+/).slice(0,2).map(w => w[0]).join('').toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{c.name}</span>
                    <span className="block truncate text-xs text-brand-muted">{c.email}</span>
                  </span>
                  <span className="text-right text-xs">
                    <span className="block font-semibold text-brand-primary">{count(c.projects.length, 'project')}</span>
                    {c.pending ? 'Invited' : 'Connected'}
                  </span>
                  <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-brand-muted" />
                </button>
              ))}
              </div>
            </section>
          )}
          {(overview || selected) && (
          <section className={panel}>
            <Heading title={overview ? 'Recent projects' : selected.name + ' · ' + count(projectList.length, 'project')} action="All projects" onClick={() => openPage('projects')} />
            {!projectList.length && <button onClick={() => openPage('projects')} className="p-5 text-sm text-berry-800">Create a project to get started →</button>}
            {projectList.map(p => (
              <article key={p.projectId} className="border-b border-stone-100 px-5 py-4 last:border-0">
                <button className="group block w-full text-left" onClick={() => openReview(p.projectId)}>
                  <span className="flex items-center justify-between gap-3">
                    <span className="min-w-0 break-words text-sm font-bold">{p.name}</span>
                    <span className="shrink-0 text-xs font-medium text-brand-primary">Review →</span>
                  </span>
                  {p.description && <span className="mt-1 line-clamp-2 break-words text-sm text-brand-muted">{p.description}</span>}
                  <span className="mt-2 block text-xs text-brand-muted">{p.projectId} · {p.status} · {count(p.filesCount || 0, 'file')}</span>
                </button>
                {!!p.reviews?.total && (
                  <button onClick={() => openReview(p.projectId)} className="mt-3 flex w-full items-center gap-3 text-xs text-brand-muted">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                      <span className="block h-full rounded-full bg-[var(--review-approved)]" style={{width: (1 - p.reviews.pending / p.reviews.total) * 100 + '%'}} />
                    </span>
                    {p.reviews.total - p.reviews.pending} of {p.reviews.total} reviewed
                  </button>
                )}
                {selected && <ClientProjectLink code={p.projectId} />}
                {overview && <div className="mt-2 flex flex-wrap gap-2">
                  {contacts.get(p.projectId).map(({ client, pending }) => (
                    <button key={client.key} className={link + ' break-all rounded-md bg-[var(--workspace-tone-surface)] px-2 py-1'} onClick={() => showClient(client)}>
                      {client.name}{pending && ' · Invited'}
                    </button>
                  ))}
                  {!contacts.get(p.projectId).length && <span className="text-xs text-brand-muted">No assigned client</span>}
                </div>}
              </article>
            ))}
          </section>
          )}
          {!directory && <ActivityFeed projects={scope} openReview={openReview} />}
        </div>
        <div className="min-w-0 space-y-5">
          {(overview || selected) && (
            <>
              <ReviewBreakdown projects={scope} />
              <section className={panel + ' px-5 py-4'}>
                <h3 className="font-semibold">Project uploads</h3>
                <div className="mt-3 grid grid-cols-2 divide-x text-sm">
                  <span className="flex items-center gap-2"><Icon name="file" className="h-4 w-4 text-brand-primary" />{count(documents, 'document')}</span>
                  <span className="flex items-center gap-2 pl-3"><Icon name="image" className="h-4 w-4 text-brand-primary" />{count(images, 'image')}</span>
                </div>
              </section>
            </>
          )}
          {(overview || selected) && (
            <section id="review-queue" tabIndex={-1} className={panel + ' scroll-mt-20 focus:outline-berry-400'}>
              <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
                <h3 className="font-semibold">Review queue</h3>
                <span className="rounded-full bg-[var(--workspace-tone-surface)] px-2 py-1 text-xs font-semibold text-berry-800">{pending} pending</span>
              </div>
              {queue.length ? (
                <div className="max-h-60 overflow-y-auto">
                  {queue.map(p => (
                    <button key={p.projectId} onClick={() => openReview(p.projectId, true)}
                      className="flex w-full items-center gap-3 border-b border-stone-100 px-5 py-3 text-left text-sm last:border-0">
                      <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                      <span className="text-xs text-brand-muted">{p.reviews.pending} pending</span>
                      <Icon name="arrowRight" className="h-4 w-4 text-brand-primary" />
                    </button>
                  ))}
                </div>
              ) : <p className="px-5 py-4 text-sm text-brand-muted">No requirements waiting for review.</p>}
            </section>
          )}
          {overview && (
          <section className={panel}>
            <Heading title="Clients" action="All clients" onClick={() => openPage('clients')} />
            {!clients.length && <button onClick={() => openPage('projects')} className="p-5 text-sm text-berry-800">Invite a client through Projects →</button>}
            {clientList.map(c => (
              <button key={c.key} onClick={() => showClient(c)} className="flex w-full items-center gap-3 border-b border-stone-100 px-5 py-4 text-left last:border-0">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-primary text-sm font-bold text-white">
                  {c.name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.name}</span>
                  <span className="text-xs text-brand-muted">{count(c.projects.length, 'project')}{c.pending && ' · Invited'}</span>
                </span>
                <Icon name="chevronRight" className="h-4 w-4 text-brand-primary" />
              </button>
            ))}
          </section>
        )}
        </div>
      </div>
      {scope.length > 0 && (overview || images > 0) && <ProjectImages key={selected?.key || page} projects={scope} onReview={openReview} />}
    </div>
  );
}
