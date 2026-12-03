import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, Search, X } from 'lucide-react';

type TrackInfo = { id: string; name: string; artists: Array<{ name: string }>; album?: { images?: Array<{ url: string }> }; duration_ms: number };
type LyricLine = { time: number | null; text: string };
type LayoutKind = 'hero' | 'split' | 'editorial' | 'minimal' | 'impact' | 'buildup';

type LyricMood = 'midnight' | 'ember' | 'ocean' | 'rose' | 'dream' | 'neon' | 'golden' | 'forest' | 'violet' | 'mono';
const MOOD_PALETTES: Record<LyricMood, { label: string; bg: string; glow: string; edge: string; accent: string }> = {
  midnight: { label: 'MIDNIGHT', bg: 'linear-gradient(145deg,#050812 0%,#10182b 52%,#080711 100%)', glow: '#4269ad', edge: '#5b8cff', accent: '#b9d4ff' },
  ember: { label: 'EMBER', bg: 'linear-gradient(145deg,#160806 0%,#35140f 52%,#090707 100%)', glow: '#c44b2d', edge: '#ff7048', accent: '#ffd0a8' },
  ocean: { label: 'OCEAN', bg: 'linear-gradient(145deg,#03131b 0%,#073444 52%,#050b16 100%)', glow: '#168eaa', edge: '#42d9ee', accent: '#b6f5ff' },
  rose: { label: 'ROSE', bg: 'linear-gradient(145deg,#170914 0%,#3b1830 52%,#0d0812 100%)', glow: '#b84f83', edge: '#ff75b6', accent: '#ffd0e7' },
  dream: { label: 'DREAM', bg: 'linear-gradient(145deg,#100b20 0%,#29204a 52%,#090816 100%)', glow: '#8370d8', edge: '#b7a5ff', accent: '#e5dcff' },
  neon: { label: 'NEON', bg: 'linear-gradient(145deg,#070d13 0%,#102329 52%,#100719 100%)', glow: '#18bca7', edge: '#43ffd4', accent: '#b7fff0' },
  golden: { label: 'GOLDEN HOUR', bg: 'linear-gradient(145deg,#171006 0%,#392711 52%,#0b0907 100%)', glow: '#bb8530', edge: '#ffd16a', accent: '#ffedbd' },
  forest: { label: 'AFTER THE RAIN', bg: 'linear-gradient(145deg,#06130e 0%,#163326 52%,#080d0b 100%)', glow: '#438e68', edge: '#7be0a5', accent: '#d0ffe0' },
  violet: { label: 'ELECTRIC VIOLET', bg: 'linear-gradient(145deg,#10051b 0%,#30104b 52%,#090711 100%)', glow: '#9848d0', edge: '#d18aff', accent: '#f0d0ff' },
  mono: { label: 'MONOCHROME', bg: 'linear-gradient(145deg,#080808 0%,#242424 52%,#050505 100%)', glow: '#888888', edge: '#eeeeee', accent: '#ffffff' }
};
function chooseLyricMood(track: TrackInfo | null, lyrics: LyricLine[]): LyricMood {
  const text = normalize([track?.name || '', track?.artists.map(a => a.name).join(' ') || '', ...lyrics.slice(0, 24).map(line => line.text)].join(' '));
  const rules: Array<[RegExp, LyricMood]> = [
    [/fire|burn|flame|rage|fight|wild|blood|crash|pain|hell/, 'ember'],
    [/ocean|sea|wave|water|rain|river|blue|tide|drown/, 'ocean'],
    [/love|heart|kiss|baby|darling|miss you|romance|forever/, 'rose'],
    [/dream|sleep|angel|heaven|cloud|star|moon|wish|wonder/, 'dream'],
    [/neon|electric|dance|party|tonight|club|beat|city|laser/, 'neon'],
    [/sun|gold|summer|light|shine|golden|daylight|warm/, 'golden'],
    [/tree|forest|green|earth|flower|garden|wildwood|spring/, 'forest'],
    [/violet|purple|magic|spell|ghost|shadow|spellbound|mystic/, 'violet'],
    [/alone|lonely|midnight|night|dark|goodbye|empty|lost/, 'midnight']
  ];
  for (const [pattern, mood] of rules) if (pattern.test(text)) return mood;
  let hash = 0;
  for (const char of (track?.id || track?.name || 'eclipse')) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const choices: LyricMood[] = ['midnight','ember','ocean','rose','dream','neon','golden','forest','violet','mono'];
  return choices[Math.abs(hash) % choices.length];
}

