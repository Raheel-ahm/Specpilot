import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function ClientConsultationPage() {
  const { isDevPreview, activeProject, files, conversations, setConversations, appendActivity } = useOutletContext();
  const notify = useNotification();
  const attachRef = useRef(null);
  const bottomRef = useRef(null);

  const projectSessions = conversations.filter((c) => c.projectId === activeProject?.projectId);
  const [selectedSessionId, setSelectedSessionId] = useState(projectSessions[0]?.id || '');
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [sending, setSending] = useState(false);

  const currentSession =
    projectSessions.find((s) => s.id === selectedSessionId) || projectSessions[0] || null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentSession?.messages?.length, sending]);

  const handleSend = (e) => {
    e.preventDefault();
    if (!isDevPreview) {
      notify.info(
        'AI Consultation Coming Soon',
        'The AI consultation service will be enabled in the next phase. You can upload project documents and images right now.'
      );
      return;
    }
    const text = draft.trim();
    if (!text && !attachment) return;

    setSending(true);
    const userMessage = {
      id: `msg_${Date.now()}`,
      sender: 'client',
      text: text || `Attached file: ${attachment.name}`,
      attachmentName: attachment?.name || null,
      timestamp: new Date().toISOString(),
    };

    const noticeMessage = {
      id: `sys_${Date.now() + 1}`,
      sender: 'system',
      text: 'UI Preview Only: Your message was recorded locally. Live AI follow-up questions are not connected yet and will activate once the FastAPI AI consultation service is integrated in Phase 2.',
      timestamp: new Date().toISOString(),
    };

    setTimeout(() => {
      if (currentSession) {
        setConversations((prev) =>
          prev.map((sess) =>
            sess.id === currentSession.id
              ? {
                  ...sess,
                  updatedAt: new Date().toISOString(),
                  messages: [...sess.messages, userMessage, noticeMessage],
                }
              : sess
          )
        );
      } else {
        const newId = `sess_${Date.now()}`;
        setConversations((prev) => [
          {
            id: newId,
            projectId: activeProject?.projectId || 'UNASSIGNED',
            title: 'Consultation Session',
            status: 'Pending Backend AI',
            updatedAt: new Date().toISOString(),
            messages: [userMessage, noticeMessage],
          },
          ...prev,
        ]);
        setSelectedSessionId(newId);
      }

      appendActivity('Drafted consultation message (UI preview)', 'consultation');
      setDraft('');
      setAttachment(null);
      setSending(false);
      notify.info(
        'AI Model Pending Phase 2',
        'Message displayed in the chat UI. Real AI responses require the FastAPI consultation backend.'
      );
    }, 450);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Main Consultation Chat Column */}
      <section className="flex h-[calc(100vh-11.5rem)] min-h-[500px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-[#172B4D]">
              {currentSession?.title || 'AI Requirements Consultation'}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Guided requirement elicitation with SpecPilot AI
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1E4F91]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#3478C5]" />
            {activeProject?.consultationStatus || 'Pending Backend AI'}
          </span>
        </div>

        {/* Clear Status Notice */}
        <div className="border-b border-slate-100 bg-[#F8FAFC] px-5 py-2.5 text-xs text-[#64748B]">
          {isDevPreview ? (
            <>
              <strong className="font-semibold text-[#172B4D]">DEV Preview:</strong> Chat layout preview with local fixtures.
            </>
          ) : (
            <>
              <strong className="font-semibold text-[#172B4D]">Coming Soon:</strong> Live AI Requirements Consultation is not active yet. Upload your requirement documents and reference images under <strong>Documents &amp; Images</strong> in the meantime.
            </>
          )}
        </div>

        {/* Message Thread */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {!currentSession || currentSession.messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#F4F6F9] text-[#1E4F91]">
                <Icon name="chat" className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-[#172B4D]">No consultation messages yet</p>
              <p className="mt-1 max-w-sm text-xs text-[#64748B]">
                Describe your business problem or attach a reference file below to preview the consultation interface.
              </p>
            </div>
          ) : (
            currentSession.messages.map((m) => {
              if (m.sender === 'system') {
                return (
                  <div
                    key={m.id}
                    className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-[#F4F6F9] px-3.5 py-2.5 text-center text-xs text-[#64748B]"
                  >
                    {m.text}
                  </div>
                );
              }
              const isClient = m.sender === 'client';
              return (
                <div key={m.id} className={`flex gap-3 ${isClient ? 'flex-row-reverse' : ''}`}>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isClient ? 'bg-[#1E4F91] text-white' : 'bg-[#F4F6F9] text-[#1E4F91] ring-1 ring-slate-200'
                    }`}
                  >
                    <Icon name={isClient ? 'user' : 'logo'} className="h-4 w-4" />
                  </span>
                  <div className={`max-w-[78%] ${isClient ? 'text-right' : 'text-left'}`}>
                    <div
                      className={`inline-block rounded-xl px-4 py-2.5 text-left text-sm leading-relaxed ${
                        isClient
                          ? 'bg-[#1E4F91] text-white'
                          : 'border border-slate-200 bg-[#F8FAFC] text-[#172B4D]'
                      }`}
                    >
                      <p>{m.text}</p>
                      {m.attachmentName && (
                        <div
                          className={`mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${
                            isClient ? 'bg-white/15 text-blue-100' : 'bg-white text-[#1E4F91]'
                          }`}
                        >
                          <Icon name="paperclip" className="h-3.5 w-3.5" />
                          <span>{m.attachmentName}</span>
                        </div>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {isClient ? 'You' : 'SpecPilot Assistant'} &bull; {formatTime(m.timestamp)}
                    </p>
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2.5 text-xs text-[#64748B]">
              <Icon name="loader" className="h-4 w-4 animate-spin text-[#1E4F91]" />
              <span>Processing message...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Message Composer */}
        <form onSubmit={handleSend} className="border-t border-slate-200 bg-white p-3.5">
          {attachment && (
            <div className="mb-2.5 flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs text-[#1E4F91]">
              <span className="flex items-center gap-1.5 truncate font-medium">
                <Icon name="paperclip" className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{attachment.name}</span>
              </span>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove attachment"
                className="rounded p-0.5 hover:bg-blue-100"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isDevPreview}
              onClick={() => attachRef.current?.click()}
              title={isDevPreview ? 'Attach document or image' : 'Use Documents & Images to upload files'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-[#64748B] transition-colors hover:bg-[#F4F6F9] hover:text-[#172B4D] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="paperclip" className="h-4 w-4" />
            </button>
            <input
              ref={attachRef}
              type="file"
              accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setAttachment(file);
                e.target.value = '';
              }}
            />
            <input
              type="text"
              value={draft}
              disabled={sending || !isDevPreview}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                isDevPreview
                  ? 'Describe a business workflow, user role, or requirement...'
                  : 'AI Consultation is not enabled yet — coming in the next phase'
              }
              className="h-10 flex-1 rounded-lg border border-slate-300 px-3.5 text-sm text-[#172B4D] placeholder-[#94A3B8] outline-none focus:border-[#1E4F91] focus:ring-2 focus:ring-[#1E4F91]/15 disabled:bg-[#F8FAFC]"
            />
            <button
              type="submit"
              disabled={!isDevPreview || sending || (!draft.trim() && !attachment)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1E4F91] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#163B70] disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Icon name={sending ? 'loader' : 'send'} className={`h-3.5 w-3.5 ${sending ? 'animate-spin' : ''}`} />
              <span>Send</span>
            </button>
          </div>
        </form>
      </section>

      {/* Right Column: Project Context & Conversation History */}
      <aside className="space-y-5 lg:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">Project Context</h3>
          <div className="mt-3 space-y-2.5 text-xs">
            <div>
              <span className="rounded bg-[#F4F6F9] px-2 py-0.5 font-mono font-semibold text-[#1E4F91] ring-1 ring-slate-200">
                {activeProject?.projectId}
              </span>
              <p className="mt-1.5 text-sm font-bold text-[#172B4D]">{activeProject?.name}</p>
            </div>
            <p className="leading-relaxed text-[#64748B]">{activeProject?.description}</p>
            <div className="border-t border-slate-100 pt-2.5">
              <p className="text-[11px] text-[#64748B]">Assigned Manager</p>
              <p className="font-semibold text-[#172B4D]">{activeProject?.manager?.name}</p>
            </div>
            <div className="border-t border-slate-100 pt-2.5">
              <p className="text-[11px] text-[#64748B]">Reference Files Uploaded</p>
              <p className="font-semibold text-[#172B4D]">{files.length} files available</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">Conversation History</h3>
          {projectSessions.length === 0 ? (
            <p className="mt-3 text-xs text-[#64748B]">No past consultation sessions yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {projectSessions.map((sess) => {
                const active = sess.id === currentSession?.id;
                return (
                  <li key={sess.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedSessionId(sess.id)}
                      className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#1E4F91] bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <p className="truncate text-xs font-semibold text-[#172B4D]">{sess.title}</p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        {sess.messages.length} entries &bull; {sess.status}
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
