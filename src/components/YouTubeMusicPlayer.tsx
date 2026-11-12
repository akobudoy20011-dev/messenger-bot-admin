import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Music2, Pause, Play, Search, Sparkles, Volume2 } from 'lucide-react';
import LyricsOnly from './LyricsOnly';

declare global {
  interface Window {
    YT?: {
      Player: new (element: HTMLElement, options: Record<string, unknown>) => any;
      PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

type YouTubeTrack = { id: string; name: string; artists: Array<{ name: string }>; duration_ms: number; thumbnail?: string };
type NowPlaying = { source: 'YouTube'; title: string; artist: string; playing: boolean; updatedAt: number };

let youtubeApiPromise: Promise<void> | null = null;
let sharedPlayer: any = null;
let sharedDock: HTMLDivElement | null = null;
let sharedTarget: HTMLDivElement | null = null;
let sharedTrack: YouTubeTrack | null = null;
let sharedIsPlaying = false;
let sharedReady = false;

function ensurePersistentYouTubeDock(track: YouTubeTrack) {
  if (!sharedDock) {
    sharedDock = document.createElement('div');
    sharedDock.id = 'eclipse-global-youtube-player';
    Object.assign(sharedDock.style, { position: 'fixed', zIndex: '10000', right: '12px', bottom: '12px', width: 'min(320px, calc(100vw - 24px))', padding: '6px', border: '1px solid rgba(255,255,255,.18)', borderRadius: '14px', background: 'rgba(5,5,8,.96)', boxShadow: '0 18px 55px rgba(0,0,0,.55)', overflow: 'hidden' });
    const label = document.createElement('div');
    label.id = 'eclipse-global-youtube-title';
    Object.assign(label.style, { height: '22px', padding: '0 6px 5px', color: 'rgba(255,255,255,.72)', font: '600 10px Inter, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
    sharedTarget = document.createElement('div');
    sharedTarget.id = 'eclipse-global-youtube-embed';
    sharedDock.append(label, sharedTarget);
    document.body.appendChild(sharedDock);
  }
  const label = sharedDock.querySelector('#eclipse-global-youtube-title');
  if (label) label.textContent = track.name + ' · ' + (track.artists[0]?.name || 'YouTube');
  sharedDock.style.display = 'block';
  return sharedTarget;
}
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve();
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); };
    const existing = document.querySelector('script[data-eclipse-youtube-api]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.eclipseYoutubeApi = 'true';
      script.onerror = () => { youtubeApiPromise = null; reject(new Error('Could not load the YouTube player API.')); };
      document.head.appendChild(script);
    }
    window.setTimeout(() => {
      if (!window.YT?.Player) { youtubeApiPromise = null; reject(new Error('YouTube player API timed out.')); }
    }, 15000);
  });
  return youtubeApiPromise;
}

function extractVideoId(input: string) {
  const value = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.hostname === 'youtu.be' || url.hostname.endsWith('.youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
    if (url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com')) {
      return url.searchParams.get('v') || url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] || '';
    }
  } catch {}
  return '';
}

function publishYouTubeStatus(track: YouTubeTrack | null, playing: boolean) {
  const detail: NowPlaying | null = track ? {
    source: 'YouTube',
    title: track.name,
    artist: track.artists.map(item => item.name).join(', '),
    playing,
    updatedAt: Date.now(),
  } : null;
  try {
    if (detail) localStorage.setItem('eclipse_now_playing_v1', JSON.stringify(detail));
    else {
      const current = JSON.parse(localStorage.getItem('eclipse_now_playing_v1') || 'null');
      if (current?.source === 'YouTube') localStorage.removeItem('eclipse_now_playing_v1');
    }
  } catch {}
  window.dispatchEvent(new CustomEvent('eclipse:now-playing', { detail }));
}

