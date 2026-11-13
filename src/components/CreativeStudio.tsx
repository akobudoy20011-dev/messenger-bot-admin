import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Layers3,
  Loader2,
  LockKeyhole,
  Pin,
  Search,
  Sparkles,
  Unplug,
} from 'lucide-react';

const EXAMPLE_BRIEF = 'Dark cyberpunk esports banner, purple and black, cinematic lighting';

type PinterestStatus = {
  configured: boolean;
  connected: boolean;
  scopes: string[];
  connectedAt?: string | null;
  expiresAt?: string | null;
};

type PinterestBoard = {
  id: string;
  name: string;
  description: string;
  privacy: string;
  pinCount: number;
};

type PinterestImage = { url?: string; width?: number; height?: number };
type PinterestPin = {
  id: string;
  title: string;
  description: string;
  link: string;
  altText: string;
  boardId: string;
  media?: { images?: Record<string, PinterestImage> } | null;
};

function readCookie(name: string) {
  const item = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

async function pinterestApi<T>(path: string, method = 'GET'): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    const csrf = readCookie('eclipse_dashboard_csrf');
    if (csrf) headers['X-ECLIPSE-CSRF-TOKEN'] = csrf;
  }
  const response = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || 'Pinterest request failed.'));
  return payload as T;
}

