import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import RequirementDialog from '../../components/RequirementDialog';
import Icon from '../../components/icons';
import { sendClarification } from '../../services/clientApi';
import { normalizeApiError } from '../../api/client';

export default function SharedRequirementDialog({ req, onClose }) {
  const { activeProject, refreshProjectData, isDevPreview } = useOutletContext();
  const [reply, setReply] = useState(req.reply);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setError('');
    try {
      setReply(await sendClarification(req, text.trim()));
      if (activeProject?.projectId === req.projectId) refreshProjectData(req.projectId);
    } catch (err) {
      setError(normalizeApiError(err).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <RequirementDialog label={req.id} onClose={onClose}>
      <section className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-xl bg-white shadow-xl">
        <header className="flex shrink-0 items-center justify-between border-b px-5 py-3">
          <div>
            <p className="text-xs text-stone-600">{req.projectId} · {req.id}</p>
            <h2 className="font-semibold">{req.questions?.length ? 'Ambiguous requirement' : req.status + ' requirement'}</h2>
          </div>
          <button type="button" aria-label="Close requirement" className="rounded-lg hover:bg-stone-100" onClick={onClose}>
            <Icon name="x" className="h-5 w-5" />
          </button>
        </header>
        <div className="space-y-4 overflow-y-auto overscroll-contain break-words p-5 text-sm">
          <p className="whitespace-pre-wrap">{req.description}</p>
          {!!req.questions?.length && (
            <div className="space-y-2 rounded-lg bg-mist-50 p-4 text-mist-900">
              <strong>Can you clarify?</strong>
              {req.questions.map((q, i) => <p key={i}>{q}</p>)}
            </div>
          )}
          {reply ? <div role="status" className="rounded-lg bg-emerald-50 p-4 text-emerald-900">
            <strong>Clarification sent to your manager</strong>
            <p className="whitespace-pre-wrap">{reply}</p>
          </div> : !!req.questions?.length && !isDevPreview && (
            <form onSubmit={submit} className="space-y-2">
              <label className="block font-semibold" htmlFor="clarification">Your clarification</label>
              <textarea id="clarification" required maxLength={2000} rows={4} value={text}
                className="w-full rounded-lg border border-stone-300 p-3" onChange={e => setText(e.target.value)} />
              {error && <p role="alert" className="text-red-700">{error}</p>}
              <button type="submit" disabled={busy || !text.trim()}
                className="rounded-lg dashboard-action px-4 py-2 text-white disabled:opacity-50">
                {busy ? 'Sending…' : 'Send to manager'}
              </button>
            </form>
          )}
        </div>
        <footer className="flex items-center justify-between border-t px-5 py-3 text-xs">
          <span>Shared {new Date(req.sharedAt).toLocaleDateString()}</span>
          <button type="button" className="rounded border px-4 py-2" onClick={onClose}>Close</button>
        </footer>
      </section>
    </RequirementDialog>
  );
}
