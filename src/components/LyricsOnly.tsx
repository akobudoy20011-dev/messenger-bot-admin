import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Moon, Search, Sun, WandSparkles, X } from 'lucide-react';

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

function extractYouTubeId(value: string) {
  const input = value.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.hostname === 'youtu.be' || url.hostname.endsWith('.youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
    if (url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com')) return url.searchParams.get('v') || url.pathname.match(/\\/(?:embed|shorts|live)\\/([\\w-]{11})/)?.[1] || '';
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
  const [fallbackReady, setFallbackReady] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [youtubeVideoId, setYoutubeVideoId] = useState('');
  const mood = useMemo(() => choice === 'auto' ? (track ? detectMood(track) : 'white') : choice, [choice, track]);
  const artist = track?.artists.map(a => a.name).join(', ') || '';
  const seconds = progressMs / 1000;

  useEffect(() => {
    if (!track) {
      setLines([]);
      setFallbackReady(false);
      setYoutubeInput('');
      setYoutubeVideoId('');
      setStatus('Start a track in Spotify to find its lyrics.');
      setSource('');
      return;
    }
    let cancelled = false;
    setStatus('Finding lyrics…');
    setSource('');
    setUsingDemo(false);
    setFallbackReady(false);
    setYoutubeInput('');
    setYoutubeVideoId('');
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
          setStatus('LRCLIB has no matching lyrics. YouTube captions can be used as a fallback when the selected video provides them.');
          setFallbackReady(true);
          return;
        }
        const parsed = parseLyrics(raw, Boolean(candidate?.syncedLyrics));
        setLines(parsed);
        setSource(candidate?.syncedLyrics ? 'LRCLIB · synced lines' : 'LRCLIB · plain lyrics');
        setStatus(parsed.length ? 'Lyrics loaded' : 'Lyrics were found but contained no readable lines.');
        if (!parsed.length) setFallbackReady(true);
      })
      .catch(() => {
        if (!cancelled) { setStatus('Could not reach LRCLIB. You can try YouTube captions instead.'); setFallbackReady(true); }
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
  const youtubeSearchUrl = track ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(track.name + ' ' + artist + ' official audio') : 'https://www.youtube.com/results?search_query=music';
  const chooseYouTubeVideo = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = extractYouTubeId(youtubeInput);
    if (id) setYoutubeVideoId(id);
  };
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
        opacity: word.opacity, rotate: word.rotate + 'deg',
        filter: word.blur ? 'blur(' + word.blur + 'px)' : undefined,
      }}>{word.word}</span>)}
      {!words.length && !fallbackReady && <div className="lyrics-only-empty"><span>LYRICS ONLY</span><p>{status}</p></div>}
    </div>
    {fallbackReady && track && !usingDemo && !lines.length && <section style={{position:"absolute",zIndex:1,top:"18%",left:"50%",transform:"translateX(-50%)",width:"min(680px, calc(100% - 28px))",maxHeight:"68%",overflowY:"auto",border:"1px solid currentColor",borderColor:mood === "dark" ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.12)",borderRadius:18,background:mood === "dark" ? "rgba(10,8,12,.88)" : "rgba(255,255,255,.88)",backdropFilter:"blur(18px)",padding:16,boxShadow:"0 20px 70px rgba(0,0,0,.18)"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:8}}>
        <div><p style={{fontSize:9,letterSpacing:".2em",opacity:.55}}>LYRICS FALLBACK</p><h2 style={{fontSize:15,fontWeight:700}}>Try YouTube captions</h2></div>
        <a href={youtubeSearchUrl} target="_blank" rel="noreferrer" style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:10,textDecoration:"underline"}}><Search size={13}/> Search track <ExternalLink size={12}/></a>
      </div>
      <p style={{fontSize:11,lineHeight:1.5,opacity:.68,marginBottom:12}}>{status} Choose a matching video with captions or CC enabled. Captions stay inside the YouTube player and are not extracted into ECLIPSE.</p>
      <form onSubmit={chooseYouTubeVideo} style={{display:"flex",gap:8,marginBottom:youtubeVideoId ? 12 : 0}}>
        <input value={youtubeInput} onChange={event => setYoutubeInput(event.target.value)} placeholder="Paste YouTube video link or ID" aria-label="YouTube video link or ID" style={{minWidth:0,flex:1,border:"1px solid currentColor",borderColor:mood === "dark" ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.15)",borderRadius:10,padding:"10px 12px",background:"transparent",color:"inherit",fontSize:11}}/>
        <button type="submit" style={{borderRadius:10,padding:"0 14px",background:mood === "dark" ? "#f5e9ec" : "#171717",color:mood === "dark" ? "#171717" : "#fff",fontSize:10,fontWeight:700}}>Load</button>
      </form>
      {youtubeVideoId && <div style={{position:"relative",width:"100%",aspectRatio:"16 / 9",overflow:"hidden",borderRadius:12,background:"#000"}}>
        <iframe title="YouTube captions fallback" src={"https://www.youtube-nocookie.com/embed/" + youtubeVideoId + "?cc_load_policy=1&cc_lang_pref=en&hl=en&controls=1&playsinline=1&rel=0"} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen style={{position:"absolute",inset:0,width:"100%",height:"100%",border:0}}/>
      </div>}
      <p style={{fontSize:9,opacity:.5,marginTop:10}}>If captions are missing, open the video on YouTube and check whether CC is available. Some videos have no captions or block embedding.</p>
    </section>}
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
