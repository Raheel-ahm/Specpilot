import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as store from '../../services/store';
import { analyze } from '../../services/nlp';
import { Badge, Button, Card, EmptyState, PageHeader, Stat, cx } from '../../components/ui';
import Icon from '../../components/icons';

const cacheKey = (id) => `specpilot.nlp.${id}`;

function Highlight({ text, words }) {
  if (!words.length) return text;
  const re = new RegExp(`\\b(${words.map((w) => w.replace(/[/]/g, '\\/')).join('|')})\\b`, 'gi');
  return text.split(re).map((part, i) =>
    words.some((w) => w.toLowerCase() === part.toLowerCase()) ? (
      <mark key={i} className="rounded bg-mist-100 px-0.5 text-mist-900">{part}</mark>
    ) : (
      part
    )
  );
}

export default function NlpPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [sources, setSources] = useState([]);
  const [selected, setSelected] = useState([]);
  const [result, setResult] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(cacheKey(projectId)));
    } catch {
      return null;
    }
  });
  const [running, setRunning] = useState(false);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    store.listSources(projectId).then((s) => {
      setSources(s);
      setSelected(s.map((x) => x.id));
    });
  }, [projectId]);

  const run = () => {
    setRunning(true);
    setTimeout(() => {
      const text = sources.filter((s) => selected.includes(s.id)).map((s) => s.text).join(' ');
      const r = { ...analyze(text), at: new Date().toISOString() };
      localStorage.setItem(cacheKey(projectId), JSON.stringify(r));
      setResult(r);
      setRunning(false);
    }, 700);
  };

  const sendToReview = () => {
    const reqs = result.sentences
      .filter((s) => s.duplicateOf === undefined)
      .map((s, i) => ({
        id: `REQ-${String(i + 1).padStart(3, '0')}`,
        projectId,
        original: s.text,
        refined: s.refined,
        type: s.type,
        vague: s.vague,
        status: 'pending',
      }));
    store.replaceRequirements(projectId, reqs);
    navigate('../review');
  };

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const items = result?.sentences || [];
  const shown = items.filter((s) =>
    filter === 'vague' ? s.vague.length : filter === 'dup' ? s.duplicateOf !== undefined : filter === 'nfr' ? s.type === 'NFR' : true
  );

  return (
    <>
      <PageHeader
        title="NLP results"
        description="Sentence splitting, vague word detection, TF-IDF duplicate detection and FR / NFR classification."
        actions={result && <Button icon="arrowRight" onClick={sendToReview}>Send to review</Button>}
      />

      <Card className="mb-6 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-medium text-stone-900">Sources</p>
          <Button size="sm" icon="play" onClick={run} disabled={!selected.length || running}>
            {running ? 'Analysing...' : 'Run analysis'}
          </Button>
        </div>
        {sources.length === 0 ? (
          <p className="text-sm text-stone-500">
            No sources yet. Upload a document or approve a consultation transcript first.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sources.map((s) => (
              <button
                key={s.id}
                onClick={() => toggle(s.id)}
                className={cx(
                  'flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition',
                  selected.includes(s.id) ? 'border-brand-primary bg-berry-50 text-brand-text' : 'border-stone-200 text-stone-600 hover:border-stone-300'
                )}
              >
                <Icon name={selected.includes(s.id) ? 'check' : 'file'} className="h-3.5 w-3.5" />
                <span className="max-w-[14rem] truncate">{s.name}</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {!result ? (
        <Card>
          <EmptyState icon="cpu" title="No analysis yet" description="Select one or more sources and run the analysis." />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Sentences" value={items.length} />
            <Stat label="With vague words" value={items.filter((s) => s.vague.length).length} tone="amber" />
            <Stat label="Duplicates" value={items.filter((s) => s.duplicateOf !== undefined).length} tone="red" />
            <Stat
              label="FR / NFR"
              value={`${items.filter((s) => s.type === 'FR').length} / ${items.filter((s) => s.type === 'NFR').length}`}
            />
          </div>

          <div className="mb-3 flex gap-1 border-b border-stone-200">
            {[
              ['all', 'All'],
              ['vague', 'Vague'],
              ['dup', 'Duplicates'],
              ['nfr', 'Non-functional'],
            ].map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cx(
                  '-mb-px border-b-2 px-3 py-2 text-sm transition',
                  filter === k ? 'border-stone-900 font-medium text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-700'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <Card className="divide-y divide-stone-100">
            {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-stone-500">Nothing in this filter.</p>}
            {shown.map((s) => (
              <div key={s.index} className="flex gap-4 px-4 py-3">
                <span className="w-6 shrink-0 pt-0.5 font-mono text-xs text-stone-400">{s.index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className={cx('text-sm leading-relaxed text-stone-800', s.duplicateOf !== undefined && 'text-stone-400 line-through')}>
                    <Highlight text={s.text} words={s.vague} />
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge tone={s.type === 'FR' ? 'blue' : 'violet'}>{s.type}</Badge>
                    {s.vague.length > 0 && (
                      <Badge tone="amber">Vague: {s.vague.join(', ')}</Badge>
                    )}
                    {s.duplicateOf !== undefined && (
                      <Badge tone="red">
                        Duplicate of #{s.duplicateOf + 1} (
                        {Math.round(
                          (result.duplicates.find((d) => d.b === s.index && d.a === s.duplicateOf)?.score || 0) * 100
                        )}
                        % similar)
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </Card>
          <p className="mt-3 text-xs text-stone-400">
            Analysed {new Date(result.at).toLocaleString()}. Duplicates are skipped when sending to review.
          </p>
        </>
      )}
    </>
  );
}