export default function YouTubeMusicPlayer() {
  const playerRef = useRef<any>(sharedPlayer);
  const timerRef = useRef<number | null>(null);
  const [url, setUrl] = useState('');
  const [track, setTrack] = useState<YouTubeTrack | null>(sharedTrack);
  const trackRef = useRef<YouTubeTrack | null>(null);
  const [progressMs, setProgressMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [playing, setPlaying] = useState(sharedIsPlaying);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lyricsOpen, setLyricsOpen] = useState(false);

  const stopProgress = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const startProgress = useCallback(() => {
    stopProgress();
    timerRef.current = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      try {
        setProgressMs(Math.max(0, Number(player.getCurrentTime?.() || 0) * 1000));
        setDurationMs(Math.max(0, Number(player.getDuration?.() || 0) * 1000));
      } catch {}
    }, 500);
  }, [stopProgress]);

  const playVideo = async () => {
    const videoId = extractVideoId(url);
    if (!videoId) { setError('Paste a valid YouTube video URL or 11-character video ID.'); return; }
    setBusy(true); setError(''); setReady(false); setPlaying(false); stopProgress();
    try {
      const videoUrl = 'https://www.youtube.com/watch?v=' + videoId;
      const response = await fetch('https://www.youtube.com/oembed?url=' + encodeURIComponent(videoUrl) + '&format=json');
      if (!response.ok) throw new Error('YouTube could not provide video details. Check that the video is public and embeddable.');
      const metadata = await response.json();
      const nextTrack: YouTubeTrack = {
        id: videoId,
        name: String(metadata.title || 'YouTube video'),
        artists: [{ name: String(metadata.author_name || 'YouTube') }],
        duration_ms: 0,
        thumbnail: String(metadata.thumbnail_url || ''),
      };
      await loadYouTubeApi();
      const YT = window.YT!;
      trackRef.current = nextTrack;
      sharedTrack = nextTrack;
      setTrack(nextTrack);
      const target = ensurePersistentYouTubeDock(nextTrack);
      if (!sharedPlayer) {
        if (!target) throw new Error('YouTube player mount is unavailable.');
        sharedPlayer = new YT.Player(target, {
          width: String(Math.max(200, (sharedDock?.clientWidth || 320) - 12)),
          height: '200',
          videoId,
          playerVars: { autoplay: 1, controls: 1, playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: (event: any) => {
              sharedReady = true;
              window.dispatchEvent(new CustomEvent('eclipse:youtube-ready'));
              event.target.playVideo();
            },
            onStateChange: (event: any) => {
              const state = event.data;
              const isPlaying = state === YT.PlayerState.PLAYING;
              sharedIsPlaying = isPlaying;
              if (state === YT.PlayerState.ENDED) { sharedTrack = null; publishYouTubeStatus(null, false); }
              else publishYouTubeStatus(sharedTrack, isPlaying);
              window.dispatchEvent(new CustomEvent('eclipse:youtube-state', { detail: { playing: isPlaying } }));
            },
            onError: (event: any) => window.dispatchEvent(new CustomEvent('eclipse:youtube-error', { detail: 'YouTube player error ' + event.data + '. This video may not allow embedding.' })),
          },
        });
        playerRef.current = sharedPlayer;
      } else {
        playerRef.current = sharedPlayer;
        sharedPlayer.loadVideoById(videoId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start YouTube playback.');
      trackRef.current = null;
      sharedTrack = null;
      setTrack(null);
    } finally { setBusy(false); }
  };

  useEffect(() => {
    const onState = (event: Event) => {
      const detail = (event as CustomEvent<{playing: boolean}>).detail;
      setPlaying(Boolean(detail?.playing));
      if (detail?.playing) startProgress(); else stopProgress();
    };
    const onReady = () => setReady(true);
    const onError = (event: Event) => setError(String((event as CustomEvent<string>).detail || 'YouTube player failed.'));
    window.addEventListener('eclipse:youtube-state', onState);
    window.addEventListener('eclipse:youtube-ready', onReady);
    window.addEventListener('eclipse:youtube-error', onError);
    if (sharedReady) setReady(true);
    if (sharedPlayer && sharedTrack) {
      playerRef.current = sharedPlayer;
      trackRef.current = sharedTrack;
      setTrack(sharedTrack);
      setPlaying(sharedIsPlaying);
      if (sharedIsPlaying) startProgress();
    }
    return () => {
      stopProgress();
      window.removeEventListener('eclipse:youtube-state', onState);
      window.removeEventListener('eclipse:youtube-ready', onReady);
      window.removeEventListener('eclipse:youtube-error', onError);
    };
  }, [startProgress, stopProgress]);

  const searchYouTube = () => {
    const query = url.trim();
    if (query) window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(query), '_blank', 'noopener,noreferrer');
  };

  return <section className="space-y-4">
    <div className="command-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl border border-red-300/20 bg-red-400/10 text-red-300"><Music2 size={22}/></div><div><p className="text-[9px] uppercase tracking-[.22em] text-white/40">PERSONAL AUDIO / YOUTUBE</p><h3 className="mt-1 text-base font-semibold text-white/90">YouTube music</h3></div></div>
        <span className={playing ? 'rounded-full border border-red-300/20 bg-red-300/10 px-3 py-1 text-[9px] tracking-widest text-red-200' : 'rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[9px] tracking-widest text-white/45'}>{playing ? 'PLAYING' : track ? 'PAUSED' : 'READY'}</span>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-white/45">Paste a YouTube video link or ID. Playback uses YouTube’s official embedded player; ECLIPSE does not download or re-host the audio.</p>
      <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={event => { event.preventDefault(); void playVideo(); }}>
        <input value={url} onChange={event => setUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="eclipse-input min-w-0 flex-1"/>
        <button type="submit" disabled={busy || !url.trim()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-300/20 bg-red-400/10 px-4 text-xs font-semibold text-red-100 disabled:opacity-40">{busy ? <Loader2 size={14} className="animate-spin"/> : <Play size={14}/>} Play video</button>
        <button type="button" onClick={searchYouTube} disabled={!url.trim()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.045] px-3 text-xs text-white/65 disabled:opacity-40"><Search size={14}/> Search</button>
      </form>
      {track && <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(230px,.8fr)]">
        <div className="rounded-2xl border border-white/10 bg-black/25 p-3">
          <div className="flex min-h-[42px] items-center justify-center rounded-xl border border-white/5 bg-black/40 px-3 text-center text-[10px] text-white/45">The YouTube player stays docked on screen while you browse other dashboard panels.</div>
          <div className="mt-3 flex items-center gap-3"><img src={track.thumbnail || ''} alt="" className="h-12 w-12 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-white/85">{track.name}</p><p className="truncate text-[10px] text-white/45">{track.artists[0]?.name}</p></div><Volume2 size={16} className="text-white/35"/></div>
          <div className="mt-3 flex items-center gap-2"><button type="button" disabled={!ready} onClick={() => sharedPlayer?.playVideo?.()} className="grid h-10 w-10 place-items-center rounded-full bg-red-400 text-black disabled:opacity-40"><Play size={16}/></button><button type="button" disabled={!ready} onClick={() => sharedPlayer?.pauseVideo?.()} className="grid h-10 w-10 place-items-center rounded-full border border-white/10 text-white/70 disabled:opacity-40"><Pause size={16}/></button><span className="ml-auto text-[10px] tabular-nums text-white/45">{Math.floor(progressMs/60000)}:{String(Math.floor(progressMs/1000)%60).padStart(2,'0')} / {Math.floor(durationMs/60000)}:{String(Math.floor(durationMs/1000)%60).padStart(2,'0')}</span></div>
          <button type="button" onClick={() => setLyricsOpen(true)} className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.045] text-[10px] font-semibold tracking-[.16em] text-white/65"><Sparkles size={14}/> LYRICS ONLY</button>
        </div>
        <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
          <p className="text-[9px] uppercase tracking-[.18em] text-white/35">Playback status</p><p className="mt-2 text-sm font-semibold text-white/80">{playing ? 'Playing on YouTube' : 'Playback paused'}</p><p className="mt-2 text-[10px] leading-relaxed text-white/40">Lyrics are matched using the video title and channel name. Availability and display rights depend on the lyrics provider.</p>
          <a href={'https://www.youtube.com/watch?v=' + track.id} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-[10px] text-red-200/75"><ExternalLink size={13}/> Open on YouTube</a>
        </div>
      </div>}
      {error && <p role="alert" className="mt-3 rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-[10px] text-rose-200">{error}</p>}
    </div>
    {lyricsOpen && track && <LyricsOnly track={track} progressMs={progressMs} isPlaying={playing} onClose={() => setLyricsOpen(false)}/>}
  </section>;
}
