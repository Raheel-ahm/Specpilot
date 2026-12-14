import WorkspaceLoader from '../../components/WorkspaceLoader';
import RequirementDialog from '../../components/RequirementDialog';
import { ReviewUploads } from './ProjectImages';
import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { cachedProjects, listProjects } from '../../services/projectsApi';
import {
  acceptRequirement,
  analyzeProjectDocuments,
  editRequirement,
  getProjectNlpStatus,
  readProjectReview,
  rejectRequirement,
  toggleShareRequirement,
} from '../../services/nlpApi';

const STATUS_BADGE = {
  Pending: 'bg-mist-50 text-mist-800 border-mist-200',
  Accepted: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Edited: 'bg-berry-50 text-brand-primary border-berry-200',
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

export default function ManagerRequirementReviewSection({ initialProjectId = '', pendingOnly = false }) {
  const notify = useNotification();
  const [projects, setProjects] = useState(() => cachedProjects() || []);
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectId || projects[0]?.projectId || '');
  const [loadingProjects, setLoadingProjects] = useState(() => !cachedProjects());

  const [candidates, setRequirements] = useState([]);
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
  const [statusFilter, setStatusFilter] = useState(pendingOnly ? 'Pending' : 'All');
  const [ambiguousOnly, setAmbiguousOnly] = useState(false);
  const [duplicateOnly, setDuplicateOnly] = useState(false);

  // Selected Requirement Modal State
  const [detailReq, setDetailReq] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editText, setEditText] = useState('');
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

  const latestRequest = useRef(0);
  const loadRequirements = useCallback(
    async (projectId = selectedProjectId) => {
      if (!projectId) return;
      const request = ++latestRequest.current;
      setLoadingReqs(true);
      try {
        const [reqData, nlpStatus] = await readProjectReview(projectId);
        if (request !== latestRequest.current) return;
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
        setActiveNlpJobs(nlpStatus?.activeJobsCount || 0);
      } catch (err) {
        notify.error('Could Not Load Requirements', normalizeApiError(err).message);
      } finally {
        if (request === latestRequest.current) setLoadingReqs(false);
      }
    },
    [selectedProjectId, notify]
  );

  useEffect(() => {
    if (selectedProjectId) {
      setRequirements([]);
      setActiveNlpJobs(0);
      loadRequirements(selectedProjectId);
    }
    return () => { latestRequest.current += 1; };
  }, [selectedProjectId, loadRequirements]);

  // Poll gently while background spaCy NLP jobs are active
  useEffect(() => {
    if (!selectedProjectId || activeNlpJobs <= 0) return undefined;
    let current = true;
    const timer = setInterval(async () => {
      try {
        const st = await getProjectNlpStatus(selectedProjectId);
        if (!current) return;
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
    return () => { current = false; clearInterval(timer); };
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

  const openDetailModal = (req, startEdit = false, startReject = false) => {
    setDetailReq(req);
    setEditMode(startEdit);
    setEditText(req.displaySentence || req.originalSentence);
    setRejectMode(startReject);
    setRejectReason(req.rejectionReason || '');
  };

  const handleAccept = async (req) => {
    setActionBusyId(req.id);
    try {
      const data = await acceptRequirement(selectedProjectId, req.id);
      if (data.requirement) {
        setRequirements(rows => rows.map(row => row.id === data.requirement.id ? { ...row, ...data.requirement } : row));
      }
      notify.success('Requirement Accepted', data.message);
      await loadRequirements(selectedProjectId);
      if (detailReq?.id === req.id && data.requirement) {
        setDetailReq((prev) => (prev?.id === data.requirement.id ? { ...prev, ...data.requirement } : prev));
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
      });
      if (data.requirement) {
        setRequirements(rows => rows.map(row => row.id === data.requirement.id ? { ...row, ...data.requirement } : row));
      }
      notify.success('Requirement Updated', data.message);
      setEditMode(false);
      await loadRequirements(selectedProjectId);
      if (data.requirement) {
        setDetailReq(prev => prev?.id === detailReq.id ? data.requirement : prev);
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
      if (data.requirement) {
        setRequirements(rows => rows.map(row => row.id === data.requirement.id ? { ...row, ...data.requirement } : row));
      }
      notify.info('Requirement Rejected', data.message);
      setRejectMode(false);
      await loadRequirements(selectedProjectId);
      if (data.requirement) {
        setDetailReq((prev) => (prev?.id === data.requirement.id ? { ...prev, ...data.requirement } : prev));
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
        setDetailReq((prev) => (prev?.id === data.requirement.id ? { ...prev, ...data.requirement } : prev));
      }
    } catch (err) {
      notify.error('Share Update Failed', normalizeApiError(err).message);
    } finally {
      setActionBusyId(null);
    }
  };

  if (loadingProjects) {
    return (
      <WorkspaceLoader />
    );
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white px-6 py-12 text-center shadow-sm">
        <p className="text-sm font-bold text-brand-text">No projects available yet</p>
        <p className="mt-1 text-xs text-stone-600">
          Create a project under Projects and upload documents to extract requirements with spaCy NLP.
        </p>
      </div>
    );
  }

  const query = search.trim().toLowerCase();
  const requirements = candidates.filter((req) => {
    if (statusFilter === 'Approved') {
      if (!['Accepted', 'Edited'].includes(req.reviewStatus)) return false;
    } else if (statusFilter !== 'All' && statusFilter !== req.reviewStatus) return false;
    if (ambiguousOnly && !req.ambiguityFlags?.length) return false;
    if (duplicateOnly && !req.duplicateFlags?.length) return false;
    return !query || [req.candidateId, req.detectedRequirementId, req.originalSentence,
      req.editedSentence, req.sourceDocumentName, req.actor, req.action]
      .join(' ').toLowerCase().includes(query);
  });

  const statCards = [
    { status: 'All', label: 'All', value: stats.total, accent: 'text-brand-text' },
    { status: 'Pending', label: 'Pending', value: stats.pending, accent: 'text-mist-700' },
    { status: 'Approved', label: 'Accepted / Edited', value: stats.accepted, accent: 'text-emerald-800' },
    { status: 'All', ambiguous: true, label: 'Ambiguous', value: stats.ambiguous, accent: 'text-mist-800' },
    { status: 'All', duplicates: true, label: 'Duplicates', value: stats.duplicates, accent: 'text-berry-700' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            aria-label="Select project for requirement review"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="h-9 min-w-0 max-w-full rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-brand-text outline-none focus:border-brand-primary"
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg dashboard-action px-3.5 text-xs font-semibold text-white transition-colors disabled:opacity-60"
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
                : 'Recheck requirements'}
            </span>
          </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {statCards.map((card) => (
          <button
            type="button"
            key={card.label}
            aria-pressed={statusFilter === card.status &&
              ambiguousOnly === Boolean(card.ambiguous) && duplicateOnly === Boolean(card.duplicates)}
            onClick={() => {
              setSearch('');
              setStatusFilter(card.status);
              setAmbiguousOnly(Boolean(card.ambiguous));
              setDuplicateOnly(Boolean(card.duplicates));
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 transition-colors hover:border-berry-400 aria-pressed:border-berry-700 aria-pressed:bg-berry-50 focus-visible:outline-berry-700"
          >
            <span className="text-xs font-medium text-stone-700">
              {card.label}
            </span>
            <span className={`text-xs font-bold ${card.accent}`}>{card.value}</span>
          </button>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-stone-600">
            <Icon name="search" className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search requirements or files" placeholder="Search requirements or files..."
            className="h-9 w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 text-xs text-brand-text placeholder-stone-400 outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
          />
        </div>

        <select
          aria-label="Filter by review status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-brand-text outline-none focus:border-brand-primary"
        >
          <option value="All">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Approved">Accepted / Edited</option>
          <option value="Accepted">Accepted</option>
          <option value="Edited">Edited</option>
          <option value="Rejected">Rejected</option>
        </select>
        <select aria-label="Filter by quality flags" className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium"
          value={ambiguousOnly ? (duplicateOnly ? 'both' : 'ambiguous') : duplicateOnly ? 'duplicates' : 'all'}
          onChange={({ target }) => {
            setAmbiguousOnly(['ambiguous', 'both'].includes(target.value));
            setDuplicateOnly(['duplicates', 'both'].includes(target.value));
          }}
        >
          <option value="all">All flags</option>
          <option value="ambiguous">Ambiguous</option>
          <option value="duplicates">Possible duplicates</option>
          <option value="both">Both flags</option>
        </select>

      </div>

      <ReviewUploads key={selectedProjectId} projectId={selectedProjectId}
        requirements={requirements} loading={loadingReqs} reload={loadRequirements}
        filtered={Boolean(query || statusFilter !== 'All' || ambiguousOnly || duplicateOnly)}>
        {(rows) => (
          <ul className="divide-y divide-stone-100 border-t border-stone-200">
            {rows.map(req => {
              const busy = actionBusyId === req.id;
              const flags = req.ambiguityFlags || [];
              const approved = ['Accepted', 'Edited'].includes(req.reviewStatus);
              return (
                <li key={req.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-stone-50">
                  <div className="min-w-0 flex-1 basis-72">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button type="button" onClick={() => openDetailModal(req, false, false)}
                        className="font-mono font-semibold text-berry-700 hover:underline">{req.candidateId}</button>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[req.reviewStatus] || STATUS_BADGE.Pending}`}>
                        {req.reviewStatus}
                      </span>
                      {!!req.clarificationReplies?.length && <button type="button" className="font-semibold text-berry-800 hover:underline" onClick={() => openDetailModal(req)}>Client replied</button>}
                      {req.sharedWithClient && <span className="text-berry-700">Shared</span>}
                      {flags.length > 0 && (
                        <button type="button" className="text-mist-800 hover:underline" onClick={() => openDetailModal(req, false, false)}>
                          {flags.length === 1 ? flags[0].ambiguityType || 'Ambiguous' : `${flags.length} ambiguity flags`}
                        </button>
                      )}
                      {!!req.duplicateFlags?.length && (
                        <button type="button" className="text-berry-700 hover:underline" onClick={() => openDetailModal(req, false, false)}>
                          Possible duplicate
                        </button>
                      )}
                    </div>
                    <p className="mt-1 break-words leading-relaxed text-stone-900">{req.displaySentence}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <button type="button" onClick={() => openDetailModal(req, false, false)}
                      className="py-2 text-berry-700 hover:underline">Details</button>
                    {!approved && <button type="button" disabled={busy} onClick={() => handleAccept(req)}
                      className="rounded-md bg-emerald-700 px-3 py-2 text-white hover:bg-emerald-800 disabled:opacity-50">Accept</button>}
                    <button type="button" disabled={busy} onClick={() => openDetailModal(req, true, false)}
                      className="rounded-md border px-3 py-2 hover:bg-berry-50">Edit</button>
                    {req.reviewStatus !== 'Rejected' && <button type="button" disabled={busy} onClick={() => openDetailModal(req, false, true)}
                      className="rounded-md border border-red-200 px-3 py-2 text-red-700 hover:bg-red-50">Reject</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ReviewUploads>

      {/* Requirement Detail, Ambiguity, Duplicate Comparison & Edit/Reject Modal */}
      {detailReq && (
        <RequirementDialog label={detailReq.candidateId} onClose={closeDetailModal}>
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stone-100 px-6 py-4">
              <div className="min-w-0 break-words">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-brand-bg px-2 py-0.5 font-mono text-xs font-bold text-brand-primary ring-1 ring-stone-200">
                    {detailReq.candidateId}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                      STATUS_BADGE[detailReq.reviewStatus] || STATUS_BADGE.Pending
                    }`}
                  >
                    {detailReq.reviewStatus}
                  </span>
                  {detailReq.sharedWithClient && (
                    <span className="rounded-full border border-berry-200 bg-berry-50 px-2.5 py-0.5 text-[10px] font-semibold text-brand-primary">
                      Shared with Client
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-stone-600">
                  Source: <strong className="text-brand-text">{detailReq.sourceDocumentName}</strong> &bull;{' '}
                  {detailReq.sourceRef || `Page ${detailReq.sourcePageNumber}`}
                  {detailReq.reviewedAt ? ` · Reviewed ${formatDateTime(detailReq.reviewedAt)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                aria-label="Close requirement details"
                className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-brand-text"
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              {detailReq.clarificationReplies?.map(reply => (
                <section key={reply._id} className="rounded-lg border border-berry-200 bg-berry-50 p-4">
                  <strong>Client clarification · {reply.name} · {formatDateTime(reply.sentAt)}</strong>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">{reply.text}</p>
                </section>
              ))}
              {/* Edit Form */}
              {editMode ? (
                <form onSubmit={handleSaveEdit} className="space-y-3 rounded-lg border border-berry-200 bg-berry-50/40 p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-brand-text">Edit requirement</p>
                  </div>
                  <textarea
                    rows={3}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white p-3 text-sm text-brand-text outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="h-8 rounded-lg border border-stone-300 bg-white px-3 font-semibold text-stone-600"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionBusyId === detailReq.id || editText.trim().length < 5}
                      className="h-8 rounded-lg dashboard-action px-4 font-semibold text-white disabled:opacity-50"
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
                    className="h-9 w-full rounded-lg border border-red-200 bg-white px-3 text-xs text-brand-text outline-none focus:border-red-400"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setRejectMode(false)}
                      className="h-8 rounded-lg border border-stone-300 bg-white px-3 font-semibold text-stone-600"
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
                  <div className="rounded-lg border border-berry-200 bg-berry-50/40 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-brand-primary">
                      Edited Requirement Text (Current)
                    </p>
                    <p className="mt-1 text-sm font-medium leading-relaxed text-brand-text">
                      {detailReq.editedSentence}
                    </p>
                  </div>
                )}

                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-stone-600">
                    Original text
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-brand-text">
                    {detailReq.originalSentence}
                  </p>
                </div>

                {detailReq.rejectionReason && (
                  <div className="rounded-lg border border-red-200 bg-red-50/50 px-3.5 py-2.5 text-red-800">
                    <strong>Rejection Reason:</strong> {detailReq.rejectionReason}
                  </div>
                )}
              </div>

              {/* Ambiguity Analysis */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-600">
                  Ambiguity Analysis ({detailReq.ambiguityFlags?.length || 0})
                </h4>
                {!detailReq.ambiguityFlags?.length ? (
                  <p className="rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-stone-600">
                    No ambiguous or vague expressions flagged by current rules.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailReq.ambiguityFlags.map((flag, idx) => (
                      <div key={idx} className="rounded-lg border border-mist-200 bg-mist-50/70 p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-mist-900">{flag.ambiguityType}</span>
                          <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-mist-800 ring-1 ring-mist-200">
                            &ldquo;{flag.phrase}&rdquo;
                          </span>
                        </div>
                        <p className="mt-1 text-mist-900/90">{flag.explanation}</p>
                        <p className="mt-1 font-medium text-brand-dark">
                          Clarification Question: {flag.clarificationQuestion}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Duplicates Comparison */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-600">
                  Potential Duplicate Matches ({detailReq.duplicateFlags?.length || 0})
                </h4>
                {!detailReq.duplicateFlags?.length ? (
                  <p className="rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-stone-600">
                    No exact or near-duplicate requirements detected within this project.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detailReq.duplicateFlags.map((dup, idx) => (
                      <div key={idx} className="rounded-lg border border-berry-200 bg-berry-50/40 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-brand-primary">
                              {dup.relatedCandidateCode}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-brand-text ring-1 ring-berry-200">
                              {dup.matchType === 'exact_duplicate' ? 'Exact Duplicate' : 'Near Duplicate'} &bull;{' '}
                              {Math.round((dup.similarityScore || 0) * 100)}% textual similarity
                            </span>
                          </div>
                          {dup.relatedSourceDocument && (
                            <span className="text-[11px] text-stone-600">
                              {dup.relatedSourceDocument} ({dup.relatedSourceRef})
                            </span>
                          )}
                        </div>
                        {dup.relatedText && (
                          <p className="mt-1.5 rounded bg-white p-2.5 text-brand-text ring-1 ring-stone-200">
                            {dup.relatedText}
                          </p>
                        )}
                        <p className="mt-1.5 text-[11px] text-stone-600">{dup.note}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <details>
                <summary className="cursor-pointer font-semibold text-berry-700">How spaCy identified this requirement</summary>
              {/* Linguistic Analysis & Identification Rules */}
              <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-bold uppercase text-stone-600">Identified Actor</p>
                  <p className="mt-0.5 font-semibold text-brand-text">{detailReq.actor || 'Not specified (null)'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-stone-600">Identified Action</p>
                  <p className="mt-0.5 font-semibold text-brand-text">{detailReq.action || 'Not specified (null)'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-stone-600">Identified Object</p>
                  <p className="mt-0.5 font-semibold text-brand-text">{detailReq.object || 'Not specified (null)'}</p>
                </div>
                <div className="sm:col-span-3 border-t border-stone-100 pt-2.5">
                  <p className="text-[10px] font-bold uppercase text-stone-600">Identification Reason &amp; Matched Rules</p>
                  <p className="mt-0.5 text-brand-text">{detailReq.identificationReason}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {(detailReq.matchedRules || []).map((r) => (
                      <span key={r} className="rounded bg-brand-bg px-1.5 py-0.5 font-mono text-[10px] text-brand-primary">
                        {r}
                      </span>
                    ))}
                    {detailReq.linguisticAnalysis?.hasNegation && (
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 font-semibold text-[10px] text-brand-text">
                        Negation Preserved ({detailReq.linguisticAnalysis.negations.join(', ')})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              </details>
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 bg-stone-50 px-6 py-3.5">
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
                  className="h-8 rounded-lg border border-brand-primary bg-white px-3.5 text-xs font-semibold text-brand-primary hover:bg-berry-50"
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
                    className="h-8 rounded-lg dashboard-action px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {detailReq.sharedWithClient ? 'Unshare from Client' : detailReq.ambiguityFlags?.length ? 'Ask client to clarify' : 'Share with Client'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                className="h-8 rounded-lg border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-600 hover:bg-stone-50"
              >
                Close
              </button>
            </div>
          </div>
        </RequirementDialog>
      )}
    </div>
  );
}
