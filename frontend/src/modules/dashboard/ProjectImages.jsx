import { clearWorkspaceCache } from '../../api/workspaceCache';
import WorkspaceLoader from '../../components/WorkspaceLoader';
import { useEffect, useState } from 'react';
import {
  downloadProjectFile,
  fetchProjectFilePreviewBlob,
  getProjectFileExtraction,
  listProjectFiles,
  retryProjectFileProcessing,
} from '../../services/projectsApi';

function SourceDetails({ projectId, file, onQueued }) {
  const [retry, setRetry] = useState('');
  const image = file.category === 'image';
  const [preview, setPreview] = useState('');
  const [text, setText] = useState(null);
  const [downloadError, setDownloadError] = useState(false);

  useEffect(() => {
    let active = true;
    let url;
    if (file.category !== 'image') return;
    if (/\.(png|jpe?g|bmp)$/i.test(file.name)) {
      fetchProjectFilePreviewBlob(projectId, file.id).then((blob) => {
        if (active) {
          url = URL.createObjectURL(blob);
          setPreview(url);
        }
      }).catch(() => active && setPreview('failed'));
    } else {
      setPreview('failed');
    }
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [projectId, file.id, file.name, file.category]);

  const processed = ['Completed', 'Needs Review'].includes(file.processingStatus);
  useEffect(() => {
    if (!processed) return;
    let active = true;
    getProjectFileExtraction(projectId, file.id).then(({ extraction }) => {
      if (active) setText(extraction?.cleanedText || extraction?.rawText || 'No readable text detected.');
    }).catch(() => active && setText('Could not load extracted text. Refresh to retry.'));
    return () => { active = false; };
  }, [projectId, file.id, file.processedAt, processed]);

  return (
    <div className={`grid gap-4 py-3 text-sm ${image ? 'md:grid-cols-2' : ''}`}>
      <div className={image ? '' : 'order-last'}>
        {file.category !== 'image' ? null : preview && preview !== 'failed' ? (
          <a href={preview} target="_blank" rel="noreferrer">
            <img src={preview} alt={file.name} className="max-h-64 rounded border object-contain"
              onError={() => setPreview('failed')} />
          </a>
        ) : <p>{preview ? 'Download to view this image.' : 'Loading image…'}</p>}
        <button type="button" className="mt-2 font-semibold text-berry-800 underline"
          onClick={async () => {
            setDownloadError(false);
            try { await downloadProjectFile(projectId, file.id, file.name); }
            catch { setDownloadError(true); }
          }}>Download original</button>
        {image && (processed || file.processingStatus === 'Failed') && (
          <button type="button" disabled={retry === 'busy'}
            className="ml-4 rounded border px-3 py-1 text-berry-800 disabled:opacity-50"
            onClick={async () => {
              setRetry('busy');
              try {
                await retryProjectFileProcessing(projectId, file.id);
                onQueued();
              } catch { setRetry('error'); }
            }}>{retry === 'busy' ? 'Starting...' : 'Re-run OCR'}</button>
        )}
        {retry === 'error' && <p role="alert">Could not start OCR. Please retry.</p>}
        {downloadError && <p role="alert">Download failed. Please retry.</p>}
      </div>
      <div className="min-w-0">
        <h4 className="font-semibold">{file.category === 'image' ? 'Extracted image text (OCR)' : 'Extracted document text'}
          {file.ocrConfidence != null && ` · ${file.ocrConfidence}% confidence`}
        </h4>
        <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words">
          {processed ? text ?? 'Loading text…' : file.processingError || file.processingStatus}
        </p>
      </div>
    </div>
  );
}

function SourceDisclosure({ initiallyOpen, ...props }) {
  const [expanded, setExpanded] = useState(null);
  const open = expanded ?? initiallyOpen;
  return (
    <details open={open} className="mt-2">
      <summary className="cursor-pointer text-xs font-semibold text-berry-800"
        onClick={event => { event.preventDefault(); setExpanded(!open); }}>
        {props.file.category === 'image' ? 'Image and OCR text' : 'Original document and extracted text'}
      </summary>
      {open && <SourceDetails {...props} />}
    </details>
  );
}

export function groupUploads(files, requirements, filtered) {
  const groups = new Map(files.map(file => [file.id, { file, rows: [] }]));
  for (const req of requirements) {
    const id = req.sourceDocumentId;
    if (!groups.has(id)) groups.set(id, { file: { id, name: req.sourceDocumentName }, rows: [] });
    groups.get(id).rows.push(req);
  }
  return [...groups.values()].filter(group => !filtered || group.rows.length);
}

export function ReviewUploads({ projectId, requirements = [], filtered, loading, reload, children, imagesOnly = false }) {
  const [files, setFiles] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    let timer;
    let processing = false;
    async function load() {
      try {
        const data = await listProjectFiles(projectId, imagesOnly ? 'image' : '');
        if (!active) return;
        setError(false);
        setFiles(data.files);
        if (processing) { clearWorkspaceCache(); reload?.(projectId); }
        processing = data.files.some(f => ['Uploaded', 'Queued', 'Extracting', 'OCR Processing'].includes(f.processingStatus));
        if (processing) timer = setTimeout(load, 4000);
      } catch {
        if (active) setError(true);
      }
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, [projectId, refresh, imagesOnly, reload]);

  const groups = groupUploads(files || [], requirements, filtered);
  return (
    <section className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{imagesOnly ? 'Uploaded images' : 'Requirements by upload'} ({groups.length})</h3>
        <button type="button" className="text-xs font-semibold text-berry-800"
          onClick={() => { clearWorkspaceCache(); setRefresh(n => n + 1); reload?.(projectId); }}>Refresh uploads</button>
      </div>
      {error ? <p role="alert">Could not load uploads. Refresh to retry.</p> :
        !files || loading ? <WorkspaceLoader compact label="Loading uploads" /> : !groups.length && <p>{filtered ? 'No matching requirements.' :
          imagesOnly ? 'No images uploaded to this project.' : 'No uploads yet.'}</p>}
      {groups.map(({ file, rows }) => (
        <article key={file.id} className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
          <div className="px-4 py-3">
            <h4 className="break-all font-semibold text-brand-dark">{file.name}</h4>
            <p className="mt-1 text-xs text-stone-600">
              {[file.uploadedBy?.name, file.processingStatus, !imagesOnly && `${rows.length} requirements`,
                !imagesOnly && `${rows.reduce((n, r) => n + (r.ambiguityFlags?.length || 0), 0)} ambiguity flags`]
                .filter(Boolean).join(' · ')}
            </p>
            {file.category && (
              <SourceDisclosure key={refresh} projectId={projectId} file={file}
                initiallyOpen={imagesOnly || file.category === 'image' || (!loading && !rows.length)}
                onQueued={() => setRefresh(n => n + 1)} />
            )}
            {!imagesOnly && !loading && !rows.length && <p className="text-xs text-stone-600">No requirements identified yet.</p>}
          </div>
          {rows.length > 0 && children(rows)}
        </article>
      ))}
    </section>
  );
}

export default function ProjectImages({ projects, onReview }) {
  const [chosen, setId] = useState('');
  const id = (projects.find(p => p.projectId === chosen) || projects.find(p => p.imagesCount) || projects[0]).projectId;
  return (
    <section className="col-span-full space-y-4 rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select aria-label="Project for uploaded images" value={id} onChange={e => setId(e.target.value)}
          className="max-w-full rounded-lg border p-2 text-sm">
          {projects.map(p => <option key={p.projectId} value={p.projectId}>{p.projectId} — {p.name}</option>)}
        </select>
        <button type="button" onClick={() => onReview(id)} className="rounded-lg dashboard-action px-3 py-2 text-sm text-white">
          Review all documents and images
        </button>
      </div>
      <ReviewUploads key={id} projectId={id} imagesOnly />
    </section>
  );
}
