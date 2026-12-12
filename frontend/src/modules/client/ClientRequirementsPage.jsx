import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';

const STATUS_BADGE = {
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Updated: 'bg-blue-50 text-[#1E4F91] border-blue-200',
  'In Review': 'bg-amber-50 text-amber-700 border-amber-200',
};

const CATEGORY_BADGE = {
  Functional: 'bg-[#F4F6F9] text-[#1E4F91] border-slate-200',
  'Non-Functional': 'bg-slate-100 text-[#172B4D] border-slate-200',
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
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedReq, setSelectedReq] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requirements.filter((req) => {
      if (categoryFilter !== 'All' && req.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && req.status !== statusFilter) return false;
      if (!q) return true;
      return (
        req.id.toLowerCase().includes(q) ||
        req.title.toLowerCase().includes(q) ||
        req.description.toLowerCase().includes(q)
      );
    });
  }, [requirements, search, categoryFilter, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Read-Only Scope Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#172B4D]">Shared Requirements</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F6F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#64748B] ring-1 ring-slate-200">
              <Icon name="lock" className="h-3 w-3" />
              Read-Only
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Requirements explicitly approved and shared by your Manager for {activeProject?.projectId}.
          </p>
        </div>
        <span className="text-xs font-semibold text-[#1E4F91]">
          Showing {filtered.length} of {requirements.length}
        </span>
      </div>

      {/* Search & Filter Controls */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[#64748B]">
            <Icon name="search" className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID (e.g. FR-001), title, or description..."
            className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-[#172B4D] placeholder-[#94A3B8] outline-none focus:border-[#1E4F91] focus:ring-2 focus:ring-[#1E4F91]/15"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#172B4D] outline-none focus:border-[#1E4F91]"
          >
            <option value="All">All Categories</option>
            <option value="Functional">Functional (FR)</option>
            <option value="Non-Functional">Non-Functional (NFR)</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#172B4D] outline-none focus:border-[#1E4F91]"
          >
            <option value="All">All Statuses</option>
            <option value="Approved">Approved</option>
            <option value="Updated">Updated</option>
            <option value="In Review">In Review</option>
          </select>
        </div>
      </div>

      {/* Shared Requirements List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B]">
              <Icon name="file" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-[#172B4D]">No matching shared requirements</p>
            <p className="mt-1 text-xs text-[#64748B]">
              Try adjusting your search query or filters, or wait for your Manager to share approved requirements.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#F8FAFC]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#1E4F91]">{req.id}</span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        CATEGORY_BADGE[req.category] || CATEGORY_BADGE.Functional
                      }`}
                    >
                      {req.category}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        STATUS_BADGE[req.status] || STATUS_BADGE.Approved
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-[#172B4D]">{req.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#64748B]">
                    {req.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedReq(req)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#1E4F91] transition-colors hover:border-[#3478C5] hover:bg-blue-50"
                >
                  <span>View Details</span>
                  <Icon name="chevronRight" className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Requirement Detail Modal */}
      {selectedReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/50 p-4"
          onClick={() => setSelectedReq(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#F4F6F9] px-2 py-0.5 font-mono text-xs font-bold text-[#1E4F91] ring-1 ring-slate-200">
                    {selectedReq.id}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                      CATEGORY_BADGE[selectedReq.category] || CATEGORY_BADGE.Functional
                    }`}
                  >
                    {selectedReq.category}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      STATUS_BADGE[selectedReq.status] || STATUS_BADGE.Approved
                    }`}
                  >
                    {selectedReq.status}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-[#172B4D]">{selectedReq.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                aria-label="Close detail view"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Specification Description
                </p>
                <p className="mt-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 text-sm leading-relaxed text-[#172B4D]">
                  {selectedReq.description}
                </p>
              </div>

              <div className="flex items-center justify-between text-xs text-[#64748B]">
                <span>Shared on {formatDate(selectedReq.sharedAt)}</span>
                <span className="inline-flex items-center gap-1 font-medium text-[#1E4F91]">
                  <Icon name="lock" className="h-3 w-3" />
                  Read-only Client view
                </span>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                className="h-9 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white hover:bg-[#163B70]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
