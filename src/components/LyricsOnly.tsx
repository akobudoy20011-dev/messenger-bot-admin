import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Search, X } from 'lucide-react';

type TrackInfo = { id: string; name: string; artists: Array<{ name: string }>; duration_ms: number };
type LyricLine = { time: number | null; text: string };
type LayoutKind = 'hero' | 'split' | 'editorial' | 'minimal' | 'impact' | 'buildup';
type LyricWord = { text: string; emphasis: boolean; key: string };

const DEMO_LYRICS = `I keep the quiet close
Let the little moments fall
Somewhere in the afterglow
I can still remember it all
And when the night is over
We will find another way
Every word becomes a light
Drifting slowly into day`;

function extractYouTubeId(value: string) {
  const input = value.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.hostname === 'youtu.be' || url.hostname.endsWith('.youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
    if (url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com')) return url.searchParams.get('v') || url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] || '';
  } catch {}
  return '';
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseLyrics(raw: string, synced: boolean): LyricLine[] {
  if (!synced) return raw.split(/\r?\n/).map(text => ({ time: null, text: text.trim() })).filter(line => line.text);
  const lines: LyricLine[] = [];
  for (const row of raw.split(/\r?\n/)) {
    const matches = [...row.matchAll(/\[(\d{2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    const text = row.replace(/\[[^\]]+\]/g, '').trim();
    if (!text) continue;
    for (const match of matches) {
      const fraction = Number('0.' + (match[3] || '0'));
      lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + fraction, text });
    }
  }
  return lines.sort((a, b) => (a.time || 0) - (b.time || 0));
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return result >>> 0;
}

function wordsFor(line: string, lineIndex: number): LyricWord[] {
  const tokens = line.split(/\s+/).filter(Boolean);
  const ranked = tokens.map((text, index) => ({ text, index, score: hash(text.toLowerCase() + ':' + lineIndex + ':' + index) }));
  const emphasized = ranked.slice().sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.ceil(tokens.length / 4)));
  const chosen = new Set(emphasized.map(item => item.index));
  return ranked.map(item => ({ text: item.text, emphasis: chosen.has(item.index), key: lineIndex + '-' + item.index + '-' + item.text }));
}

function getLayout(section: string, phraseIndex: number, phraseCount: number): LayoutKind {
  const normalized = section.toLowerCase();
  if (/chorus|hook|refrain/.test(normalized)) return phraseIndex % 3 === 1 ? 'impact' : 'hero';
  if (/pre.?chorus|build/.test(normalized)) return phraseIndex >= phraseCount - 2 ? 'buildup' : 'split';
  if (/bridge|breakdown/.test(normalized)) return phraseIndex % 2 ? 'minimal' : 'editorial';
  if (/outro|ending/.test(normalized)) return 'minimal';
  if (/verse/.test(normalized)) return ['editorial', 'split', 'minimal', 'hero'][phraseIndex % 4] as LayoutKind;
  return ['hero', 'editorial', 'split', 'minimal', 'impact'][phraseIndex % 5] as LayoutKind;
}

export default function LyricsOnly({ track, progressMs, isPlaying, onClose }: {
  track: TrackInfo | null;
  progressMs: number;
  isPlaying: boolean;
  onClose: () => void;
}) {
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('Waiting for a track…');
  const [usingDemo, setUsingDemo] = useState(false);
  const [fallbackReady, setFallbackReady] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [youtubeVideoId, setYoutubeVideoId] = useState('');
  const artist = track?.artists.map(a => a.name).join(', ') || '';
  const seconds = progressMs / 1000;

  useEffect(() => {
    if (!track) {
      setLines([]); setFallbackReady(false); setYoutubeInput(''); setYoutubeVideoId('');
      setStatus('Start a track in Spotify to find its lyrics.'); setSource('');
      return;
    }
    let cancelled = false;
    setStatus('Finding lyrics…'); setSource(''); setUsingDemo(false); setFallbackReady(false);
    setYoutubeInput(''); setYoutubeVideoId(''); setLines([]);
    const params = new URLSearchParams({ track_name: track.name, artist_name: artist });
    fetch('https://lrclib.net/api/search?' + params.toString(), { headers: { Accept: 'application/json' } })
      .then(response => { if (!response.ok) throw new Error('Lyrics provider returned ' + response.status); return response.json(); })
      .then((items: Array<{ trackName?: string; artistName?: string; duration?: number; syncedLyrics?: string | null; plainLyrics?: string | null }>) => {
        if (cancelled) return;
        const title = normalize(track.name); const artists = normalize(artist);
        const matches = (items || []).filter(item => normalize(item.trackName || '') === title &&
          (normalize(item.artistName || '').includes(artists) || artists.includes(normalize(item.artistName || ''))));
        const candidate = matches.sort((a, b) => Math.abs((a.duration || 0) * 1000 - track.duration_ms) - Math.abs((b.duration || 0) * 1000 - track.duration_ms))[0];
        const raw = candidate?.syncedLyrics || candidate?.plainLyrics || '';
        if (!raw) { setStatus('LRCLIB has no matching lyrics. YouTube captions can be used as a fallback when available.'); setFallbackReady(true); return; }
        const parsed = parseLyrics(raw, Boolean(candidate?.syncedLyrics));
        setLines(parsed); setSource(candidate?.syncedLyrics ? 'LRCLIB · synced lines' : 'LRCLIB · plain lyrics');
        setStatus(parsed.length ? 'Lyrics loaded' : 'Lyrics were found but contained no readable lines.');
        if (!parsed.length) setFallbackReady(true);
      })
      .catch(() => { if (!cancelled) { setStatus('Could not reach LRCLIB. You can try YouTube captions instead.'); setFallbackReady(true); } });
    return () => { cancelled = true; };
  }, [track?.id, track?.name, artist, track?.duration_ms]);

  const allLines = useMemo(() => usingDemo ? parseLyrics(DEMO_LYRICS, false) : lines, [usingDemo, lines]);
  const timed = allLines.some(line => line.time !== null);
  const activeIndex = useMemo(() => {
    if (!timed) return allLines.length ? Math.min(allLines.length - 1, Math.floor(seconds / 4) % allLines.length) : 0;
    let index = allLines.findIndex(line => line.time !== null && line.time! > seconds);
    return index < 0 ? Math.max(0, allLines.length - 1) : Math.max(0, index - 1);
  }, [allLines, seconds, timed]);
  const phraseStart = Math.max(0, activeIndex - 1);
  const phraseLines = allLines.slice(phraseStart, Math.min(allLines.length, activeIndex + 3));
  const sectionName = useMemo(() => {
    if (!timed || !allLines.length) return 'LYRIC COMPOSITION';
    const progress = seconds / Math.max(1, track?.duration_ms ? track.duration_ms / 1000 : 180);
    if (progress < .22) return 'VERSE';
    if (progress < .34) return 'PRE-CHORUS';
    if (progress < .68) return 'CHORUS';
    if (progress < .84) return 'BRIDGE';
    return 'OUTRO';
  }, [allLines.length, seconds, timed, track?.duration_ms]);
  const layout = getLayout(sectionName, activeIndex, allLines.length);
  const compositionKey = sectionName + '-' + activeIndex + '-' + layout;
  const youtubeSearchUrl = track ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(track.name + ' ' + artist + ' official audio') : 'https://www.youtube.com/results?search_query=music';
  const chooseYouTubeVideo = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const id = extractYouTubeId(youtubeInput); if (id) setYoutubeVideoId(id);
  };

  const composition = phraseLines.map((line, index) => ({ line, words: wordsFor(line.text, phraseStart + index) }));
  const focal = composition[composition.length - 1] || composition[0];

  return <div className="lyrics-only lyrics-only-dark">
    <div className="lyrics-only-ambient" aria-hidden="true"><span/><span/><span/></div>
    <div className="lyrics-only-stage" key={compositionKey} aria-live="off">
      <div className="lyrics-only-section-label">{sectionName} <span>·</span> {source || 'LIVE TYPOGRAPHY'}</div>
      {!composition.length && <div className="lyrics-only-empty"><span>LYRICS ONLY</span><p>{status}</p></div>}
      {composition.length > 0 && <div className={'lyrics-composition layout-' + layout}>
        {layout === 'hero' && <>
          {composition.slice(0, -1).map((item, i) => <p className={'lyric-support support-' + i} key={item.line.text + i}>{item.line.text}</p>)}
          <div className="lyric-hero">{focal?.words.map(word => <span key={word.key} className={word.emphasis ? 'lyric-word is-emphasis' : 'lyric-word'}>{word.text}</span>)}</div>
        </>}
        {layout === 'split' && <>
          <div className="lyric-split-primary">{composition[0]?.words.map(word => <span key={word.key} className={word.emphasis ? 'lyric-word is-emphasis' : 'lyric-word'}>{word.text}</span>)}</div>
          {composition.slice(1, 3).map((item, i) => <p className={'lyric-split-secondary split-' + i} key={item.line.text + i}>{item.line.text}</p>)}
        </>}
        {layout === 'editorial' && <>
          <span className="lyric-index">/{String(activeIndex + 1).padStart(2, '0')}</span>
          {composition.slice(0, 3).map((item, i) => <p className={'lyric-editorial-line editorial-' + i} key={item.line.text + i}>{item.words.map(word => <span key={word.key} className={word.emphasis ? 'lyric-word is-emphasis' : 'lyric-word'}>{word.text} </span>)}</p>)}
        </>}
        {layout === 'minimal' && <>
          <span className="lyric-minimal-mark">—</span>
          <p className="lyric-minimal-line">{focal?.line.text}</p>
          {composition.slice(0, -1).slice(-1).map(item => <p className="lyric-minimal-echo" key={item.line.text}>{item.line.text}</p>)}
        </>}
        {layout === 'impact' && <>
          <p className="lyric-impact-kicker">{composition[0]?.line.text}</p>
          <div className="lyric-impact-word">{(focal?.words || []).map(word => <span key={word.key} className={word.emphasis ? 'lyric-word is-emphasis' : 'lyric-word'}>{word.text}</span>)}</div>
          <span className="lyric-impact-rule"/>
        </>}
        {layout === 'buildup' && <>
          {composition.slice(0, 3).map((item, i) => <p className={'lyric-build-line build-' + i} key={item.line.text + i}>{item.line.text}</p>)}
          <span className="lyric-build-rule"/>
        </>}
      </div>}
    </div>
    {fallbackReady && track && !usingDemo && !lines.length && <section className="lyrics-fallback">
      <div className="lyrics-fallback-head"><div><p>LYRICS FALLBACK</p><h2>Try YouTube captions</h2></div><a href={youtubeSearchUrl} target="_blank" rel="noreferrer"><Search size={13}/> Search track <ExternalLink size={12}/></a></div>
      <p className="lyrics-fallback-copy">{status} Choose a matching video with captions or CC enabled. Captions stay inside the YouTube player and are not extracted into ECLIPSE.</p>
      <form onSubmit={chooseYouTubeVideo}><input value={youtubeInput} onChange={event => setYoutubeInput(event.target.value)} placeholder="Paste YouTube video link or ID" aria-label="YouTube video link or ID"/><button type="submit">Load</button></form>
      {youtubeVideoId && <div className="lyrics-fallback-video"><iframe title="YouTube captions fallback" src={'https://www.youtube-nocookie.com/embed/' + youtubeVideoId + '?cc_load_policy=1&cc_lang_pref=en&hl=en&controls=1&playsinline=1&rel=0'} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/></div>}
      <p className="lyrics-fallback-note">If captions are missing, open the video on YouTube and check whether CC is available. Some videos have no captions or block embedding.</p>
    </section>}
    <header className="lyrics-only-top">
      <button type="button" onClick={onClose} className="lyrics-only-icon" aria-label="Close Lyrics Only"><ArrowLeft size={18}/></button>
      <div className="lyrics-only-now-playing"><div className={isPlaying ? 'lyrics-only-vinyl is-spinning' : 'lyrics-only-vinyl'} aria-hidden="true"><span/></div>
        <div className="lyrics-only-track"><span>NOW PLAYING ON SPOTIFY</span><strong>{track?.name || 'No track selected'}</strong><small>{artist || 'Connect Spotify and start playback'}</small></div>
        <div className={isPlaying ? 'lyrics-only-beat is-active' : 'lyrics-only-beat'} aria-label={isPlaying ? 'Playing' : 'Paused'}>{[0,1,2,3,4].map(i => <i key={i}/>)}</div>
      </div>
      <button type="button" onClick={onClose} className="lyrics-only-icon lyrics-only-close" aria-label="Exit fullscreen"><X size={18}/></button>
    </header>
    <footer className="lyrics-only-bottom"><span className={isPlaying ? 'lyrics-only-live is-playing' : 'lyrics-only-live'}>{isPlaying ? 'PLAYING' : 'PAUSED'}</span>
      <span>{source || (usingDemo ? 'Original demo text' : 'Editorial kinetic typography')}</span>
      <button type="button" onClick={() => { setUsingDemo(true); setStatus('Previewing original demo text.'); }} className="lyrics-only-demo">Preview animation</button>
      <small>Lyrics provider terms apply</small>
    </footer>
  </div>;
}
