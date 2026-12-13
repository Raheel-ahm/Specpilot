import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { listProjects } from '../../services/projectsApi';
import {
  acceptRequirement,
  analyzeProjectDocuments,
  editRequirement,
  getProjectNlpStatus,
  listProjectRequirements,
  rejectRequirement,
  toggleShareRequirement,
} from '../../services/nlpApi';

const STATUS_BADGE = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Edited: 'bg-blue-50 text-[#1E4F91] border-blue-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
};

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ManagerRequirementReviewSection({ initialProjectId = '' }) {
  const notify = useNotification();
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectId || '');
  const [loadingProjects, setLoadingProjects] = useState(true);

  const [requirements, setRequirements] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    accepted: 0,
    edited: 0,
    rejected: 0,
    ambiguous: 0,
    duplicates: 0,
    shared: 0,
  });
  const [loadingReqs, setLoadingReqs] = useState(false);
  const [runningNlp, setRunningNlp] = useState(false);
  const [activeNlpJobs, setActiveNlpJobs] = useState(0);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [ambiguousOnly, setAmbiguousOnly] = useState(false);
  const [duplicateOnly, setDuplicateOnly] = useState(false);

  // Selected Requirement Modal State
  const [detailReq, setDetailReq] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editText, setEditText] = useState('');
  const [editCategory, setEditCategory] = useState('Functional');
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actionBusyId, setActionBusyId] = useState(null);

  useEffect(() => {
    if (initialProjectId) {
      setSelectedProjectId(initialProjectId);
    }
  }, [initialProjectId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await listProjects();
        if (!active) return;
        const list = data.projects || [];
        setProjects(list);
        setSelectedProjectId((prev) => prev || list[0]?.projectId || '');
      } catch (err) {
        if (active) notify.error('Could Not Load Projects', normalizeApiError(err).message);
      } finally {
        if (active) setLoadingProjects(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [notify]);

  const loadRequirements = useCallback(
    async (projectId = selectedProjectId) => {
      if (!projectId) return;
      setLoadingReqs(true);
      try {
        const [reqData, nlpStatus] = await Promise.all([
          listProjectRequirements(projectId, {
            ...(statusFilter !== 'All' ? { status: statusFilter } : {}),
            ...(ambiguousOnly ? { ambiguous: 'true' } : {}),
            ...(duplicateOnly ? { duplicate: 'true' } : {}),
            ...(search.trim() ? { q: search.trim() } : {}),
          }),
          getProjectNlpStatus(projectId).catch(() => ({ activeJobsCount: 0 })),
        ]);
        setRequirements(reqData.requirements || []);
        setStats(
          reqData.stats || {
            total: 0,
            pending: 0,
            accepted: 0,
            edited: 0,
            rejected: 0,
            ambiguous: 0,
            duplicates: 0,
            shared: 0,
          }
        );
        setActiveNlpJobs(nlpStatus.activeJobsCount || 0);
      } catch (err) {
        notify.error('Could Not Load Requirements', normalizeApiError(err).message);
      } finally {
        setLoadingReqs(false);
      }
    },
    [selectedProjectId, statusFilter, ambiguousOnly, duplicateOnly, search, notify]
  );

  useEffect(() => {
    if (selectedProjectId) {
      loadRequirements(selectedProjectId);
    }
  }, [selectedProjectId, loadRequirements]);

  // Poll gently while background spaCy NLP jobs are active
  useEffect(() => {
    if (!selectedProjectId || activeNlpJobs <= 0) return undefined;
    const timer = setInterval(async () => {
      try {
        const st = await getProjectNlpStatus(selectedProjectId);
        const remaining = st.activeJobsCount || 0;
        setActiveNlpJobs(remaining);
        if (remaining === 0) {
          await loadRequirements(selectedProjectId);
          notify.success('NLP Analysis Complete', 'Requirement candidates, ambiguity, and duplicate checks are ready.');
        }
      } catch {
        // Silent retry
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [selectedProjectId, activeNlpJobs, loadRequirements, notify]);

  const handleRunProjectNlp = async () => {
    if (!selectedProjectId || runningNlp) return;
    setRunningNlp(true);
    try {
      const data = await analyzeProjectDocuments(selectedProjectId);
      setActiveNlpJobs(data.queuedCount || 1);
      notify.info('spaCy NLP Queued', data.message);
    } catch (err) {
      notify.error('Could Not Start NLP', normalizeApiError(err).message);
    } finally {
      setRunningNlp(false);
    }
  };

  const closeDetailModal = useCallback(() => {
    setDetailReq(null);
    setEditMode(false);
    setRejectMode(false);
  }, []);

  useEffect(() => {
    if (!detailReq) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !actionBusyId) {
        closeDetailModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailReq, actionBusyId, closeDetailModal]);

  const openDetailModal = (req, startEdit = false, startReject = false) => {
    setDetailReq(req);
    setEditMode(startEdit);
    setEditText(req.displaySentence || req.originalSentence);
    setEditCategory(req.category || 'Functional');
    setRejectMode(startReject);
    setRejectReason(req.rejectionReason || '');
  };

  const handleAccept = async (req) => {
    setActionBusyId(req.id);
    try {
      const data = await acceptRequirement(selectedProjectId, req.id);
      notify.success('Requirement Accepted', data.message);
      await loadRequirements(selectedProjectId);
      if (detailReq?.id === req.id && data.requirement) {
        setDetailReq((prev) => (prev ? { ...prev, ...data.requirement } : null));
      }
    } catch (err) {
      notify.error('Accept Failed', normalizeApiError(err).message);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!detailReq || !editText.trim()) return;
    setActionBusyId(detailReq.id);
    try {
      const data = await editRequirement(selectedProjectId, detailReq.id, {
        editedSentence: editText.trim(),
        category: editCategory,
      });
      notify.success('Requirement Updated', data.message);
      setEditMode(false);
      await loadRequirements(selectedProjectId);
      if (data.requirement) {
        setDetailReq(data.requirement);
      }
    } catch (err) {
      notify.error('Edit Failed', normalizeApiError(err).message);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!detailReq) return;
    setActionBusyId(detailReq.id);
    try {
      const data = await rejectRequirement(selectedProjectId, detailReq.id, {
        rejectionReason: rejectReason.trim(),
      });
      notify.info('Requirement Rejected', data.message);
      setRejectMode(false);
      await loadRequirements(selectedProjectId);
      if (data.requirement) {
        setDetailReq((prev) => (prev ? { ...prev, ...data.requirement } : null));
      }
    } catch (err) {
      notify.error('Reject Failed', normalizeApiError(err).message);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleShare = async (req) => {
    const nextShare = !req.sharedWithClient;
    setActionBusyId(req.id);
    try {
      const data = await toggleShareRequirement(selectedProjectId, req.id, nextShare);
      notify.success(
        nextShare ? 'Shared With Client' : 'Removed From Client View',
        data.message
      );
      await loadRequirements(selectedProjectId);
      if (detailReq?.id === req.id && data.requirement) {
        setDetailReq((prev) => (prev ? { ...prev, ...data.requirement } : null));
      }
    } catch (err) {
      notify.error('Share Update Failed', normalizeApiError(err).message);
    } finally {
      setActionBusyId(null);
    }
  };

  if (loadingProjects) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-14 text-[#64748B] shadow-sm">
        <Icon name="loader" className="h-5 w-5 animate-spin text-[#1E4F91]" />
        <p className="mt-2.5 text-xs font-medium">Loading projects...</p>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
        <p className="text-sm font-bold text-[#172B4D]">No projects available yet</p>
        <p className="mt-1 text-xs text-[#64748B]">
          Create a project under Projects and upload documents to extract requirements with spaCy NLP.
        </p>
      </div>
    );
  }

  const statCards = [
    { label: 'Total Candidates', value: stats.total, accent: 'text-[#172B4D]' },
    { label: 'Pending Review', value: stats.pending, accent: 'text-amber-700' },
    { label: 'Accepted / Edited', value: stats.accepted, accent: 'text-emerald-700' },
    { label: 'Ambiguous Flagged', value: stats.ambiguous, accent: 'text-amber-800' },
    { label: 'Potential Duplicates', value: stats.duplicates, accent: 'text-[#1E4F91]' },
  ];

  return (
    <div className="space-y-5">
      {/* Project Selector & Run spaCy NLP Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#172B4D]">Requirement Review &amp; Quality Analysis</h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Review spaCy-extracted candidates, ambiguity flags, and TF-IDF duplicates before approving or sharing with Clients.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select project for requirement review"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#172B4D] outline-none focus:border-[#1E4F91]"
          >
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.projectId} — {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={runningNlp || activeNlpJobs > 0}
            onClick={handleRunProjectNlp}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1E4F91] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#163B70] disabled:opacity-60"
          >
            <Icon
              name={runningNlp || activeNlpJobs > 0 ? 'loader' : 'cpu'}
              className={`h-3.5 w-3.5 ${runningNlp || activeNlpJobs > 0 ? 'animate-spin' : ''}`}
            />
            <span>
              {activeNlpJobs > 0
                ? `Analyzing (${activeNlpJobs})...`
                : runningNlp
                ? 'Starting...'
                : 'Run spaCy NLP'}
            </span>
          </button>
        </div>
      </div>

      {/* Real Database Summary Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              {card.label}
            </p>
            <p className={`mt-1.5 text-2xl font-bold ${card.accent}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[220px] flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[#64748B]">
            <Icon name="search" className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, text, source document, actor, or action..."
            className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-[#172B4D] placeholder-[#94A3B8] outline-none focus:border-[#1E4F91] focus:ring-2 focus:ring-[#1E4F91]/15"
          />
        </div>

        <select
          aria-label="Filter by review status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#172B4D] outline-none focus:border-[#1E4F91]"
        >
          <option value="All">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Accepted">Accepted</option>
          <option value="Edited">Edited</option>
          <option value="Rejected">Rejected</option>
        </select>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#172B4D]">
          <input
            type="checkbox"
            checked={ambiguousOnly}
            onChange={(e) => setAmbiguousOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#1E4F91]"
          />
          <span>Ambiguous ({stats.ambiguous})</span>
        </label>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#172B4D]">
          <input
            type="checkbox"
            checked={duplicateOnly}
            onChange={(e) => setDuplicateOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#1E4F91]"
          />
          <span>Duplicates ({stats.duplicates})</span>
        </label>
      </div>

      {/* Requirements Review Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loadingReqs ? (
          <div className="flex flex-col items-center justify-center py-12 text-[#64748B]">
            <Icon name="loader" className="h-5 w-5 animate-spin text-[#1E4F91]" />
            <p className="mt-2 text-xs font-medium">Loading requirement candidates...</p>
          </div>
        ) : requirements.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B]">
              <Icon name="review" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-[#172B4D]">No requirement candidates found</p>
            <p className="mt-1 text-xs text-[#64748B]">
              {stats.total === 0
                ? 'Upload requirement documents or click Run spaCy NLP once extraction completes.'
                : 'Try adjusting your search or filter criteria.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Extracted Requirement</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Quality Flags</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requirements.map((req) => {
                  const ambCount = req.ambiguityFlags?.length || 0;
                  const dupCount = req.duplicateFlags?.length || 0;
                  const maxSim = dupCount
                    ? Math.max(...req.duplicateFlags.map((d) => d.similarityScore || 0))
                    : 0;
                  const canShare = req.reviewStatus === 'Accepted' || req.reviewStatus === 'Edited';
                  const busy = actionBusyId === req.id;

                  return (
                    <tr key={req.id} className="align-top transition-colors hover:bg-[#F8FAFC]">
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="font-mono font-bold text-[#1E4F91]">{req.candidateId}</span>
                        {req.detectedRequirementId && (
                          <p className="mt-0.5 font-mono text-[10px] text-[#64748B]">
                            {req.detectedRequirementId}
                          </p>
                        )}
                      </td>

                      <td className="max-w-md px-4 py-3.5">
                        <p className="break-words font-medium leading-relaxed text-[#172B4D]">
                          {req.displaySentence}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                          {req.actor && (
                            <span className="rounded bg-[#F4F6F9] px-1.5 py-0.5">
                              Actor: <strong className="text-[#172B4D]">{req.actor}</strong>
                            </span>
                          )}
                          {req.action && (
                            <span className="rounded bg-[#F4F6F9] px-1.5 py-0.5">
                              Action: <strong className="text-[#172B4D]">{req.action}</strong>
                            </span>
                          )}
                          {req.object && (
                            <span className="rounded bg-[#F4F6F9] px-1.5 py-0.5">
                              Object: <strong className="text-[#172B4D]">{req.object}</strong>
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-[#64748B]">
                        <p className="max-w-[160px] truncate font-medium text-[#172B4D]" title={req.sourceDocumentName}>
                          {req.sourceDocumentName}
                        </p>
                        <p className="mt-0.5 text-[11px]">{req.sourceRef || `Page ${req.sourcePageNumber}`}</p>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1">
                          {ambCount > 0 ? (
                            <span className="inline-flex w-fit items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              <Icon name="alert" className="h-3 w-3" />
                              {ambCount} Ambiguous
                            </span>
                          ) : (
                            <span className="inline-flex w-fit items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                              Clear
                            </span>
                          )}
                          {dupCount > 0 && (
                            <span className="inline-flex w-fit items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1E4F91]">
                              Duplicate ({Math.round(maxSim * 100)}%)
                            </span>
                          )}
                          {req.qualityIndicators?.lowConfidenceOcrSource && (
                            <span className="inline-flex w-fit items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Low-OCR Source
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                              STATUS_BADGE[req.reviewStatus] || STATUS_BADGE.Pending
                            }`}
                          >
                            {req.reviewStatus}
                          </span>
                          {req.sharedWithClient && (
                            <span className="inline-flex w-fit items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1E4F91]">
                              <Icon name="check" className="h-2.5 w-2.5" />
                              Shared
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(req, false, false)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#172B4D] hover:bg-[#F4F6F9]"
                          >
                            Details
                          </button>
                          {req.reviewStatus !== 'Accepted' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleAccept(req)}
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              Accept
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openDetailModal(req, true, false)}
                            className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1E4F91] hover:bg-blue-100 disabled:opacity-50"
                          >
                            Edit
                          </button>
                          {req.reviewStatus !== 'Rejected' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openDetailModal(req, false, true)}
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:border-red-200 hover:bg-red-50 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          )}
                          {canShare && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleShare(req)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                req.sharedWithClient
                                  ? 'border border-slate-300 bg-white text-[#64748B] hover:bg-slate-50'
                                  : 'bg-[#1E4F91] text-white hover:bg-[#163B70]'
                              }`}
                            >
                              {req.sharedWithClient ? 'Unshare' : 'Share'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Requirement Detail, Ambiguity, Duplicate Comparison & Edit/Reject Modal */}
      {detailReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#172B4D]/55 p-4"
          onClick={() => !actionBusyId && closeDetailModal()}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#F4F6F9] px-2 py-0.5 font-mono text-xs font-bold text-[#1E4F91] ring-1 ring-slate-200">
                    {detailReq.candidateId}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                      STATUS_BADGE[detailReq.reviewStatus] || STATUS_BADGE.Pending
                    }`}
                  >
                    {detailReq.reviewStatus}
                  </span>
                  <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-[#172B4D]">
                    {detailReq.category}
                  </span>
                  {detailReq.sharedWithClient && (
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-semibold text-[#1E4F91]">
                      Shared with Client
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Source: <strong className="text-[#172B4D]">{detailReq.sourceDocumentName}</strong> &bull;{' '}
                  {detailReq.sourceRef || `Page ${detailReq.sourcePageNumber}`}
                  {detailReq.reviewedAt ? ` · Reviewed ${formatDateTime(detailReq.reviewedAt)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                aria-label="Close requirement details"
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172B4D]"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
              {/* Edit Form */}
              {editMode ? (
                <form onSubmit={handleSaveEdit} className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-[#172B4D]">Edit Requirement (Original Text Preserved)</p>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-medium text-[#172B4D]"
                    >
                      <option value="Functional">Functional</option>
                      <option value="Non-Functional">Non-Functional</option>
                    </select>
                  </div>
                  <textarea
                    rows={3}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-[#172B4D] outline-none focus:border-[#1E4F91] focus:ring-2 focus:ring-[#1E4F91]/15"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-[#64748B]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionBusyId === detailReq.id || editText.trim().length < 5}
                      className="h-8 rounded-lg bg-[#1E4F91] px-4 font-semibold text-white hover:bg-[#163B70] disabled:opacity-50"
                    >
                      Save &amp; Re-Analyze
                    </button>
                  </div>
                </form>
              ) : null}

              {/* Reject Form */}
              {rejectMode ? (
                <form onSubmit={handleConfirmReject} className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-4">
                  <p className="font-bold text-red-800">Reject Requirement Candidate</p>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Optional rejection reason (preserved in audit history)..."
                    className="h-9 w-full rounded-lg border border-red-200 bg-white px-3 text-xs text-[#172B4D] outline-none focus:border-red-400"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRejectMode(false)}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-[#64748B]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionBusyId === detailReq.id}
                      className="h-8 rounded-lg bg-red-600 px-4 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      Confirm Rejection
                    </button>
                  </div>
                </form>
              ) : null}

              {/* Requirement Text & Original Traceability */}
              <div className="space-y-2.5">
                {detailReq.editedSentence && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#1E4F91]">
                      Edited Requirement Text (Current)
                    </p>
                    <p className="mt-1 text-sm font-medium leading-relaxed text-[#172B4D]">
                      {detailReq.editedSentence}
                    </p>
                  </div>
                )}

                <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
                    Original Extracted Source Sentence (Immutable Traceability)
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#172B4D]">
                    {detailReq.originalSentence}
                  </p>
                </div>

                {detailReq.rejectionReason && (
                  <div className="rounded-lg border border-red-200 bg-red-50/50 px-3.5 py-2.5 text-red-800">
                    <strong>Rejection Reason:</strong> {detailReq.rejectionReason}
                  </div>
                )}
              </div>

              {/* Linguistic Analysis & Identification Rules */}
              <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">Identified Actor</p>
                  <p className="mt-0.5 font-semibold text-[#172B4D]">{detailReq.actor || 'Not specified (null)'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">Identified Action</p>
                  <p className="mt-0.5 font-semibold text-[#172B4D]">{detailReq.action || 'Not specified (null)'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">Identified Object</p>
                  <p className="mt-0.5 font-semibold text-[#172B4D]">{detailReq.object || 'Not specified (null)'}</p>
                </div>
                <div className="sm:col-span-3 border-t border-slate-100 pt-2.5">
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">Identification Reason &amp; Matched Rules</p>
                  <p className="mt-0.5 text-[#172B4D]">{detailReq.identificationReason}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {(detailReq.matchedRules || []).map((r) => (
                      <span key={r} className="rounded bg-[#F4F6F9] px-1.5 py-0.5 font-mono text-[10px] text-[#1E4F91]">
                        {r}
                      </span>
                    ))}
                    {detailReq.linguisticAnalysis?.hasNegation && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-[10px] text-[#172B4D]">
                        Negation Preserved ({detailReq.linguisticAnalysis.negations.join(', ')})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Ambiguity Analysis */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#64748B]">
                  Ambiguity Analysis ({detailReq.ambiguityFlags?.length || 0})
                </h4>
                {!detailReq.ambiguityFlags?.length ? (
                  <p className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#64748B]">
                    No ambiguous or vague expressions flagged by current rules.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailReq.ambiguityFlags.map((flag, idx) => (
                      <div key={idx} className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-amber-900">{flag.ambiguityType}</span>
                          <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                            &ldquo;{flag.phrase}&rdquo;
                          </span>
                        </div>
                        <p className="mt-1 text-amber-900/90">{flag.explanation}</p>
                        <p className="mt-1 font-medium text-[#163B70]">
                          Clarification Question: {flag.clarificationQuestion}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Potential Duplicates Comparison */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#64748B]">
                  Potential Duplicate Matches ({detailReq.duplicateFlags?.length || 0})
                </h4>
                {!detailReq.duplicateFlags?.length ? (
                  <p className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#64748B]">
                    No exact or near-duplicate requirements detected within this project.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailReq.duplicateFlags.map((dup, idx) => (
                      <div key={idx} className="rounded-lg border border-blue-200 bg-blue-50/40 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#1E4F91]">
                              {dup.relatedCandidateCode}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-[#172B4D] ring-1 ring-blue-200">
                              {dup.matchType === 'exact_duplicate' ? 'Exact Duplicate' : 'Near Duplicate'} &bull;{' '}
                              {Math.round((dup.similarityScore || 0) * 100)}% textual similarity
                            </span>
                          </div>
                          {dup.relatedSourceDocument && (
                            <span className="text-[11px] text-[#64748B]">
                              {dup.relatedSourceDocument} ({dup.relatedSourceRef})
                            </span>
                          )}
                        </div>
                        {dup.relatedText && (
                          <p className="mt-1.5 rounded bg-white p-2.5 text-[#172B4D] ring-1 ring-slate-200">
                            {dup.relatedText}
                          </p>
                        )}
                        <p className="mt-1.5 text-[11px] text-[#64748B]">{dup.note}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-[#F8FAFC] px-6 py-3.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={actionBusyId === detailReq.id}
                  onClick={() => handleAccept(detailReq)}
                  className="h-8 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditMode(true);
                    setRejectMode(false);
                  }}
                  className="h-8 rounded-lg border border-[#1E4F91] bg-white px-3.5 text-xs font-semibold text-[#1E4F91] hover:bg-blue-50"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRejectMode(true);
                    setEditMode(false);
                  }}
                  className="h-8 rounded-lg border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  Reject
                </button>
                {(detailReq.reviewStatus === 'Accepted' || detailReq.reviewStatus === 'Edited') && (
                  <button
                    type="button"
                    disabled={actionBusyId === detailReq.id}
                    onClick={() => handleToggleShare(detailReq)}
                    className="h-8 rounded-lg bg-[#1E4F91] px-3.5 text-xs font-semibold text-white hover:bg-[#163B70] disabled:opacity-50"
                  >
                    {detailReq.sharedWithClient ? 'Unshare from Client' : 'Share with Client'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailReq(null)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#64748B] hover:bg-slate-50"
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
