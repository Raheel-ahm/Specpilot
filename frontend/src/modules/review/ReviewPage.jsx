import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as store from '../../services/store';
import { Badge, Button, Card, EmptyState, PageHeader, cx } from '../../components/ui';
import Icon from '../../components/icons';

const STATUS_TONE = { pending: 'slate', accepted: 'green', edited: 'blue', rejected: 'red' };

export default function ReviewPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [reqs, setReqs] = useState(() => store.listRequirements(projectId));
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('all');
  const [forwarded, setForwarded] = useState(false);

  const update = (id, patch) => {
    store.updateRequirement(id, patch);
    setReqs(store.listRequirements(projectId));
    setForwarded(false);
  };

  const startEdit = (r) => {
    setEditing(r.id);
    setDraft(r.refined);
  };
  const saveEdit = (r) => {
    update(r.id, { refined: draft.trim(), status: 'edited' });
    setEditing(null);
  };

  const count = (s) => reqs.filter((r) => r.status === s).length;
  const approved = count('accepted') + count('edited');
  const done = reqs.length - count('pending');
  const shown = filter === 'all' ? reqs : reqs.filter((r) => r.status === filter);

  if (!reqs.length) {
    return (
      <>
        <PageHeader title="Review" description="Compare original and refined requirements, then accept, edit or reject." />
        <Card>
          <EmptyState
            icon="review"
            title="Nothing to review"
            description="Run the NLP analysis and send the results to review."
            action={<Button icon="arrowRight" onClick={() => navigate('../nlp')}>Go to NLP results</Button>}
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Review"
        description="Compare original and refined requirements, then accept, edit or reject."
        actions={
          <Button icon="check" disabled={!approved || count('pending') > 0} onClick={() => setForwarded(true)}>
            Forward {approved} approved
          </Button>
        }
      />

      {forwarded && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <Icon name="check" /> {approved} approved requirements saved and forwarded for SRS generation.
        </div>
      )}

      <Card className="mb-5 p-4">
        <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
          <span>{done} of {reqs.length} reviewed</span>
          <span>
            {count('accepted')} accepted, {count('edited')} edited, {count('rejected')} rejected
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-slate-900 transition-all" style={{ width: `${(done / reqs.length) * 100}%` }} />
        </div>
      </Card>

      <div className="mb-3 flex gap-1 border-b border-slate-200">
        {['all', 'pending', 'accepted', 'edited', 'rejected'].map((k) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm capitalize transition',
              filter === k ? 'border-slate-900 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
            )}
          >
            {k} {k !== 'all' && <span className="text-slate-400">({count(k)})</span>}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {shown.map((r) => (
          <Card key={r.id} className={cx(r.status === 'rejected' && 'opacity-60')}>
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-medium text-slate-700">{r.id}</span>
                <Badge tone={r.type === 'FR' ? 'blue' : 'violet'}>{r.type}</Badge>
                <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
              </div>
              {editing !== r.id && (
                <div className="flex gap-1.5">
                  <Button size="sm" variant="success" icon="check" onClick={() => update(r.id, { status: 'accepted' })}>Accept</Button>
                  <Button size="sm" variant="secondary" icon="edit" onClick={() => startEdit(r)}>Edit</Button>
                  <Button size="sm" variant="danger" icon="x" onClick={() => update(r.id, { status: 'rejected' })}>Reject</Button>
                </div>
              )}
            </div>
            <div className="grid md:grid-cols-2 md:divide-x divide-slate-100">
              <div className="p-4">
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">Original</p>
                <p className="text-sm leading-relaxed text-slate-600">{r.original}</p>
                {r.vague.length > 0 && <p className="mt-2 text-xs text-amber-700">Vague: {r.vague.join(', ')}</p>}
              </div>
              <div className="bg-slate-50/60 p-4">
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">Refined (IEEE 830)</p>
                {editing === r.id ? (
                  <>
                    <textarea
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={3}
                      className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm outline-none focus:border-slate-500"
                    />
                    <div className="mt-2 flex justify-end gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
                      <Button size="sm" disabled={!draft.trim()} onClick={() => saveEdit(r)}>Save</Button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm leading-relaxed text-slate-900">{r.refined}</p>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
