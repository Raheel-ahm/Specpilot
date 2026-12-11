import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as store from '../../services/store';
import { Badge, Button, Card, EmptyState, Modal, PageHeader, cx } from '../../components/ui';
import Icon from '../../components/icons';

const ACCEPT = '.pdf,.docx,.txt,.png,.jpg,.jpeg';
const MAX_MB = 10;

const KIND = (name) => {
  const ext = name.split('.').pop().toLowerCase();
  if (['png', 'jpg', 'jpeg'].includes(ext)) return 'Image';
  return ext.toUpperCase();
};
const KIND_TONE = { PDF: 'red', DOCX: 'blue', TXT: 'slate', Image: 'amber', Transcript: 'violet' };
const KIND_TOOL = { PDF: 'pdf-parse', DOCX: 'mammoth', TXT: 'plain text', Image: 'Tesseract OCR' };

const fmtSize = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

// Until the backend is connected only TXT is read in the browser.
// Other formats get placeholder text showing where the extractor output will appear.
async function extract(file, kind) {
  if (kind === 'TXT') return file.text();
  return (
    `[${KIND_TOOL[kind]} output for ${file.name}] ` +
    'The system shall allow users to register with an email address and password. ' +
    'Users should be able to reset a forgotten password. ' +
    'The dashboard must load quickly.'
  );
}

export default function AcquisitionPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [sources, setSources] = useState([]);
  const [queue, setQueue] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState(null);

  const refresh = () => store.listSources(projectId).then(setSources);
  useEffect(() => {
    refresh();
  }, [projectId]);

  const handleFiles = async (files) => {
    for (const file of Array.from(files)) {
      const id = `${file.name}-${Date.now()}`;
      const kind = KIND(file.name);
      const push = (patch) => setQueue((q) => q.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      if (!ACCEPT.split(',').some((a) => file.name.toLowerCase().endsWith(a))) {
        setQueue((q) => [...q, { id, name: file.name, step: 'error', message: 'Unsupported file type' }]);
        continue;
      }
      if (file.size > MAX_MB * 1048576) {
        setQueue((q) => [...q, { id, name: file.name, step: 'error', message: `Larger than ${MAX_MB} MB` }]);
        continue;
      }
      setQueue((q) => [...q, { id, name: file.name, step: 'uploading' }]);
      await new Promise((r) => setTimeout(r, 400));
      push({ step: 'extracting', message: KIND_TOOL[kind] });
      const text = (await extract(file, kind)).replace(/\s+/g, ' ').trim();
      await store.addSource(projectId, { name: file.name, kind, size: file.size, text });
      push({ step: 'done' });
      refresh();
      setTimeout(() => setQueue((q) => q.filter((x) => x.id !== id)), 2500);
    }
  };

  const remove = async (id) => {
    await store.deleteSource(id);
    refresh();
  };

  return (
    <>
      <PageHeader
        title="Upload documents"
        description="Upload requirement documents. Text is extracted, normalised and stored for the NLP engine."
        actions={sources.length > 0 && <Button icon="arrowRight" onClick={() => navigate('../nlp')}>Analyse with NLP</Button>}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={cx(
          'flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition',
          dragging ? 'border-slate-900 bg-slate-100' : 'border-slate-200 bg-white hover:border-slate-300'
        )}
      >
        <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-600">
          <Icon name="upload" className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-slate-900">Drop files here or click to browse</p>
        <p className="mt-1 text-xs text-slate-500">PDF, DOCX, TXT, PNG or JPG, up to {MAX_MB} MB each</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {queue.length > 0 && (
        <div className="mt-4 space-y-2">
          {queue.map((q) => (
            <Card key={q.id} className="flex items-center gap-3 px-4 py-2.5">
              <Icon name="file" className="h-4 w-4 text-slate-400" />
              <span className="flex-1 truncate text-sm text-slate-700">{q.name}</span>
              <span
                className={cx(
                  'text-xs',
                  q.step === 'error' ? 'text-red-600' : q.step === 'done' ? 'text-emerald-600' : 'text-slate-500'
                )}
              >
                {q.step === 'uploading' && 'Uploading...'}
                {q.step === 'extracting' && `Extracting text (${q.message})...`}
                {q.step === 'done' && 'Stored'}
                {q.step === 'error' && q.message}
              </span>
            </Card>
          ))}
        </div>
      )}

      <h2 className="mb-3 mt-8 text-sm font-semibold text-slate-900">Upload history</h2>
      <Card className="overflow-hidden">
        {sources.length === 0 ? (
          <EmptyState icon="file" title="No documents yet" description="Uploaded files and approved consultation transcripts appear here." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">File</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Size</th>
                <th className="px-4 py-2.5 font-medium">Uploaded</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sources.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="max-w-xs truncate px-4 py-2.5 text-slate-800">{s.name}</td>
                  <td className="px-4 py-2.5"><Badge tone={KIND_TONE[s.kind]}>{s.kind}</Badge></td>
                  <td className="px-4 py-2.5 text-slate-500">{fmtSize(s.size)}</td>
                  <td className="px-4 py-2.5 text-slate-500">{new Date(s.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setPreview(s)} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="View text">
                        <Icon name="file" />
                      </button>
                      <button onClick={() => remove(s.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Delete">
                        <Icon name="trash" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={!!preview} title={preview?.name} onClose={() => setPreview(null)}>
        <p className="mb-2 text-xs text-slate-500">Normalised text, {preview?.text.length} characters</p>
        <div className="max-h-80 overflow-y-auto rounded-md bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">{preview?.text}</div>
      </Modal>
    </>
  );
}