function getSafePinLink(pin: PinterestPin) {
  try {
    const parsed = new URL(pin.link);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function getPinImage(pin: PinterestPin) {
  const images = pin.media?.images;
  if (!images) return '';
  const candidate = images['600x']?.url || images['400x300']?.url || images['originals']?.url || Object.values(images).find(image => image?.url)?.url || '';
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' && (parsed.hostname === 'pinimg.com' || parsed.hostname.endsWith('.pinimg.com')) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export default function CreativeStudio() {
  const [brief, setBrief] = useState(EXAMPLE_BRIEF);
  const [names, setNames] = useState('');
  const [style, setStyle] = useState('Match my description');
  const [aspect, setAspect] = useState('Wide banner');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState<PinterestStatus | null>(null);
  const [boards, setBoards] = useState<PinterestBoard[]>([]);
  const [pins, setPins] = useState<PinterestPin[]>([]);
  const [selectedBoard, setSelectedBoard] = useState('');
  const [selectedPin, setSelectedPin] = useState('');
  const [pinSearch, setPinSearch] = useState('');
  const [choiceOffset, setChoiceOffset] = useState(0);
  const [bookmark, setBookmark] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const nameList = useMemo(
    () => names.split(/\r?\n/).map(name => name.trim()).filter(Boolean),
    [names],
  );

  const matchingPins = useMemo(() => {
    const query = pinSearch.trim().toLowerCase();
    return query
      ? pins.filter(pin => [pin.title, pin.description, pin.altText].join(' ').toLowerCase().includes(query))
      : pins;
  }, [pins, pinSearch]);
  const visiblePins = matchingPins.slice(choiceOffset, choiceOffset + 3);

  const selectedPinRecord = pins.find(pin => pin.id === selectedPin) || null;

  const loadLibrary = useCallback(async () => {
    const [boardPayload, pinPayload] = await Promise.all([
      pinterestApi<{ items?: PinterestBoard[] }>('/api/creative/pinterest/boards'),
      pinterestApi<{ items?: PinterestPin[]; bookmark?: string | null }>('/api/creative/pinterest/pins'),
    ]);
    setBoards(Array.isArray(boardPayload.items) ? boardPayload.items : []);
    setPins(Array.isArray(pinPayload.items) ? pinPayload.items : []);
    setBookmark(pinPayload.bookmark || null);
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const callbackResult = params.get('creative');
    if (callbackResult) {
      const messages: Record<string, string> = {
        'pinterest-connected': 'Pinterest connected. Your own boards and saved Pins are ready to browse.',
        'pinterest-denied': 'Pinterest authorization was cancelled or denied.',
        'pinterest-invalid': 'Pinterest authorization could not be verified. Please try connecting again.',
        'pinterest-error': 'Pinterest could not complete the connection. Check the app configuration and try again.',
      };
      setNotice(messages[callbackResult] || '');
      params.delete('creative');
      const query = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
    }

    pinterestApi<{ configured: boolean; connected: boolean; scopes?: string[]; connectedAt?: string | null; expiresAt?: string | null }>('/api/creative/pinterest/status')
      .then(async result => {
        if (!active) return;
        const nextStatus = {
          configured: Boolean(result.configured),
          connected: Boolean(result.connected),
          scopes: Array.isArray(result.scopes) ? result.scopes : [],
          connectedAt: result.connectedAt,
          expiresAt: result.expiresAt,
        };
        setStatus(nextStatus);
        if (nextStatus.connected) await loadLibrary();
      })
      .catch(error => {
        if (active) setNotice(error instanceof Error ? error.message : 'Could not check Pinterest connection.');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [loadLibrary]);

  const connectPinterest = async () => {
    setConnecting(true);
    setNotice('');
    try {
      const result = await pinterestApi<{ authorizationUrl: string }>('/api/creative/pinterest/connect', 'POST');
      if (!result.authorizationUrl) throw new Error('Pinterest did not provide an authorization URL.');
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not start Pinterest authorization.');
      setConnecting(false);
    }
  };

  const disconnectPinterest = async () => {
    if (!window.confirm('Disconnect Pinterest from ECLIPSE? This removes the locally stored encrypted tokens.')) return;
    setConnecting(true);
    try {
      await pinterestApi('/api/creative/pinterest/connection', 'DELETE');
      setStatus(current => current ? { ...current, connected: false, scopes: [] } : current);
      setBoards([]);
      setPins([]);
      setSelectedPin('');
      setChoiceOffset(0);
      setSelectedBoard('');
      setBookmark(null);
      setNotice('Pinterest disconnected from ECLIPSE. You can also revoke the app in Pinterest settings.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not disconnect Pinterest.');
    } finally {
      setConnecting(false);
    }
  };

  const chooseBoard = async (boardId: string) => {
    setSelectedBoard(boardId);
    setSelectedPin('');
    setChoiceOffset(0);
    setNotice('');
    if (!boardId) {
      try { await loadLibrary(); } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not load Pins.'); }
      return;
    }
    try {
      const result = await pinterestApi<{ items?: PinterestPin[]; bookmark?: string | null }>(
        '/api/creative/pinterest/boards/' + encodeURIComponent(boardId) + '/pins',
      );
      setPins(Array.isArray(result.items) ? result.items : []);
      setBookmark(result.bookmark || null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load this board.');
    }
  };

  const loadMorePins = async () => {
    if (!bookmark || loadingMore) return;
    setLoadingMore(true);
    try {
      const path = selectedBoard
        ? '/api/creative/pinterest/boards/' + encodeURIComponent(selectedBoard) + '/pins?bookmark=' + encodeURIComponent(bookmark)
        : '/api/creative/pinterest/pins?bookmark=' + encodeURIComponent(bookmark);
      const result = await pinterestApi<{ items?: PinterestPin[]; bookmark?: string | null }>(path);
      setPins(current => [...current, ...(Array.isArray(result.items) ? result.items : [])]);
      setBookmark(result.bookmark || null);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load more Pins.');
      return false;
    } finally {
      setLoadingMore(false);
    }
  };

  const prepareBrief = () => {
    if (!brief.trim()) {
      setNotice('Describe the banner style before preparing your request.');
      return;
    }
    if (!nameList.length) {
      setNotice('Add at least one name, with each player on a separate line.');
      return;
    }
    setNotice('Brief prepared for ' + nameList.length + ' name slot' + (nameList.length === 1 ? '' : 's') + '. Select a source Pin when you are ready to continue.');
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
            <p className="mt-2 max-w-xl text-xs leading-6 text-white/50">Build a banner brief, browse your own Pinterest inspiration, choose a source design, and prepare your exact player-name lineup.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-amber-200/15 bg-amber-200/[.06] px-3 py-2 text-[9px] font-semibold uppercase tracking-[.14em] text-amber-100/75">
            <Sparkles size={13} /> Studio workspace
          </div>
        </div>
        <div className="relative mt-6 grid gap-2 sm:grid-cols-3">
          {[
            ['01', 'Describe', 'Set the look and format'],
            ['02', 'Choose', 'Pick from your saved Pins'],
            ['03', 'Personalize', 'Apply your exact lineup'],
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
          <textarea id="sdp-banner-brief" value={brief} onChange={event => { setBrief(event.target.value); setNotice(''); }} rows={4} maxLength={700} placeholder="Example: dark anime esports banner, red and black, five character spaces…" className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-xs leading-6 text-white/80 outline-none transition placeholder:text-white/20 focus:border-amber-200/30" />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[9px] text-white/30">Be specific about theme, colors, characters, and layout.</span>
            <span className="text-[9px] tabular-nums text-white/30">{brief.length}/700</span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[9px] font-semibold uppercase tracking-[.15em] text-white/45" htmlFor="sdp-style">Style matching</label>
              <select id="sdp-style" value={style} onChange={event => setStyle(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111015] px-3 py-3 text-xs text-white/75 outline-none focus:border-amber-200/30">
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
              <select id="sdp-aspect" value={aspect} onChange={event => setAspect(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111015] px-3 py-3 text-xs text-white/75 outline-none focus:border-amber-200/30">
                <option>Wide banner</option>
                <option>Landscape poster</option>
                <option>Square team card</option>
                <option>Use source dimensions</option>
              </select>
            </div>
          </div>

          <label className="mt-5 block text-[9px] font-semibold uppercase tracking-[.15em] text-white/45" htmlFor="sdp-player-names">Names to insert · one per line</label>
          <textarea id="sdp-player-names" value={names} onChange={event => { setNames(event.target.value); setNotice(''); }} rows={6} maxLength={1000} placeholder={'LUCIEN\nIYA\nRAI\nLUCKI\nJIRO'} className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-xs leading-6 text-white/80 outline-none transition placeholder:text-white/20 focus:border-amber-200/30" />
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
              <span className={'rounded-full border px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[.12em] ' + (status?.connected ? 'border-emerald-200/20 bg-emerald-200/[.06] text-emerald-100/75' : 'border-amber-200/15 bg-amber-200/[.05] text-amber-100/70')}>
                {loading ? 'Checking' : status?.connected ? 'Connected' : status?.configured ? 'Ready to connect' : 'Setup required'}
              </span>
            </div>
            <p className="mt-3 text-[10px] leading-5 text-white/45">Connect the Pinterest account you own. ECLIPSE reads your own boards and saved Pins for design references; it does not run a Pinterest-wide public search.</p>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[.07] bg-black/20 p-3">
              <LockKeyhole size={14} className="shrink-0 text-white/35" />
              <p className="text-[9px] leading-4 text-white/40">OAuth tokens are encrypted in Neon and stay on the server. Only read access to boards and Pins is requested.</p>
            </div>
            {status?.connected ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[9px] text-emerald-100/60">Scopes: {status.scopes.join(', ') || 'Pinterest read access'}</p>
                <button type="button" disabled={connecting} onClick={disconnectPinterest} className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/10 px-3 text-[9px] font-semibold uppercase tracking-[.1em] text-white/55 hover:bg-white/[.04] disabled:opacity-40">
                  <Unplug size={13} /> Disconnect
                </button>
              </div>
            ) : (
              <button type="button" disabled={loading || connecting || !status?.configured} onClick={connectPinterest} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-200/[.08] px-3 text-[9px] font-semibold uppercase tracking-[.12em] text-amber-100/80 transition hover:bg-amber-200/[.13] disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[.025] disabled:text-white/30">
                {connecting ? <Loader2 size={13} className="animate-spin" /> : <Pin size={13} />}
                {status?.configured ? 'Connect Pinterest' : 'Waiting for server configuration'}
              </button>
            )}
            {!status?.configured && !loading && <p className="mt-2 text-[9px] leading-4 text-white/30">The backend still needs your Pinterest app ID, secret, callback URL, and token-encryption key in Render.</p>}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers3 size={16} className="text-amber-100/70" />
                <h3 className="text-xs font-semibold text-white/85">Your Pinterest inspiration</h3>
              </div>
              {status?.connected && <span className="text-[8px] text-white/35">{pins.length} loaded</span>}
            </div>
            {!status?.connected ? (
              <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-black/20 p-4 text-center">
                <Search size={17} className="mx-auto text-white/20" />
                <p className="mt-2 text-[9px] leading-5 text-white/35">Connect Pinterest to browse your own saved Pins and boards here.</p>
              </div>
            ) : (
              <>
                <div className="mt-4 grid gap-2">
                  <select value={selectedBoard} onChange={event => void chooseBoard(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#111015] px-3 py-2.5 text-[10px] text-white/75 outline-none focus:border-amber-200/30">
                    <option value="">All my Pins</option>
                    {boards.map(board => <option key={board.id} value={board.id}>{board.name} · {board.pinCount}</option>)}
                  </select>
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                    <input value={pinSearch} onChange={event => { setPinSearch(event.target.value); setChoiceOffset(0); }} placeholder="Filter your loaded Pins…" className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-9 pr-3 text-[10px] text-white/75 outline-none placeholder:text-white/25 focus:border-amber-200/30" />
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {visiblePins.map((pin, index) => {
                    const image = getPinImage(pin);
                    const selected = selectedPin === pin.id;
                    return (
                      <button type="button" key={pin.id} onClick={() => setSelectedPin(pin.id)} aria-pressed={selected} className={'overflow-hidden rounded-xl border text-left transition ' + (selected ? 'border-amber-200/60 bg-amber-200/[.08]' : 'border-white/10 bg-black/20 hover:border-white/25')}>
                        <div className="aspect-[4/5] bg-black/30">
                          {image ? <img src={image} alt={pin.altText || pin.title || 'Pinterest Pin'} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ImageIcon size={18} className="text-white/20" /></div>}
                        </div>
                        <div className="p-2">
                          <span className="text-[8px] font-semibold uppercase tracking-[.1em] text-amber-100/50">Choice {index + 1}</span>
                          <p className="mt-1 line-clamp-2 text-[9px] leading-4 text-white/65">{pin.title || pin.description || 'Saved Pin'}</p>
                        </div>
                      </button>
                    );
                  })}
                  {!visiblePins.length && <div className="col-span-3 rounded-xl border border-dashed border-white/10 p-4 text-center text-[9px] text-white/35">No matching Pins found in the loaded results.</div>}
                </div>
                {selectedPinRecord && <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200/15 bg-amber-200/[.04] p-3">
                  <div className="min-w-0">
                    <p className="text-[8px] font-semibold uppercase tracking-[.12em] text-amber-100/55">Selected source</p>
                    <p className="mt-1 truncate text-[10px] text-white/75">{selectedPinRecord.title || 'Pinterest Pin selected'}</p>
                  </div>
                  {getSafePinLink(selectedPinRecord) && <a href={getSafePinLink(selectedPinRecord)} target="_blank" rel="noopener noreferrer" className="shrink-0 text-amber-100/65 hover:text-amber-100" aria-label="Open selected Pin"><ExternalLink size={14} /></a>}
                </div>}
                {(choiceOffset + 3 < matchingPins.length || bookmark) && <button type="button" disabled={loadingMore} onClick={() => {
                  if (choiceOffset + 3 < matchingPins.length) setChoiceOffset(current => current + 3);
                  else void loadMorePins().then(loaded => { if (loaded) setChoiceOffset(matchingPins.length); });
                }} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-xl border border-white/10 text-[9px] font-semibold uppercase tracking-[.1em] text-white/55 hover:bg-white/[.04] disabled:opacity-40">
                  {loadingMore && <Loader2 size={12} className="animate-spin" />}
                  {choiceOffset + 3 < matchingPins.length ? 'Next 3 choices' : 'Load more Pins'}
                </button>}
              </>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-200/65" />
              <p className="text-[10px] font-semibold text-white/75">Name replacement pipeline</p>
            </div>
            <p className="mt-2 text-[9px] leading-5 text-white/40">{selectedPinRecord ? 'A source Pin is selected. The image-editing and text-replacement stage is the next separate build step.' : 'Choose a source Pin to prepare the next stage. Image editing and exact name replacement are not enabled yet.'}</p>
          </div>
        </div>
      </div>

      <NameReplacementStudio names={nameList} />\n\n      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[.07] pt-4">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[.15em] text-white/35">SDP Generator</p>
          <p className="mt-1 text-[9px] text-white/30">Creative workspace · owner access only</p>
        </div>
        <span className="text-[9px] text-white/25">Brief settings: {style} · {aspect}</span>
      </div>
    </section>
  );
}
