import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Disc3, ExternalLink, ListMusic, Loader2, LogOut, Pause, Play, Search, SkipBack, SkipForward, Volume2, VolumeX, Sparkles } from 'lucide-react';
import LyricsOnly from './LyricsOnly';

type SpotifyToken = { access_token: string; refresh_token?: string; expires_at: number };
type SpotifyDevice = { id: string | null; name: string; type: string; is_active: boolean; is_restricted?: boolean; is_private_session?: boolean; supports_volume?: boolean; volume_percent: number | null };
type SpotifyTrack = { id: string; uri: string; name: string; artists: Array<{ name: string }>; album: { name: string; images?: Array<{ url: string }> }; duration_ms: number };
type SpotifyPlaylist = { id: string; uri: string; name: string; images?: Array<{ url: string }>; items?: { total: number }; tracks?: { total: number }; owner?: { display_name: string } };
type SpotifyPlaylistEntry = { item?: SpotifyTrack | null; track?: SpotifyTrack | null; is_local?: boolean };
type Playback = { is_playing: boolean; progress_ms: number; item?: SpotifyTrack | null; device?: SpotifyDevice | null; shuffle_state?: boolean; repeat_state?: string };

const CLIENT_KEY = 'eclipse_spotify_client_id';
const TOKEN_KEY = 'eclipse_spotify_token';
const SCOPES = ['user-read-private','user-read-email','user-read-playback-state','user-modify-playback-state','user-read-currently-playing','playlist-read-private','playlist-read-collaborative'];

function readToken(): SpotifyToken | null {
  try { const raw = sessionStorage.getItem(TOKEN_KEY); return raw ? JSON.parse(raw) as SpotifyToken : null; } catch { return null; }
}
function saveToken(token: SpotifyToken | null) {
  if (token) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  else sessionStorage.removeItem(TOKEN_KEY);
}
function randomString(length: number) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, byte => chars[byte % chars.length]).join('');
}
async function challengeFor(verifier: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function publishSpotifyStatus(playback: Playback | null) {
  const track = playback?.item;
  try {
    if (!track) {
      const current = JSON.parse(localStorage.getItem('eclipse_now_playing_v1') || 'null');
      if (current?.source === 'Spotify') localStorage.removeItem('eclipse_now_playing_v1');
      window.dispatchEvent(new CustomEvent('eclipse:now-playing', { detail: null }));
      return;
    }
    const detail = {
      source: 'Spotify',
      title: track.name,
      artist: track.artists?.map(item => item.name).join(', ') || '',
      playing: Boolean(playback?.is_playing),
      trackId: track.id,
      uri: track.uri,
      album: track.album?.name || '',
      image: track.album?.images?.[0]?.url || '',
      progressMs: playback?.progress_ms || 0,
      durationMs: track.duration_ms || 0,
      updatedAt: Date.now(),
    };
    localStorage.setItem('eclipse_now_playing_v1', JSON.stringify(detail));
    window.dispatchEvent(new CustomEvent('eclipse:now-playing', { detail }));
  } catch {}
}

function duration(ms = 0) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function SpotifyButton({ children, onClick, disabled = false, title }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; title?: string }) {
  return <button type="button" title={title} disabled={disabled} onClick={onClick} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.055] px-3 text-xs font-semibold text-white/75 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35">{children}</button>;
}

