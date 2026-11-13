import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Layers3,
  LockKeyhole,
  Palette,
  Pin,
  Search,
  Sparkles,
} from 'lucide-react';

const EXAMPLE_BRIEF = 'Dark cyberpunk esports banner, purple and black, cinematic lighting';

export default function CreativeStudio() {
  const [brief, setBrief] = useState(EXAMPLE_BRIEF);
  const [names, setNames] = useState('');
  const [style, setStyle] = useState('Match my description');
  const [aspect, setAspect] = useState('Wide banner');
  const [notice, setNotice] = useState('');

  const nameList = useMemo(
    () => names.split(/\\r?\\n/).map((name) => name.trim()).filter(Boolean),
    [names],
  );

  const prepareBrief = () => {
    if (!brief.trim()) {
      setNotice('Describe the banner style before preparing your request.');
      return;
    }
    if (!nameList.length) {
      setNotice('Add at least one name, with each player on a separate line.');
      return;
    }
    setNotice(`Brief prepared for ${nameList.length} name slot${nameList.length === 1 ? '' : 's'}. Pinterest search and image editing will activate after the server integration is configured.`);
  };

  return (
    <section className="creative-studio space-y-5" aria-labelledby="creative-studio-title">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(circle_at_85%_15%,rgba(191,155,91,.16),transparent_34%),linear-gradient(135deg,rgba(24,20,17,.96),rgba(9,9,12,.98))] p-5 sm:p-7">
        <div className="absolute -right-12 -top-16 h-56 w-56 rounded-full border border-amber-200/10" />
        <div className="absolute -right-4 -top-8 h-40 w-40 rounded-full border border-amber-200/10" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[9px] font-semibold uppercase tracking-[.28em] text-amber-200/65">ECLIPSE / CREATIVE</p>
            <h2 id="creative-studio-title" className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Creative Studio</h2>
            <p className="mt-2 max-w-xl text-xs leading-6 text-white/50">Turn a short description into a banner brief, discover three design candidates, and replace the original names with your exact lineup.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-amber-200/15 bg-amber-200/[.06] px-3 py-2 text-[9px] font-semibold uppercase tracking-[.14em] text-amber-100/75">
            <Sparkles size={13} /> Studio workspace
          </div>
        </div>
        <div className="relative mt-6 grid gap-2 sm:grid-cols-3">
          {[
            ['01', 'Describe', 'Tell ECLIPSE what to find'],
            ['02', 'Choose', 'Review three banner options'],
            ['03', 'Personalize', 'Replace names and export'],
          ].map(([number, title, detail]) => (
            <div key={number} className="rounded-2xl border border-white/[.08] bg-black/20 p-3">
              <span className="text-[9px] font-semibold tracking-[.18em] text-amber-200/55">{number}</span>
              <p className="mt-2 text-xs font-semibold text-white/85">{title}</p>
              <p className="mt-1 text-[10px] text-white/40">{detail}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(280px,.85fr)]">
        <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-amber-200/15 bg-amber-200/[.06] text-amber-100/80"><ImageIcon size={18} /></div>
            <div>
              <p className="text-[9px] uppercase tracking-[.2em] text-white/35">Banner request</p>
              <h3 className="mt-1 text-sm font-semibold text-white/85">Describe your design</h3>
            </div>
          </div>

          <label className="mt-5 block text-[9px] font-semibold uppercase tracking-[.15em] text-white/45" htmlFor="sdp-banner-brief">What should the banner look like?</label>
          <textarea id="sdp-banner-brief" value={brief} onChange={(event) => { setBrief(event.target.value); setNotice(''); }} rows={4} maxLength={700} placeholder="Example: dark anime esports banner, red and black, five character spaces…" className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-xs leading-6 text-white/80 outline-none transition placeholder:text-white/20 focus:border-amber-200/30" />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[9px] text-white/30">Be specific about theme, colors, characters, and layout.</span>
            <span className="text-[9px] tabular-nums text-white/30">{brief.length}/700</span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[9px] font-semibold uppercase tracking-[.15em] text-white/45" htmlFor="sdp-style">Style matching</label>
              <select id="sdp-style" value={style} onChange={(event) => setStyle(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111015] px-3 py-3 text-xs text-white/75 outline-none focus:border-amber-200/30">
                <option>Match my description</option>
                <option>Anime / manga</option>
                <option>Esports / gaming</option>
                <option>Cinematic / fantasy</option>
                <option>Minimal / modern</option>
                <option>Cyberpunk / futuristic</option>
              </select>
            </div>
            <div>
              <label className="block text-[9px] font-semibold uppercase tracking-[.15em] text-white/45" htmlFor="sdp-aspect">Banner format</label>
              <select id="sdp-aspect" value={aspect} onChange={(event) => setAspect(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111015] px-3 py-3 text-xs text-white/75 outline-none focus:border-amber-200/30">
                <option>Wide banner</option>
                <option>Landscape poster</option>
                <option>Square team card</option>
                <option>Use source dimensions</option>
              </select>
            </div>
          </div>

          <label className="mt-5 block text-[9px] font-semibold uppercase tracking-[.15em] text-white/45" htmlFor="sdp-player-names">Names to insert · one per line</label>
          <textarea id="sdp-player-names" value={names} onChange={(event) => { setNames(event.target.value); setNotice(''); }} rows={6} maxLength={1000} placeholder={'LUCIEN\nIYA\nRAI\nLUCKI\nJIRO'} className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-xs leading-6 text-white/80 outline-none transition placeholder:text-white/20 focus:border-amber-200/30" />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[9px] text-white/35">Names will be applied in this exact order.</span>
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-[9px] text-white/55">{nameList.length} name slots</span>
          </div>

          {notice && <p role="status" className="mt-4 rounded-xl border border-amber-200/15 bg-amber-200/[.05] px-3 py-2.5 text-[10px] leading-5 text-amber-100/75">{notice}</p>}

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={prepareBrief} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-gradient-to-r from-amber-100/90 to-amber-300/80 px-4 text-[10px] font-bold uppercase tracking-[.1em] text-[#17120a] transition hover:brightness-105">
              <Sparkles size={14} /> Prepare banner brief <ArrowRight size={14} />
            </button>
            <button type="button" onClick={() => { setBrief(''); setNames(''); setNotice(''); }} className="min-h-11 rounded-xl border border-white/10 px-4 text-[10px] font-semibold uppercase tracking-[.1em] text-white/45 transition hover:bg-white/[.04] hover:text-white/75">Clear</button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Pin size={16} className="text-rose-200/75" />
                <h3 className="text-xs font-semibold text-white/85">Pinterest connection</h3>
              </div>
              <span className="rounded-full border border-amber-200/15 bg-amber-200/[.05] px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[.12em] text-amber-100/70">Setup required</span>
            </div>
            <p className="mt-3 text-[10px] leading-5 text-white/45">Pinterest will provide the inspiration search and eligible source Pins. ECLIPSE will keep your account authorization on the server rather than exposing tokens in the browser.</p>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[.07] bg-black/20 p-3">
              <LockKeyhole size={14} className="shrink-0 text-white/35" />
              <p className="text-[9px] leading-4 text-white/40">OAuth credentials, redirect URL, and approved API scopes still need to be configured.</p>
            </div>
            <button type="button" disabled className="mt-4 inline-flex min-h-10 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.025] px-3 text-[9px] font-semibold uppercase tracking-[.12em] text-white/30" title="Pinterest OAuth backend is not configured yet">
              <Pin size={13} /> Connect Pinterest · coming next
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Layers3 size={16} className="text-amber-100/70" />
              <h3 className="text-xs font-semibold text-white/85">Three-choice selection</h3>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[1, 2, 3].map((choice) => (
                <div key={choice} className="flex aspect-[16/10] flex-col items-center justify-center rounded-lg border border-dashed border-white/10 bg-black/20 text-center">
                  <Search size={15} className="text-white/20" />
                  <span className="mt-2 text-[8px] font-semibold uppercase tracking-[.12em] text-white/30">Choice {choice}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[9px] leading-5 text-white/35">Search results will appear here after Pinterest OAuth and the server-side search pipeline are connected. No placeholder images are presented as real results.</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-200/65" />
              <p className="text-[10px] font-semibold text-white/75">Name replacement pipeline</p>
            </div>
            <p className="mt-2 text-[9px] leading-5 text-white/40">After you select a banner, ECLIPSE will detect the name areas, replace the original text, preserve the artwork, and prepare an export preview. Image-editing service configuration is still required.</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[.07] pt-4">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[.15em] text-white/35">SDP Generator</p>
          <p className="mt-1 text-[9px] text-white/30">Creative workspace · owner access only</p>
        </div>
        <span className="text-[9px] text-white/25">Brief settings: {style} · {aspect}</span>
      </div>
    </section>
  );
}
