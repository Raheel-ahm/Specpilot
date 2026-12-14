import SharedRequirementDialog from './SharedRequirementDialog';
import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';

const STATUS_BADGE = {
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Updated: 'bg-berry-50 text-brand-primary border-berry-200',
  'In Review': 'bg-mist-50 text-mist-700 border-mist-200',
};

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function ClientRequirementsPage() {
  const { activeProject, requirements } = useOutletContext();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedReq, setSelectedReq] = useState(null);

  useEffect(() => { setSelectedReq(null); }, [activeProject?.projectId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requirements.filter((req) => {
      if (statusFilter !== 'All' && req.status !== statusFilter) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.title.toLowerCase().includes(q) ||
        req.description.toLowerCase().includes(q)
      );
    });
  }, [requirements, search, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Read-Only Scope Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-brand-text">Shared Requirements</h2>
          </div>
          <p className="mt-0.5 text-xs text-brand-muted">
            Review shared requirements and answer clarification requests for {activeProject?.projectId}.
          </p>
        </div>
        <span className="text-xs font-semibold text-brand-primary">
          Showing {filtered.length} of {requirements.length}
        </span>
      </div>

      {/* Search & Filter Controls */}
      <div className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-12">
        <div className="relative sm:col-span-9">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-brand-muted">
            <Icon name="search" className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID (e.g. FR-001), title, or description..."
            className="h-9 w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 text-xs text-brand-text placeholder-stone-400 outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-brand-text outline-none focus:border-brand-primary"
          >
            <option value="All">All Statuses</option>
            <option value="Approved">Approved</option>
            <option value="Updated">Updated</option>
            <option value="In Review">In Review</option>
          </select>
        </div>
      </div>

      {/* Shared Requirements List */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-brand-bg text-brand-muted">
              <Icon name="file" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-brand-text">No matching shared requirements</p>
            <p className="mt-1 text-xs text-brand-muted">
              Try adjusting your search query or filters, or wait for your Manager to share approved requirements.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {filtered.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-stone-50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-brand-primary">{req.id}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        STATUS_BADGE[req.status] || STATUS_BADGE.Approved
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-brand-text"><button type="button" className="text-left hover:underline" onClick={() => setSelectedReq(req)}>{req.title}</button></h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-brand-muted">
                    {req.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedReq(req)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold text-brand-primary transition-colors hover:border-brand-accent hover:bg-berry-50"
                >
                  <span>{req.reply ? 'Reply sent' : req.questions?.length ? 'Clarify' : 'View details'}</span>
                  <Icon name="chevronRight" className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedReq && selectedReq.projectId === activeProject?.projectId && (
        <SharedRequirementDialog req={selectedReq} onClose={() => setSelectedReq(null)} />
      )}
    </div>
  );
}