export default function SpotifyPlayer() {
  const [clientId, setClientId] = useState(() => localStorage.getItem(CLIENT_KEY) || '');
  const [token, setToken] = useState<SpotifyToken | null>(() => readToken());
  const [profile, setProfile] = useState<{ display_name?: string; images?: Array<{ url: string }> } | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<SpotifyPlaylist | null>(null);
  const [playlistItems, setPlaylistItems] = useState<SpotifyTrack[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SpotifyTrack[]>([]);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [searchOffset, setSearchOffset] = useState(0);
  const [searchTotal, setSearchTotal] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState(0);
  const [volume, setVolumeValue] = useState(50);
  const [lyricsOnlyOpen, setLyricsOnlyOpen] = useState(false);
  const [fallbackTrack, setFallbackTrack] = useState<SpotifyTrack | null>(null);

  const redirectUri = useMemo(() => window.location.origin + window.location.pathname, []);
  const authenticated = Boolean(token?.access_token);

  const api = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    if (!token?.access_token) throw new Error('Connect Spotify first.');
    const response = await fetch('https://api.spotify.com/v1' + path, {
      method,
      headers: { Authorization: 'Bearer ' + ((readToken() || token).access_token), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = payload.error?.message || payload.error?.reason || 'Unknown Spotify API error';
      throw new Error(`SPOTIFY_${response.status}: ${reason}`);
    }
    return payload;
  }, [token]);

  const refreshToken = useCallback(async () => {
    if (!token?.refresh_token) throw new Error('Spotify session expired. Reconnect your account.');
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token.refresh_token, client_id: clientId }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error_description || 'Could not refresh Spotify session.');
    const next = { access_token: payload.access_token, refresh_token: payload.refresh_token || token.refresh_token, expires_at: Date.now() + Number(payload.expires_in || 3600) * 1000 };
    saveToken(next); setToken(next); return next;
  }, [clientId, token]);

  const ensureFreshToken = useCallback(async () => {
    if (token && token.expires_at < Date.now() + 60000) await refreshToken();
  }, [token, refreshToken]);

  const connect = async () => {
    const id = clientId.trim();
    if (!id) { setError('Enter your Spotify Client ID first.'); return; }
    localStorage.setItem(CLIENT_KEY, id);
    const verifier = randomString(64);
    const state = randomString(24);
    sessionStorage.setItem('eclipse_spotify_verifier', verifier);
    sessionStorage.setItem('eclipse_spotify_state', state);
    const challenge = await challengeFor(verifier);
    const url = new URL('https://accounts.spotify.com/authorize');
    url.search = new URLSearchParams({ response_type: 'code', client_id: id, scope: SCOPES.join(' '), redirect_uri: redirectUri, state, code_challenge_method: 'S256', code_challenge: challenge }).toString();
    window.location.assign(url.toString());
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) {
      if (params.get('error')) setError('Spotify authorization was cancelled or denied.');
      return;
    }
    const state = params.get('state') || '';
    const expectedState = sessionStorage.getItem('eclipse_spotify_state') || '';
    const verifier = sessionStorage.getItem('eclipse_spotify_verifier') || '';
    const id = localStorage.getItem(CLIENT_KEY) || '';
    if (!state || state !== expectedState || !verifier || !id) { setError('Spotify sign-in could not be verified. Please connect again.'); return; }
    let cancelled = false;
    setBusy('connect');
    (async () => {
      const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: id, grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error_description || 'Spotify token exchange failed.');
      if (cancelled) return;
      const next = { access_token: payload.access_token, refresh_token: payload.refresh_token, expires_at: Date.now() + Number(payload.expires_in || 3600) * 1000 };
      saveToken(next); setToken(next); setClientId(id);
      sessionStorage.removeItem('eclipse_spotify_verifier'); sessionStorage.removeItem('eclipse_spotify_state');
      window.history.replaceState({}, document.title, window.location.pathname);
      setNotice('Spotify account connected.');
    })().catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Spotify connection failed.'); }).finally(() => { if (!cancelled) setBusy(''); });
    return () => { cancelled = true; };
  }, [redirectUri]);

  const loadPlayer = useCallback(async () => {
    if (!token) return;
    try {
      await ensureFreshToken();
      const [state, deviceData] = await Promise.all([
        api('/me/player').catch(() => null),
        api('/me/player/devices').catch(() => ({ devices: [] })),
      ]);
      setPlayback(state);
      publishSpotifyStatus(state);
      setProgress(state?.progress_ms || 0);
      setDevices(deviceData?.devices || []);
      const availableDevices = (deviceData?.devices || []) as SpotifyDevice[];
      const active = availableDevices.find((d: SpotifyDevice) => d.is_active && d.id && !d.is_restricted);
      const selected = availableDevices.find((d: SpotifyDevice) => d.id === selectedDevice && !d.is_restricted);
      const firstAvailable = availableDevices.find((d: SpotifyDevice) => d.id && !d.is_restricted);
      const preferred = active || selected || firstAvailable;
      if (preferred?.id) { setSelectedDevice(preferred.id); if (preferred.is_active) setVolumeValue(preferred.volume_percent ?? 50); }
      else if (availableDevices.length === 0) setSelectedDevice('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load Spotify.'); }
  }, [api, ensureFreshToken, selectedDevice, token]);

  const loadAccount = useCallback(async () => {
    if (!token) return;
    try {
      await ensureFreshToken();
      const [profileData, playlistData] = await Promise.all([
        api('/me').catch(() => null),
        api('/me/playlists?limit=20').catch(() => ({ items: [] })),
      ]);
      setProfile(profileData);
      setPlaylists(playlistData?.items || []);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load Spotify account.'); }
  }, [api, ensureFreshToken, token]);

  useEffect(() => { if (token) { void loadPlayer(); void loadAccount(); } }, [token, loadPlayer, loadAccount]);
  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadPlayer(); }, 4000);
    return () => window.clearInterval(timer);
  }, [token, loadPlayer]);

  // Keep the progress bar and lyric timeline moving smoothly between Spotify polls.
  useEffect(() => {
    if (!playback?.is_playing) return;
    const timer = window.setInterval(() => {
      setProgress(value => Math.min(value + 1000, playback.item?.duration_ms || value + 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playback?.is_playing, playback?.item?.id, playback?.item?.duration_ms]);

  const explainSpotifyError = (err: unknown) => {
    const message = err instanceof Error ? err.message : String(err || 'Spotify action failed.');
    if (/SPOTIFY_401|token expired|invalid token/i.test(message)) return 'Spotify authorization expired. Disconnect and reconnect Spotify.';
    if (/SPOTIFY_403|premium|PREMIUM_REQUIRED|not allowed/i.test(message)) return 'Spotify rejected playback control. Check that the connected Spotify account has Premium and that this app is authorized for playback control.';
    if (/NO_ACTIVE_DEVICE|No active device|SPOTIFY_404/i.test(message)) return 'Spotify has no active playback device. Open Spotify on your phone or computer, start playback once, then try again.';
    if (/restricted device|is_restricted/i.test(message)) return 'That Spotify device does not allow remote control. Choose another available device.';
    if (/SPOTIFY_429/i.test(message)) return 'Spotify is rate-limiting requests. Wait a moment and try again.';
    return message.replace(/^SPOTIFY_\d{3}:\s*/, 'Spotify: ');
  };

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label); setError(''); setNotice('');
    try { await ensureFreshToken(); await action(); setNotice('Spotify updated.'); await loadPlayer(); }
    catch (err) { setError(explainSpotifyError(err)); }
    finally { setBusy(''); }
  };

  const search = async (offset = 0) => {
    const term = query.trim();
    if (!term || busy) return;
    setBusy('search');
    setError('');
    setNotice('');
    setSearchedQuery(term);
    try {
      await ensureFreshToken();
      // Spotify Development Mode now caps Search at 10 results per page.
      // Supplying a market also avoids empty catalog responses when the
      // account market cannot be inferred from the access token.
      const params = new URLSearchParams({ q: term, type: 'track', limit: '10', offset: String(offset), market: 'PH' });
      const data = await api('/search?' + params.toString());
      const page = data?.tracks;
      const items = Array.isArray(page?.items) ? page.items.filter((track: SpotifyTrack | null) => Boolean(track?.id && track?.uri)) : [];
      setResults(items);
      setSearchOffset(Number.isFinite(Number(page?.offset)) ? Number(page.offset) : offset);
      setSearchTotal(Number.isFinite(Number(page?.total)) ? Number(page.total) : items.length);
      if (!items.length) setNotice('No tracks found for “' + term + '”. Try the song title or artist name.');
    } catch (err) {
      setResults([]);
      setSearchTotal(0);
      const message = err instanceof Error ? err.message : String(err || 'Spotify search failed.');
      if (/SPOTIFY_403/.test(message)) {
        setError('Spotify denied catalog search access. Check that your Spotify app is active, your account meets Spotify Development Mode requirements, and your account is allowed to use the app.');
      } else {
        setError(explainSpotifyError(err));
      }
    } finally {
      setBusy('');
    }
  };

  const openPlaylist = (playlist: SpotifyPlaylist) => run('playlist', async () => {
    const data = await api('/playlists/' + encodeURIComponent(playlist.id) + '/items?limit=50');
    const entries = (data.items || []) as SpotifyPlaylistEntry[];
    setSelectedPlaylist(playlist);
    setPlaylistItems(entries.map(entry => entry.item || entry.track).filter((item): item is SpotifyTrack => Boolean(item && item.uri)));
  });
  const playTrack = (track: SpotifyTrack) => run('play', async () => {
    setFallbackTrack(null);
    const data = await api('/me/player/devices');
    const available = ((data?.devices || []) as SpotifyDevice[]).filter(device => device.id && !device.is_restricted);
    setDevices(data?.devices || []);
    const target = available.find(device => device.id === selectedDevice)
      || available.find(device => device.is_active)
      || available[0];
    if (!target?.id) {
      setFallbackTrack(track);
      throw new Error('NO_ACTIVE_DEVICE: No Spotify Connect device is available.');
    }
    setSelectedDevice(target.id);
    await api('/me/player/play?device_id=' + encodeURIComponent(target.id), 'PUT', { uris: [track.uri] });
    setFallbackTrack(null);
  });
  const playPlaylist = (playlist: SpotifyPlaylist) => run('play', async () => {
    const data = await api('/me/player/devices');
    const available = ((data?.devices || []) as SpotifyDevice[]).filter(device => device.id && !device.is_restricted);
    setDevices(data?.devices || []);
    const target = available.find(device => device.id === selectedDevice) || available.find(device => device.is_active) || available[0];
    if (!target?.id) throw new Error('NO_ACTIVE_DEVICE: No Spotify Connect device is available.');
    setSelectedDevice(target.id);
    await api('/me/player/play?device_id=' + encodeURIComponent(target.id), 'PUT', { context_uri: playlist.uri });
  });
  const disconnect = () => { publishSpotifyStatus(null); saveToken(null); setToken(null); setProfile(null); setPlayback(null); setDevices([]); setPlaylists([]); setSelectedPlaylist(null); setPlaylistItems([]); setResults([]); setNotice('Spotify disconnected from this browser session.'); };

  const current = playback?.item;
  const total = current?.duration_ms || 0;
  const image = current?.album?.images?.[0]?.url;
  const seek = (value: number) => run('seek', () => api('/me/player/seek?position_ms=' + Math.round(value) + (selectedDevice ? '&device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT'));
  const chooseDevice = (id: string) => {
    setSelectedDevice(id);
    if (id) void run('device', () => api('/me/player', 'PUT', { device_ids: [id], play: false }));
  };
  const changeVolume = (value: number) => { setVolumeValue(value); void run('volume', () => api('/me/player/volume?volume_percent=' + value + (selectedDevice ? '&device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT')); };

  return <section className="spotify-player space-y-4">
    <div className="command-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-400/10 text-emerald-300"><Disc3 size={22}/></div><div><p className="text-[9px] uppercase tracking-[.22em] text-white/40">PERSONAL AUDIO / SPOTIFY CONNECT</p><h3 className="mt-1 text-base font-semibold text-white/90">Spotify player</h3></div></div>
        <span className={authenticated ? 'rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[9px] tracking-widest text-emerald-200' : 'rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[9px] tracking-widest text-white/45'}>{authenticated ? 'ACCOUNT CONNECTED' : 'NOT CONNECTED'}</span>
      </div>
      {!authenticated ? <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4">
        <p className="text-xs leading-relaxed text-white/55">Connect your Spotify account securely with Spotify OAuth. Your client ID is saved in this browser; access and refresh tokens stay in this browser session and are not sent to the ECLIPSE bot.</p>
        <label className="mt-4 block text-[9px] uppercase tracking-[.16em] text-white/45">Spotify Client ID</label>
        <input value={clientId} onChange={e => setClientId(e.target.value)} placeholder="Paste your Spotify app Client ID" className="eclipse-input mt-2 w-full"/>
        <p className="mt-2 break-all text-[10px] text-white/35">Redirect URI to add in Spotify Developer Dashboard: {redirectUri}</p>
        <button type="button" disabled={busy === 'connect'} onClick={() => void connect()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1ed760] px-4 text-xs font-bold text-black disabled:opacity-50">{busy === 'connect' ? <Loader2 size={15} className="animate-spin"/> : <ExternalLink size={15}/>} Connect Spotify</button>
      </div> : <>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-white/60">Connected as <b className="text-white/85">{profile?.display_name || 'Spotify user'}</b></p><div className="flex flex-wrap gap-2"><SpotifyButton onClick={() => void loadPlayer()}><Activity size={13}/> Refresh devices</SpotifyButton><SpotifyButton onClick={disconnect}><LogOut size={14}/> Disconnect</SpotifyButton></div></div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(230px,.85fr)]">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="flex gap-3">
              {image ? <img src={image} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover sm:h-20 sm:w-20"/> : <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-white/5 text-white/30 sm:h-20 sm:w-20"><Disc3 size={28}/></div>}
              <div className="min-w-0 flex-1 self-center"><p className="text-[9px] uppercase tracking-[.18em] text-white/35">NOW PLAYING</p><p className="mt-1 truncate text-sm font-semibold text-white/90">{current?.name || 'Nothing playing'}</p><p className="mt-1 truncate text-xs text-white/50">{current?.artists?.map(a => a.name).join(', ') || 'Start playback from search or a playlist'}</p><p className="mt-1 truncate text-[10px] text-white/35">{current?.album?.name || 'Spotify Connect'}</p></div>
            </div>
            <div className="mt-4"><input aria-label="Playback position" type="range" min={0} max={Math.max(total,1)} value={Math.min(progress,total || 0)} onChange={e => setProgress(Number(e.target.value))} onMouseUp={e => void seek(Number((e.target as HTMLInputElement).value))} onTouchEnd={e => void seek(Number((e.target as HTMLInputElement).value))} className="w-full accent-emerald-400"/><div className="flex justify-between text-[9px] tabular-nums text-white/35"><span>{duration(progress)}</span><span>{duration(total)}</span></div></div>
            <div className="mt-3 flex items-center justify-center gap-3"><SpotifyButton onClick={() => void run('previous', () => api('/me/player/previous','POST'))} title="Previous"><SkipBack size={16}/></SpotifyButton><button type="button" disabled={Boolean(busy)} onClick={() => void run('toggle', () => api(playback?.is_playing ? '/me/player/pause' : '/me/player/play','PUT'))} className="grid h-12 w-12 place-items-center rounded-full bg-[#1ed760] text-black disabled:opacity-40">{busy ? <Loader2 size={18} className="animate-spin"/> : playback?.is_playing ? <Pause size={19}/> : <Play size={19} className="ml-0.5"/>}</button><SpotifyButton onClick={() => void run('next', () => api('/me/player/next','POST'))} title="Next"><SkipForward size={16}/></SpotifyButton></div>
            <button type="button" onClick={() => setLyricsOnlyOpen(true)} disabled={!current} className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.045] text-[10px] font-semibold tracking-[.16em] text-white/65 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"><Sparkles size={14}/> LYRICS ONLY</button>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-white/75"><Activity size={14}/> Playback device</div>
            <select value={selectedDevice} onChange={e => chooseDevice(e.target.value)} className="eclipse-input mt-3 w-full"><option value="">Choose a Spotify device</option>{devices.map(d => <option key={d.id || d.name} value={d.id || ''} disabled={!d.id || Boolean(d.is_restricted)}>{d.name} · {d.type}{d.is_active ? ' · ACTIVE' : ''}{d.is_restricted ? ' · RESTRICTED' : ''}</option>)}</select>
            {devices.filter(d => d.id && !d.is_restricted).length === 0 && <p className="mt-3 rounded-xl border border-amber-300/15 bg-amber-300/5 p-3 text-[10px] leading-relaxed text-amber-100/75">No Spotify device is currently available. Open the Spotify app on this phone or another device, then tap Refresh devices.</p>}
            <div className="mt-4 flex items-center justify-between text-[10px] text-white/45"><span className="flex items-center gap-2">{volume === 0 ? <VolumeX size={14}/> : <Volume2 size={14}/>} Volume</span><b className="text-white/70">{volume}%</b></div>
            <input aria-label="Volume" type="range" min={0} max={100} value={volume} onChange={e => changeVolume(Number(e.target.value))} className="mt-2 w-full accent-emerald-400"/>
            <p className="mt-4 text-[10px] leading-relaxed text-white/35">Playback commands use your Spotify Connect devices. Spotify Premium is required for Web API playback control.</p>
          </div>
        </div>
      </>}
    </div>
    {authenticated && <div className="grid gap-4 lg:grid-cols-2">
      <div className="command-surface">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/80"><Search size={15}/> Search Spotify</div>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); void search(); }}><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search tracks or artists…" className="eclipse-input min-w-0 w-full flex-1 sm:w-auto"/><SpotifyButton onClick={() => void search()} disabled={!query.trim() || Boolean(busy)}><Search size={14}/> Search</SpotifyButton></form>
        <div className="mt-3 space-y-2">{results.map(track => <div key={track.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2 sm:flex-nowrap"><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-10 w-10 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[10px] text-white/40">{track.artists?.map(a => a.name).join(', ') || 'Unknown artist'} · {duration(track.duration_ms)}</p></div><div className="flex shrink-0 gap-1"><SpotifyButton onClick={() => void playTrack(track)} disabled={Boolean(busy)} title="Play track"><Play size={13}/></SpotifyButton><a href={`https://open.spotify.com/track/${encodeURIComponent(track.id)}`} target="_blank" rel="noreferrer" aria-label={`Open ${track.name} in Spotify`} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.055] px-3 text-xs font-semibold text-white/75 transition hover:bg-white/10"><ExternalLink size={13}/></a></div></div>)}
          {searchedQuery && results.length === 0 && !busy && <p className="rounded-xl border border-white/5 bg-white/[.025] p-4 text-center text-[10px] text-white/45">No tracks found for “{searchedQuery}”. Try another title or artist.</p>}
          {results.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3"><p className="text-[10px] text-white/40">Showing {searchOffset + 1}–{Math.min(searchOffset + results.length, searchTotal)} of {searchTotal}</p><div className="flex gap-2"><SpotifyButton onClick={() => void search(Math.max(0, searchOffset - 10))} disabled={Boolean(busy) || searchOffset <= 0}>Previous</SpotifyButton><SpotifyButton onClick={() => void search(searchOffset + 10)} disabled={Boolean(busy) || searchOffset + 10 >= searchTotal}>Next</SpotifyButton></div></div>}
        </div>
      </div>
      <div className="command-surface">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/80"><ListMusic size={15}/> Your playlists</div>
        <div className="mt-3 space-y-2">{playlists.map(playlist => <div key={playlist.id} className={selectedPlaylist?.id === playlist.id ? 'flex items-center gap-2 rounded-xl border border-emerald-300/20 bg-emerald-300/[.06] p-2' : 'flex items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2'}><img src={playlist.images?.[0]?.url || ''} alt="" className="h-10 w-10 rounded-lg object-cover"/><button type="button" onClick={() => void openPlaylist(playlist)} disabled={Boolean(busy)} className="min-w-0 flex-1 text-left"><p className="truncate text-[11px] font-semibold text-white/80">{playlist.name}</p><p className="text-[10px] text-white/40">{playlist.items?.total ?? playlist.tracks?.total ?? 0} tracks · Open playlist</p></button><SpotifyButton onClick={() => void playPlaylist(playlist)} disabled={Boolean(busy)} title="Play playlist"><Play size={13}/></SpotifyButton></div>)}{playlists.length === 0 && <p className="py-5 text-center text-[10px] text-white/35">No playlists found.</p>}</div>
        {selectedPlaylist && <div className="mt-4 border-t border-white/10 pt-3"><div className="mb-3 flex items-center justify-between gap-2"><p className="truncate text-xs font-semibold text-white/80">{selectedPlaylist.name}</p><span className="text-[9px] text-white/35">{playlistItems.length} loaded</span></div><div className="max-h-72 space-y-2 overflow-y-auto">{playlistItems.map((track, index) => <div key={track.id || track.uri || index} className="flex items-center gap-2 rounded-lg bg-white/[.025] p-2"><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-9 w-9 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[9px] text-white/40">{track.artists?.map(a => a.name).join(', ')}</p></div><SpotifyButton onClick={() => void playTrack(track)} disabled={Boolean(busy)} title="Play track"><Play size={12}/></SpotifyButton></div>)}{playlistItems.length === 0 && <p className="py-4 text-center text-[10px] text-white/35">No playable items were returned. Spotify may only expose full item lists for playlists you own or collaborate on.</p>}</div></div>}
      </div>
    </div>}
    {fallbackTrack && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3"><div className="min-w-0"><p className="text-[10px] font-semibold text-amber-100">Open Spotify to activate a playback device</p><p className="mt-1 truncate text-[10px] text-white/50">{fallbackTrack.name} · {fallbackTrack.artists.map(a => a.name).join(', ')}</p></div><a href={`https://open.spotify.com/track/${encodeURIComponent(fallbackTrack.id)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-[#1ed760] px-3 text-[10px] font-bold text-black"><ExternalLink size={13}/> Open in Spotify</a></div>}
    {(error || notice) && <p role={error ? 'alert' : 'status'} className={error ? 'rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-[10px] text-rose-200' : 'rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-3 text-[10px] text-emerald-200'}>{error || notice}</p>}
    {lyricsOnlyOpen && <LyricsOnly track={current || null} progressMs={progress} isPlaying={Boolean(playback?.is_playing)} onClose={() => setLyricsOnlyOpen(false)}/>}
  </section>;
}
