import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import api, { normalizeApiError } from '../../api/client';

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function ClientConsultationPage() {
  const context = useOutletContext();
  if (!context.activeProject) return <p>Select a project to start a consultation.</p>;
  return <ProjectChat key={context.activeProject.projectId} {...context} />;
}

function ProjectChat({ isDevPreview, activeProject, files, conversations, onChatStarted }) {
  const projectId = activeProject.id;
  const bottomRef = useRef(null);
  const [projectSessions, setSessions] = useState(() =>
    conversations.filter(c => c.projectId === activeProject.projectId));
  const [selected, setSelected] = useState(projectSessions[0]?.id);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(null);
  const [loading, setLoading] = useState(!isDevPreview);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const currentSession = projectSessions.find(s => s.id === selected);
  const sending = Boolean(pending);
  const messages = [...(currentSession?.messages || []), ...(pending ? [pending] : [])];
  const disabled = isDevPreview || loading || sending || Boolean(loadError) ||
    (currentSession && currentSession.status !== 'in_progress');

  useEffect(() => {
    if (isDevPreview) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    api.get('/consultation', { params: { projectId }, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setSessions(data.sessions);
        setSelected(data.sessions[0]?.id);
      })
      .catch(err => {
        if (!controller.signal.aborted) setLoadError(normalizeApiError(err).message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isDevPreview, projectId, revision]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selected, messages.length, sending]);

  function selectSession(id) {
    setSelected(id);
    setDraft('');
    setError('');
  }

  async function handleSend(event) {
    event.preventDefault();
    const message = draft.trim();
    if (disabled || !message) return;
    setPending({ role: 'user', text: message, timestamp: new Date().toISOString() });
    setError('');
    setDraft('');
    try {
      const { data: { session } } = await api.post('/consultation/message', {
        projectId, consultationId: selected, message,
      }, { timeout: 135000 });
      setSessions(prev => [session, ...prev.filter(s => s.id !== session.id)]);
      setSelected(session.id);
      onChatStarted(projectId);
    } catch (err) {
      setError(normalizeApiError(err).message);
      setDraft(message);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Main Consultation Chat Column */}
      <section className="flex h-[calc(100vh-11.5rem)] min-h-[500px] flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm lg:col-span-8">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-brand-text">
              {currentSession?.title || 'AI Requirements Consultation'}
            </h2>
            <p className="mt-0.5 text-xs text-brand-muted">
              Guided requirement elicitation with SpecPilot AI
            </p>
          </div>
          <button type="button" disabled={loading || sending || isDevPreview || !!loadError}
            onClick={() => selectSession(undefined)}
            className="rounded-lg border border-stone-200 px-3 py-2 text-xs font-semibold text-brand-primary disabled:opacity-50">
            + New chat
          </button>
        </div>

        {/* Message Thread */}
        <div role="log" aria-label="Consultation messages" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {loading ? <p role="status">Loading conversations…</p> : loadError ? (
            <div role="alert" className="text-sm">
              {loadError}
              <button className="ml-3 font-bold text-brand-primary" onClick={() => setRevision(r => r + 1)}>Retry</button>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-ai/10 text-ai">
                <Icon name="chat" className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-brand-text">No consultation messages yet</p>
              <p className="mt-1 max-w-sm text-xs text-brand-muted">
                Tell us what you want to build and who will use it. SpecPilot will ask one question at a time.
              </p>
            </div>
          ) : (
            messages.map((m, index) => {
              const isClient = m.role === 'user' || m.sender === 'client';
              return (
                <div key={m.id || index} className={`flex gap-3 ${isClient ? 'flex-row-reverse' : ''}`}>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isClient ? 'bg-brand-primary text-white' : 'bg-ai/10 text-ai ring-1 ring-stone-200'
                    }`}
                  >
                    <Icon name={isClient ? 'user' : 'logo'} className="h-4 w-4" />
                  </span>
                  <div className={`max-w-[78%] ${isClient ? 'text-right' : 'text-left'}`}>
                    <div
                      className={`inline-block rounded-xl px-4 py-2.5 text-left text-sm leading-relaxed ${
                        isClient
                          ? 'bg-brand-primary text-white'
                          : 'border border-ai/20 bg-ai/5 text-brand-text'
                      }`}
                    >
                      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-400">
                      {isClient ? 'You' : 'SpecPilot Assistant'} &bull; {formatTime(m.timestamp)}
                    </p>
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2.5 text-xs text-brand-muted">
              <Icon name="loader" className="h-4 w-4 animate-spin text-ai" />
              <span>SpecPilot is thinking…</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Message Composer */}
        <form onSubmit={handleSend} className="border-t border-stone-200 bg-white p-3.5">
          {error && <p role="alert" className="mb-2 text-xs text-red-700">{error}</p>}
          {isDevPreview && <p className="mb-2 text-xs">Sign in as a client to chat with SpecPilot.</p>}
          <div className="flex items-center gap-2">
            <Link to="../documents" aria-label="Open Documents and Images" title="Open Documents and Images"
              className="rounded-lg border border-stone-300 p-3 text-brand-muted">
              <Icon name="paperclip" className="h-4 w-4" />
            </Link>
            <input
              type="text"
              value={draft}
              disabled={disabled}
              maxLength={2000}
              aria-label="Consultation message"
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Describe your idea or answer the question…"
              className="h-10 min-w-0 flex-1 rounded-lg border border-stone-300 px-3.5 text-sm text-brand-text placeholder-stone-400 outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15 disabled:bg-stone-50"
            />
            <button
              type="submit"
              disabled={disabled || !draft.trim()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg dashboard-action px-4 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Icon name={sending ? 'loader' : 'send'} className={`h-3.5 w-3.5 ${sending ? 'animate-spin' : ''}`} />
              <span>Send</span>
            </button>
          </div>
        </form>
      </section>

      {/* Right Column: Project Context & Conversation History */}
      <aside className="space-y-5 lg:col-span-4">
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wide text-brand-muted">Project Context</h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <div>
              <span className="rounded bg-brand-bg px-2 py-0.5 font-mono font-semibold text-brand-primary ring-1 ring-stone-200">
                {activeProject?.projectId}
              </span>
              <p className="mt-1.5 text-sm font-bold text-brand-text">{activeProject?.name}</p>
            </div>
            <p className="leading-relaxed text-brand-muted">{activeProject?.description}</p>
            <div className="border-t border-stone-100 pt-2.5">
              <p className="text-[11px] text-brand-muted">Assigned Manager</p>
              <p className="font-semibold text-brand-text">{activeProject?.manager?.name}</p>
            </div>
            <div className="border-t border-stone-100 pt-2.5">
              <p className="text-[11px] text-brand-muted">Reference Files Uploaded</p>
              <p className="font-semibold text-brand-text">{activeProject?.filesCount ?? files.length} files available</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wide text-brand-muted">Conversation History</h3>
          {projectSessions.length === 0 ? (
            <p className="mt-3 text-xs text-brand-muted">No past consultation sessions yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {projectSessions.map((sess) => {
                const active = sess.id === currentSession?.id;
                return (
                  <li key={sess.id}>
                    <button
                      type="button"
                      disabled={sending} onClick={() => selectSession(sess.id)}
                      className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-brand-primary bg-berry-50'
                          : 'border-stone-200 bg-white hover:bg-stone-50'
                      }`}
                    >
                      <p className="truncate text-xs font-semibold text-brand-text">{sess.title}</p>
                      <p className="mt-0.5 text-[11px] text-brand-muted">
                        {sess.messages.length} entries &bull; {isDevPreview ? 'Preview' : new Date(sess.updatedAt).toLocaleDateString()}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