type LyricFragment = { text: string; key: string; lineIndexes: number[]; words: Array<{ text: string; startMs: number | null }>; x: number; y: number; width: number; size: number; weight: number; align: 'left' | 'center' | 'right'; opacity: number };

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

function splitIntoFragments(lines: LyricLine[], startIndex: number, layout: LayoutKind, allLines: LyricLine[], trackDurationMs?: number): LyricFragment[] {
  const presets: Record<LayoutKind, Array<{x:number;y:number;width:number;size:number;weight:number;align:'left'|'center'|'right';opacity:number}>> = {
    hero: [
      {x:3,y:8,width:38,size:4.1,weight:850,align:'left',opacity:1},
      {x:49,y:7,width:17,size:2.6,weight:650,align:'center',opacity:.9},
      {x:75,y:10,width:22,size:3.4,weight:800,align:'right',opacity:1},
      {x:16,y:31,width:26,size:3.2,weight:750,align:'left',opacity:.95},
      {x:43,y:45,width:48,size:5.5,weight:900,align:'center',opacity:1},
      {x:4,y:72,width:27,size:2.7,weight:500,align:'left',opacity:.82},
      {x:61,y:77,width:34,size:3.8,weight:800,align:'right',opacity:1},
      {x:36,y:88,width:28,size:2.4,weight:550,align:'center',opacity:.8}
    ],
    split: [
      {x:4,y:12,width:42,size:4.4,weight:850,align:'left',opacity:1},
      {x:66,y:9,width:29,size:3.1,weight:650,align:'right',opacity:.9},
      {x:28,y:35,width:30,size:2.8,weight:550,align:'center',opacity:.82},
      {x:4,y:61,width:31,size:3.8,weight:800,align:'left',opacity:1},
      {x:58,y:55,width:38,size:4.8,weight:900,align:'right',opacity:1},
      {x:34,y:84,width:33,size:2.5,weight:500,align:'center',opacity:.75}
    ],
    editorial: [
      {x:4,y:8,width:45,size:3.8,weight:850,align:'left',opacity:1},
      {x:57,y:13,width:37,size:2.6,weight:500,align:'right',opacity:.84},
      {x:21,y:33,width:34,size:4.7,weight:800,align:'left',opacity:1},
      {x:60,y:43,width:34,size:3.1,weight:650,align:'right',opacity:.92},
      {x:5,y:68,width:38,size:2.7,weight:500,align:'left',opacity:.8},
      {x:49,y:80,width:44,size:4.1,weight:850,align:'right',opacity:1}
    ],
    minimal: [
      {x:8,y:18,width:42,size:3.3,weight:550,align:'left',opacity:.82},
      {x:58,y:36,width:34,size:2.4,weight:450,align:'right',opacity:.7},
      {x:17,y:67,width:64,size:5.2,weight:850,align:'center',opacity:1},
      {x:68,y:85,width:24,size:2.2,weight:500,align:'right',opacity:.72}
    ],
    impact: [
      {x:5,y:10,width:32,size:2.4,weight:650,align:'left',opacity:.8},
      {x:35,y:27,width:62,size:7.2,weight:950,align:'right',opacity:1},
      {x:4,y:58,width:43,size:4.2,weight:850,align:'left',opacity:1},
      {x:58,y:72,width:38,size:3.4,weight:600,align:'right',opacity:.88},
      {x:23,y:87,width:30,size:2.2,weight:500,align:'center',opacity:.72}
    ],
    buildup: [
      {x:5,y:12,width:35,size:2.5,weight:550,align:'left',opacity:.72},
      {x:25,y:31,width:48,size:3.7,weight:750,align:'left',opacity:.9},
      {x:47,y:51,width:48,size:5.2,weight:900,align:'right',opacity:1},
      {x:8,y:77,width:38,size:3.1,weight:650,align:'left',opacity:.86},
      {x:62,y:85,width:31,size:2.4,weight:500,align:'right',opacity:.76}
    ]
  };
  const pattern = presets[layout];
  // One independently tracked visual fragment per lyric line. This is essential:
  // combining several timed lines into one fragment causes the wrong line to glow.
  return lines.map((line, lineIndex) => {
    const p = pattern[lineIndex % pattern.length];
    const emphasis = /[!?]|love|heart|never|always|you|me|gone|stay|feel|know/i.test(line.text);
    return {
      text: line.text,
      key: String(startIndex + lineIndex),
      lineIndexes: [startIndex + lineIndex],
      words: (() => {
        const words = line.text.trim().split(/\s+/).filter(Boolean);
        if (line.time === null) return words.map(text => ({ text, startMs: null }));
        const lineStartMs = line.time * 1000;
        // LRCLIB supplies line timestamps, not word timestamps. Word starts are
        // estimates weighted by each word's character count across this line.
        const nextTimedLine = allLines.slice(startIndex + lineIndex + 1).find(candidate => candidate.time !== null && candidate.time * 1000 > lineStartMs);
        const lineEndMs = nextTimedLine?.time !== null && nextTimedLine?.time !== undefined
          ? nextTimedLine.time * 1000
          : trackDurationMs;
        if (lineEndMs === undefined || lineEndMs === null || lineEndMs <= lineStartMs) {
          return words.map(text => ({ text, startMs: null }));
        }
        const totalLength = words.reduce((sum, word) => sum + word.length, 0) || 1;
        const durationMs = lineEndMs - lineStartMs;
        let elapsedLength = 0;
        return words.map(text => {
          const startMs = lineStartMs + (elapsedLength / totalLength) * durationMs;
          elapsedLength += text.length;
          return { text, startMs };
        });
      })(),
      ...p,
      size: p.size * (emphasis ? 1.08 : 1),
      weight: emphasis ? Math.min(950, p.weight + 100) : p.weight
    };
  });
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

export default function LyricsOnly({ track, progressMs, isPlaying, artworkColor = '116, 94, 126', onClose, compact = false }: {
  track: TrackInfo | null;
  progressMs: number;
  isPlaying: boolean;
  artworkColor?: string;
  onClose: () => void;
  compact?: boolean;
}) {
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('Waiting for a track…');
  const [usingDemo, setUsingDemo] = useState(false);
  const [fallbackReady, setFallbackReady] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [youtubeVideoId, setYoutubeVideoId] = useState('');
  const [autoFollow, setAutoFollow] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const compactStageRef = useRef<HTMLDivElement>(null);
  const artist = track?.artists.map(a => a.name).join(', ') || '';
  const mood = useMemo(() => chooseLyricMood(track, lines), [track?.id, track?.name, artist, lines]);
  const palette = MOOD_PALETTES[mood];
  const seconds = progressMs / 1000;

  useEffect(() => {
    if (!track) {
      setLines([]); setFallbackReady(false); setYoutubeInput(''); setYoutubeVideoId('');
      setStatus('Start a track in Spotify to find its lyrics.'); setSource('');
      return;
    }
    let cancelled = false;
    setStatus('Finding lyrics…'); setSource(''); setUsingDemo(false); setFallbackReady(false); setAutoFollow(true);
    setYoutubeInput(''); setYoutubeVideoId(''); setLines([]);
    const params = new URLSearchParams({ track_name: track.name, artist_name: artist });
    fetch('https://lrclib.net/api/search?' + params.toString(), { headers: { Accept: 'application/json' } })
      .then(response => { if (!response.ok) throw new Error('Lyrics provider returned ' + response.status); return response.json(); })
      .then((items: Array<{ trackName?: string; artistName?: string; duration?: number; syncedLyrics?: string | null; plainLyrics?: string | null }>) => {
        if (cancelled) return;
        const title = normalize(track.name); const artists = normalize(artist);
        const matches = (items || []).filter(item => normalize(item.trackName || '') === title &&
          (normalize(item.artistName || '').includes(artists) || artists.includes(normalize(item.artistName || ''))));
        // Prefer genuinely timestamped lyrics first; only use plain text if no synced match exists.
        const candidate = matches.sort((a, b) => {
          const syncedDifference = Number(Boolean(b.syncedLyrics)) - Number(Boolean(a.syncedLyrics));
          return syncedDifference || Math.abs((a.duration || 0) * 1000 - track.duration_ms) - Math.abs((b.duration || 0) * 1000 - track.duration_ms);
        })[0];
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
    if (!timed || !allLines.length) return -1;
    const nextIndex = allLines.findIndex(line => line.time !== null && line.time! > seconds);
    // Do not light the first line before its actual timestamp.
    if (nextIndex === 0) return -1;
    return nextIndex < 0 ? allLines.length - 1 : nextIndex - 1;
  }, [allLines, seconds, timed]);
  const sectionName = useMemo(() => {
    if (!timed || !allLines.length) return allLines.length ? 'UNSYNCED LYRICS' : 'LYRIC COMPOSITION';
    const progress = seconds / Math.max(1, track?.duration_ms ? track.duration_ms / 1000 : 180);
    if (progress < .22) return 'VERSE';
    if (progress < .34) return 'PRE-CHORUS';
    if (progress < .68) return 'CHORUS';
    if (progress < .84) return 'BRIDGE';
    return 'OUTRO';
  }, [allLines.length, seconds, timed, track?.duration_ms]);
  const youtubeSearchUrl = track ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(track.name + ' ' + artist + ' official audio') : 'https://www.youtube.com/results?search_query=music';
  const chooseYouTubeVideo = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const id = extractYouTubeId(youtubeInput); if (id) setYoutubeVideoId(id);
  };

  const pages = useMemo(() => {
    const pageSize = 4;
    const count = Math.ceil(allLines.length / pageSize);
    return Array.from({ length: count }, (_, pageIndex) => {
      const start = pageIndex * pageSize;
      const pageLines = allLines.slice(start, start + pageSize);
      const ratio = allLines.length > 1 ? start / (allLines.length - 1) : 0;
      const pageSection = ratio < .22 ? 'VERSE' : ratio < .34 ? 'PRE-CHORUS' : ratio < .68 ? 'CHORUS' : ratio < .84 ? 'BRIDGE' : 'OUTRO';
      const pageLayout = getLayout(pageSection, pageIndex, count);
      return { pageIndex, pageSection, pageLayout, fragments: splitIntoFragments(pageLines, start, pageLayout, allLines, track?.duration_ms) };
    });
  }, [allLines, track?.duration_ms]);

  const activeLineRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const stage = stageRef.current || compactStageRef.current;
    if (!stage || !timed) return;
    if (activeIndex < 0) {
      activeLineRef.current?.querySelectorAll<HTMLElement>('.w').forEach(word => {
        word.classList.remove('sung', 'active');
      });
      activeLineRef.current = null;
      return;
    }
    const line = stage.querySelector<HTMLElement>(`[data-lyric-line="${activeIndex}"]`);
    if (!line) return;
    const previousLine = activeLineRef.current;
    if (previousLine && previousLine !== line) {
      previousLine.querySelectorAll<HTMLElement>('.w').forEach(word => {
        word.classList.remove('active');
        word.classList.add('sung');
      });
    }
    activeLineRef.current = line;
    const words = Array.from(line.querySelectorAll<HTMLElement>('.w'));
    const statefulLine = line as HTMLElement & { _activeWordIndex?: number };
    const currentWordIndex = words.reduce((lastIndex, word, index) => {
      const startMs = Number(word.dataset.startMs);
      return Number.isFinite(startMs) && progressMs >= startMs ? index : lastIndex;
    }, -1);
    if (currentWordIndex === statefulLine._activeWordIndex) return;
    statefulLine._activeWordIndex = currentWordIndex;
    words.forEach((word, index) => {
      word.classList.toggle('sung', index < currentWordIndex);
      word.classList.toggle('active', index === currentWordIndex);
    });
  }, [activeIndex, progressMs, timed, pages]);

  useEffect(() => {
    const stage = stageRef.current || compactStageRef.current;
    if (!stage || !pages.length || activeIndex < 0 || !timed || !autoFollow) return;
    const line = stage.querySelector<HTMLElement>(`[data-lyric-line="${activeIndex}"]`);
    if (!line) return;
    const stageRect = stage.getBoundingClientRect();
    const lineRect = line.getBoundingClientRect();
    const desiredTop = stage.scrollTop + lineRect.top - stageRect.top - (stage.clientHeight - lineRect.height) * 0.46;
    const maxScrollTop = Math.max(0, stage.scrollHeight - stage.clientHeight);
    const target = Math.min(maxScrollTop, Math.max(0, desiredTop));
    const from = stage.scrollTop;
    const distance = target - from;
    if (Math.abs(distance) < 2) return;

    // Respect accessibility settings: reduced-motion users get an immediate,
    // deterministic position instead of the animated lyric-follow effect.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      stage.scrollTop = target;
      return;
    }

    const currentLineTime = allLines[activeIndex]?.time;
    const nextLineTime = allLines[activeIndex + 1]?.time;
    const lineIntervalMs = currentLineTime !== null && currentLineTime !== undefined && nextLineTime !== null && nextLineTime !== undefined
      ? Math.max(250, (nextLineTime - currentLineTime) * 1000)
      : 1200;
    // Ease toward the current lyric, but finish before the next line is due.
    const duration = Math.min(1000, Math.max(260, lineIntervalMs * 0.58));
    let frame = 0;
    let startTime = 0;
    const animate = (time: number) => {
      if (!startTime) startTime = time;
      const progress = Math.min(1, (time - startTime) / duration);
      const eased = progress < .5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      stage.scrollTop = from + distance * eased;
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [activeIndex, allLines, pages.length, timed, autoFollow]);

  if (compact) {
    // Keep the compact panel focused on the live line and what is coming next.
    // Completed lines are removed from the window instead of accumulating above it.
    const visibleStart = timed && activeIndex >= 0 ? activeIndex : 0;
    const visibleLines = allLines.slice(visibleStart, visibleStart + 5);
    return <div className="nocturne-live-lyrics" data-lyric-mood={mood}>
      <div className="nocturne-lyrics-heading"><span>LYRICS</span><small>{timed ? "SYNCED TO SPOTIFY" : allLines.length ? "UNSYNCED LYRICS" : "WAITING FOR LYRICS"}</small></div>
      <div ref={compactStageRef} className="nocturne-lyrics-list" aria-live="off">
        {!allLines.length && <p className="nocturne-lyrics-status">{status}</p>}
        {visibleLines.map((line, offset) => {
          const index = visibleStart + offset;
          const isCurrent = timed && index === activeIndex;
          return <p key={index} data-lyric-line={index} aria-current={isCurrent ? 'true' : undefined} className={"nocturne-lyric-line" + (isCurrent ? " is-current" : "")} style={{'--lyric-step': offset} as React.CSSProperties}>{line.text}</p>;
        })}
      </div>
      <div className="nocturne-lyrics-foot"><span>{source || "LYRIC DISPLAY"}</span><span>{timed && activeIndex >= 0 ? (activeIndex + 1) + " / " + allLines.length : allLines.length ? "UNSYNCED" : "—"}</span></div>
    </div>;
  }
  return <div className="lyrics-only lyrics-only-dark" data-lyric-mood={mood} style={{ '--lyric-bg': palette.bg, '--lyric-glow': palette.glow, '--lyric-edge': palette.edge, '--lyric-accent': palette.accent, '--lyric-art-color': artworkColor } as React.CSSProperties}>
    <div className="lyrics-only-ambient" aria-hidden="true"><span/><span/><span/></div><div className="lyrics-edge-lights" aria-hidden="true"><i/><i/><i/><i/></div>
    <div ref={stageRef} className="lyrics-only-stage lyrics-scroll-stage" aria-live="off">
      {!pages.length && <div className="lyrics-only-empty"><span>LYRICS ONLY</span><p>{status}</p></div>}
      {pages.map(page => <section key={page.pageIndex} data-lyric-page={page.pageIndex} className="lyrics-scroll-page">
        <div className={'lyrics-composition layout-' + page.pageLayout + ' lyrics-distributed'}>
          {page.fragments.map(fragment => {
            const lineIndex = fragment.lineIndexes[0];
            const isCurrent = lineIndex === activeIndex;
            const isPast = activeIndex >= 0 && lineIndex < activeIndex;
            return <span key={fragment.key} data-lyric-line={lineIndex} className={'lyric-fragment' + (isCurrent ? ' is-current-lyric' : '') + (isPast ? ' is-past-lyric' : '')} role="text" aria-label={fragment.text} aria-current={isCurrent ? 'true' : undefined} style={{
              left: fragment.x + '%', top: fragment.y + '%', width: fragment.width + '%',
              fontSize: 'clamp(13px, ' + fragment.size + 'vw, ' + Math.round(fragment.size * 16) + 'px)',
              fontWeight: fragment.weight, textAlign: fragment.align, opacity: fragment.opacity * (activeIndex < 0 ? 0.7 : Math.max(0.22, 1 - Math.abs(lineIndex - activeIndex) * 0.16))
            }}>{fragment.words.map((word, wordIndex) => <Fragment key={wordIndex}><span className="w" data-start-ms={word.startMs ?? undefined} aria-hidden="true">{word.text}</span>{wordIndex < fragment.words.length - 1 ? ' ' : ''}</Fragment>)}</span>;
          })}
        </div>
      </section>)}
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
      <div className="lyrics-only-now-playing"><div className={isPlaying ? 'lyrics-only-vinyl is-spinning' : 'lyrics-only-vinyl'} aria-hidden="true">{track?.album?.images?.[0]?.url && <img src={track.album.images[0].url} alt=""/>}<span/></div>
        <div className="lyrics-only-track"><span>PLAYING</span><strong>{track?.name || 'No track selected'}</strong><small>{artist || 'Connect Spotify and start playback'}</small></div>
        <div className={isPlaying ? 'lyrics-only-beat is-active' : 'lyrics-only-beat'} aria-label={isPlaying ? 'Playing' : 'Paused'}>{[0,1,2,3,4].map(i => <i key={i}/>)}</div>
      </div>
      <button type="button" onClick={onClose} className="lyrics-only-icon lyrics-only-close" aria-label="Exit fullscreen"><X size={18}/></button>
    </header>
    <footer className="lyrics-only-bottom">
      <div className="lyrics-only-footer-meta">
        <span className="lyrics-only-source-pill">{sectionName} · {palette.label} · {source || 'LIVE TYPOGRAPHY'}</span>
        <span className="lyrics-only-line-count">{timed && activeIndex >= 0 ? `${activeIndex + 1} / ${allLines.length}` : timed ? `0 / ${allLines.length}` : 'UNSYNCED'}</span>
        <button type="button" onClick={() => setAutoFollow(value => !value)} className={autoFollow ? 'lyrics-only-follow is-on' : 'lyrics-only-follow'} aria-pressed={autoFollow}>{autoFollow ? 'AUTO FOLLOW' : 'MANUAL'}</button>
      </div>
      <span className={isPlaying ? 'lyrics-only-live is-playing' : 'lyrics-only-live'}>{isPlaying ? 'PLAYING' : 'PAUSED'}</span>
      <button type="button" onClick={() => { setUsingDemo(true); setStatus('Previewing original demo text.'); }} className="lyrics-only-demo">Preview animation</button>
      <small>Lyrics provider terms apply</small>
    </footer>
  </div>;
}
