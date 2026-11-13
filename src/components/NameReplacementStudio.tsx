import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, Loader2, ScanText, Upload, WandSparkles } from 'lucide-react';

type DetectedName = {
  id: string;
  text: string;
  confidence: number;
  box: { x: number; y: number; width: number; height: number };
};

type AnalysisResponse = {
  imageWidth: number;
  imageHeight: number;
  regions: DetectedName[];
};

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

async function postImage(path: string, file: File, names?: string[]) {
  const body = new FormData();
  body.append('image', file);
  if (names) body.append('names', JSON.stringify(names));
  const csrfCookie = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('eclipse_dashboard_csrf='));
  let csrfToken = '';
  if (csrfCookie) {
    try { csrfToken = decodeURIComponent(csrfCookie.slice('eclipse_dashboard_csrf='.length)); } catch { csrfToken = ''; }
  }
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: { Accept: 'application/json', ...(csrfToken ? { 'X-ECLIPSE-CSRF-TOKEN': csrfToken } : {}) },
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || 'The image service is unavailable.'));
  return payload;
}

export default function NameReplacementStudio({ names }: { names: string[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [editedRegions, setEditedRegions] = useState<DetectedName[]>([]);
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'analyze' | 'render' | null>(null);
  const [message, setMessage] = useState('');
  const [resultUrl, setResultUrl] = useState('');
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => () => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
  }, [resultUrl]);

  const assignedNames = useMemo(() => names.map((name, index) => name.trim() || 'Player ' + (index + 1)).filter(Boolean), [names]);

  const chooseFile = (next: File | null) => {
    setMessage('');
    setAnalysis(null);
    setEditedRegions([]);
    setReplacements({});
    setResultUrl('');
    if (!next) return;
    if (!next.type.startsWith('image/')) {
      setMessage('Choose a PNG, JPG, or WebP image.');
      return;
    }
    if (next.size > MAX_IMAGE_BYTES) {
      setMessage('This image is larger than 12 MB. Choose a smaller image for a smoother mobile workflow.');
      return;
    }
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
  };

  const analyze = async () => {
    if (!file) return;
    setBusy('analyze');
    setMessage('');
    try {
      const payload = await postImage('/api/creative/name-replacement/analyze', file) as AnalysisResponse;
      if (!Array.isArray(payload.regions) || !payload.regions.length) {
        setMessage('No readable name regions were detected. Try a sharper image or use manual region selection when it becomes available.');
        return;
      }
      setAnalysis(payload);
      setEditedRegions(payload.regions);
      setReplacements(Object.fromEntries(payload.regions.map((region, index) => [region.id, assignedNames[index] || region.text])));
      setMessage('Review every detected name before continuing. OCR can misread stylized lettering.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not analyze this image.');
    } finally {
      setBusy(null);
    }
  };

  const render = async () => {
    if (!file || !analysis || !editedRegions.length) return;
    const mapped = editedRegions.map(region => ({ ...region, replacement: replacements[region.id] ?? '' }));
    if (mapped.some(region => !region.replacement.trim())) {
      setMessage('Every detected region needs a replacement name. Remove unused regions or fill in the missing names.');
      return;
    }
    setBusy('render');
    setMessage('');
    try {
      const body = new FormData();
      body.append('image', file);
      body.append('regions', JSON.stringify(mapped));
      const csrfCookie = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('eclipse_dashboard_csrf='));
      let csrfToken = '';
      if (csrfCookie) {
        try { csrfToken = decodeURIComponent(csrfCookie.slice('eclipse_dashboard_csrf='.length)); } catch { csrfToken = ''; }
      }
      const response = await fetch('/api/creative/name-replacement/render', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json', ...(csrfToken ? { 'X-ECLIPSE-CSRF-TOKEN': csrfToken } : {}) },
        body,
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(String(payload.error || 'The image reconstruction service is unavailable.'));
      }
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('The image service returned an invalid preview.');
      setResultUrl(URL.createObjectURL(blob));
      setMessage('Preview generated. Check spelling, alignment, and background cleanup before exporting.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not generate the replacement preview.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5" aria-labelledby="name-replacement-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-amber-200/15 bg-amber-200/[.06] text-amber-100/80"><WandSparkles size={18} /></div>
          <div>
            <p className="text-[9px] uppercase tracking-[.2em] text-white/35">SDP / Name replacement</p>
            <h3 id="name-replacement-title" className="mt-1 text-sm font-semibold text-white/85">Automatic name replacement</h3>
          </div>
        </div>
        <span className="rounded-full border border-amber-200/15 bg-amber-200/[.05] px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[.12em] text-amber-100/65">Review required</span>
      </div>

      <p className="mt-3 max-w-3xl text-[10px] leading-5 text-white/45">Upload the original banner at full resolution. ECLIPSE will identify text regions, map your lineup, and prepare a preview for approval. Original artwork should remain untouched outside the selected name areas.</p>

      <label className="mt-4 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-black/20 px-4 py-5 text-center transition hover:border-amber-200/30 hover:bg-amber-200/[.025]">
        <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={event => chooseFile(event.target.files?.[0] || null)} />
        {file ? <ImagePlus size={20} className="text-amber-100/70" /> : <Upload size={20} className="text-white/35" />}
        <span className="mt-2 text-[10px] font-semibold text-white/75">{file ? file.name : 'Upload banner image'}</span>
        <span className="mt-1 text-[9px] text-white/35">PNG or JPG · up to 12 MB</span>
      </label>

      {previewUrl && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(220px,.8fr)]">
          <div className="min-w-0">
            <p className="mb-2 text-[9px] font-semibold uppercase tracking-[.14em] text-white/40">Source image</p>
            <div className="overflow-hidden rounded-xl border border-white/10 bg-black/30">
              <img ref={imageRef} src={resultUrl || previewUrl} alt="Banner preview" className="max-h-[420px] w-full object-contain" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={analyze} disabled={busy !== null || !file} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-amber-200/20 bg-amber-200/[.08] px-3 text-[9px] font-semibold uppercase tracking-[.1em] text-amber-100/80 disabled:opacity-40">
                {busy === 'analyze' ? <Loader2 size={13} className="animate-spin" /> : <ScanText size={13} />}
                Detect names
              </button>
              <button type="button" onClick={render} disabled={busy !== null || !analysis} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-[9px] font-semibold uppercase tracking-[.1em] text-white/65 disabled:opacity-35">
                {busy === 'render' ? <Loader2 size={13} className="animate-spin" /> : <WandSparkles size={13} />}
                Replace & preview
              </button>
            </div>
          </div>
          <div className="min-w-0">
            <p className="mb-2 text-[9px] font-semibold uppercase tracking-[.14em] text-white/40">Detected names · verify before rendering</p>
            {editedRegions.length ? (
              <div className="space-y-2">
                {editedRegions.map((region, index) => (
                  <label key={region.id} className="block rounded-xl border border-white/10 bg-black/20 p-3">
                    <span className="flex items-center justify-between gap-2 text-[9px] text-white/40">
                      <span>Detected: {region.text}</span>
                      <span>{Math.round(region.confidence * 100)}% confidence</span>
                    </span>
                    <input value={replacements[region.id] ?? ''} onChange={event => setReplacements(current => ({ ...current, [region.id]: event.target.value }))} placeholder={assignedNames[index] || 'Replacement name'} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[10px] text-white/80 outline-none focus:border-amber-200/30" />
                  </label>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-4 text-[9px] leading-5 text-white/35">No detected text yet. Upload a banner and run detection to see the name mapping here.</div>
            )}
            {resultUrl && <p className="mt-3 flex items-center gap-2 text-[9px] text-emerald-100/70"><Check size={13} /> Preview ready</p>}
          </div>
        </div>
      )}

      {message && <p role="status" className="mt-4 rounded-xl border border-amber-200/15 bg-amber-200/[.05] px-3 py-2.5 text-[9px] leading-5 text-amber-100/75">{message}</p>}
      <p className="mt-3 text-[8px] leading-4 text-white/25">Automatic detection and clean background reconstruction require the companion image-processing API and OCR/inpainting configuration. ECLIPSE will not claim a successful replacement until the server returns a rendered image.</p>
    </section>
  );
}
