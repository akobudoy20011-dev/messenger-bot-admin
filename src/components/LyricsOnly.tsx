import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Moon, Sun, WandSparkles, X } from 'lucide-react';

type TrackInfo = { id: string; name: string; artists: Array<{ name: string }>; duration_ms: number };
type LyricLine = { time: number | null; text: string };
type Mood = 'white' | 'dark';
type ThemeChoice = 'auto' | Mood;

const DEMO_LYRICS = `I keep the quiet close
Let the little moments fall
Somewhere in the afterglow
I can still remember it all
And when the night is over
We will find another way
Every word becomes a light
Drifting slowly into day`;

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

function detectMood(track: TrackInfo): Mood {
  const words = normalize(track.name + ' ' + track.artists.map(a => a.name).join(' '));
  return /sad|alone|heart|cry|dark|night|goodbye|broken|slow|blue|rain|miss/.test(words) ? 'dark' : 'white';
}

export default function LyricsOnly({ track, progressMs, isPlaying, onClose }: {
  track: TrackInfo | null;
  progressMs: number;
  isPlaying: boolean;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<ThemeChoice>('auto');
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('Waiting for a track…');
  const [usingDemo, setUsingDemo] = useState(false);
  const mood = useMemo(() => choice === 'auto' ? (track ? detectMood(track) : 'white') : choice, [choice, track]);
  const artist = track?.artists.map(a => a.name).join(', ') || '';
  const seconds = progressMs / 1000;

  useEffect(() => {
    if (!track) {
      setLines([]);
      setStatus('Start a track in Spotify to find its lyrics.');
      setSource('');
      return;
    }
    let cancelled = false;
    setStatus('Finding lyrics…');
    setSource('');
    setUsingDemo(false);
    setLines([]);
    const params = new URLSearchParams({ track_name: track.name, artist_name: artist });
    fetch('https://lrclib.net/api/search?' + params.toString(), { headers: { Accept: 'application/json' } })
      .then(response => {
        if (!response.ok) throw new Error('Lyrics provider returned ' + response.status);
        return response.json();
      })
      .then((items: Array<{ trackName?: string; artistName?: string; duration?: number; syncedLyrics?: string | null; plainLyrics?: string | null }>) => {
        if (cancelled) return;
        const title = normalize(track.name);
        const artists = normalize(artist);
        const matches = (items || []).filter(item =>
          normalize(item.trackName || '') === title &&
          (normalize(item.artistName || '').includes(artists) || artists.includes(normalize(item.artistName || '')))
        );
        const candidate = matches.sort((a, b) =>
          Math.abs((a.duration || 0) * 1000 - track.duration_ms) - Math.abs((b.duration || 0) * 1000 - track.duration_ms)
        )[0];
        const raw = candidate?.syncedLyrics || candidate?.plainLyrics || '';
        if (!raw) {
          setStatus('No matching lyrics found. You can preview the effect with demo text.');
          return;
        }
        const parsed = parseLyrics(raw, Boolean(candidate?.syncedLyrics));
        setLines(parsed);
        setSource(candidate?.syncedLyrics ? 'LRCLIB · synced lines' : 'LRCLIB · plain lyrics');
        setStatus(parsed.length ? 'Lyrics loaded' : 'Lyrics were found but contained no readable lines.');
      })
      .catch(() => {
        if (!cancelled) setStatus('Could not reach the lyrics provider. Try the demo preview.');
      });
    return () => { cancelled = true; };
  }, [track?.id, track?.name, artist, track?.duration_ms]);

  const activeLines = useMemo(() => {
    if (!lines.length) return [];
    const timed = lines.some(line => line.time !== null);
    if (!timed) return lines.slice(0, 12);
    let index = lines.findIndex((line, i) => line.time !== null && line.time! > seconds && i > 0);
    if (index < 0) index = lines.length;
    const current = Math.max(0, index - 1);
    return lines.slice(Math.max(0, current - 1), Math.min(lines.length, current + 4));
  }, [lines, seconds]);

  const displayLines = usingDemo ? parseLyrics(DEMO_LYRICS, false) : activeLines;
  const words = useMemo(() => displayLines.flatMap((line, lineIndex) =>
    line.text.split(/\s+/).filter(Boolean).map((word, wordIndex) => {
      const seed = hash(word + ':' + lineIndex + ':' + wordIndex);
      return {
        id: lineIndex + '-' + wordIndex + '-' + word,
        word: word.replace(/[.,!?;:]+$/, ''),
        left: 5 + (seed % 900) / 10,
        top: 8 + ((seed >>> 8) % 760) / 10,
        delay: -((seed >>> 5) % 90) / 10,
        duration: 11 + ((seed >>> 13) % 100) / 10,
        size: 13 + ((seed >>> 17) % 23),
        opacity: .28 + ((seed >>> 21) % 55) / 100,
        rotate: ((seed >>> 24) % 17) - 8,
        blur: (seed >>> 27) % 3,
      };
    })
  ), [displayLines]);

  return <div className={`lyrics-only ${mood === 'dark' ? 'lyrics-only-dark' : 'lyrics-only-white'}`}>
    <div className="lyrics-only-rain" aria-label="Scattered falling lyrics">
      {words.map(word => <span key={word.id} className="lyrics-only-word" style={{
        left: word.left + '%', top: word.top + '%', animationDelay: word.delay + 's',
        animationDuration: word.duration + 's', fontSize: word.size + 'px',
        opacity: word.opacity, transform: 'rotate(' + word.rotate + 'deg)',
        filter: word.blur ? 'blur(' + word.blur + 'px)' : undefined,
      }}>{word.word}</span>)}
      {!words.length && <div className="lyrics-only-empty"><span>LYRICS ONLY</span><p>{status}</p></div>}
    </div>
    <header className="lyrics-only-top">
      <button type="button" onClick={onClose} className="lyrics-only-icon" aria-label="Close Lyrics Only"><ArrowLeft size={18}/></button>
      <div className="lyrics-only-track"><span>NOW PLAYING</span><strong>{track?.name || 'No track selected'}</strong><small>{artist || 'Connect Spotify and start playback'}</small></div>
      <button type="button" onClick={() => setChoice(value => value === 'auto' ? 'white' : value === 'white' ? 'dark' : 'auto')} className="lyrics-only-theme" title="Change mood theme">
        {choice === 'auto' ? <WandSparkles size={15}/> : mood === 'dark' ? <Moon size={15}/> : <Sun size={15}/>}
        <span>{choice === 'auto' ? 'AUTO' : choice === 'white' ? 'WHITE' : 'AFTER DARK'}</span>
      </button>
      <button type="button" onClick={onClose} className="lyrics-only-icon lyrics-only-close" aria-label="Exit fullscreen"><X size={18}/></button>
    </header>
    <footer className="lyrics-only-bottom">
      <span className={isPlaying ? 'lyrics-only-live is-playing' : 'lyrics-only-live'}>{isPlaying ? 'PLAYING' : 'PAUSED'}</span>
      <span>{source || (usingDemo ? 'Original demo text' : 'Independent word drift')}</span>
      <button type="button" onClick={() => { setUsingDemo(true); setStatus('Previewing original demo text.'); }} className="lyrics-only-demo">Preview animation</button>
      <small>Lyrics provider terms apply</small>
    </footer>
  </div>;
}
