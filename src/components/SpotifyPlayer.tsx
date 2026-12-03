import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Copy, Disc3, ExternalLink, Heart, ListMusic, ListPlus, Loader2, LogOut, Pause, Play, Search, SkipBack, SkipForward, Repeat, Shuffle, Volume2, VolumeX, Sparkles, ArrowUp, ArrowDown, X, Maximize2, Minimize2, RotateCcw, RotateCw } from 'lucide-react';
import LyricsOnly from './LyricsOnly';
import SpotifyListeningRoom from './SpotifyListeningRoom';

type SpotifyToken = { access_token: string; refresh_token?: string; expires_at: number };
type SpotifyDevice = { id: string | null; name: string; type: string; is_active: boolean; volume_percent: number | null };
type SpotifyTrack = { id: string; uri: string; name: string; artists: Array<{ name: string }>; album: { id?: string; name: string; images?: Array<{ url: string }> }; duration_ms: number };
type SpotifyPlaylist = { id: string; uri: string; name: string; images?: Array<{ url: string }>; items?: { total: number }; tracks?: { total: number }; owner?: { display_name: string } };
type SpotifyPlaylistEntry = { item?: SpotifyTrack | null; track?: SpotifyTrack | null; is_local?: boolean };
type SpotifyRecentEntry = { track?: SpotifyTrack | null; played_at?: string };
type SpotifyArtist = { id: string; name: string; images?: Array<{url:string}>; genres?: string[]; popularity?: number };
type Playback = { is_playing: boolean; progress_ms: number; item?: SpotifyTrack | null; device?: SpotifyDevice | null; shuffle_state?: boolean; repeat_state?: string };

const CLIENT_KEY = 'eclipse_spotify_client_id';
const TOKEN_KEY = 'eclipse_spotify_token';
const SCOPES = ['user-read-private','user-read-email','user-read-playback-state','user-modify-playback-state','user-read-currently-playing','playlist-read-private','playlist-read-collaborative','user-read-recently-played','user-top-read','user-library-modify'];

// Temporarily hide Listening Rooms from the dashboard without removing the feature.
const LISTENING_ROOM_PANEL_ENABLED = false;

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
      image: track.album?.images?.[0]?.url || '',
      playing: Boolean(playback?.is_playing),
      updatedAt: Date.now(),
    };
    localStorage.setItem('eclipse_now_playing_v1', JSON.stringify(detail));
    window.dispatchEvent(new CustomEvent('eclipse:now-playing', { detail }));
  } catch {}
}

function readCustomQueue(): SpotifyTrack[] { try { const value = JSON.parse(localStorage.getItem('eclipse_spotify_custom_queue_v1') || '[]'); return Array.isArray(value) ? value.filter((item: SpotifyTrack) => item?.uri).slice(0, 30) : []; } catch { return []; } }
function duration(ms = 0) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function SpotifyButton({ children, onClick, disabled = false, title, pressed }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; title?: string; pressed?: boolean }) {
  return <button type="button" title={title} aria-pressed={pressed} disabled={disabled} onClick={onClick} className={'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ' + (pressed ? 'border-emerald-400/40 bg-emerald-400/10 text-[#1ed760]' : 'border-white/10 bg-white/[.055] text-white/75 hover:bg-white/10')}>{children}</button>;
}

export default function SpotifyPlayer({ view = 'dock' }: { view?: 'dock' | 'full' } = {}) {
  const [expanded, setExpanded] = useState(false);
  const [isNocturneOpen, setIsNocturneOpen] = useState(false);
  const [artworkColor, setArtworkColor] = useState('116, 94, 126');
  const [resolvedArtwork, setResolvedArtwork] = useState('');
  const [artworkFailed, setArtworkFailed] = useState(false);
  const [nocturneSection, setNocturneSection] = useState<'listen' | 'moods' | 'library' | 'radio'>('listen');
  const [nocturnePanelTab, setNocturnePanelTab] = useState<'lyrics' | 'queue' | 'credits'>('lyrics');
  const [nocturneMood, setNocturneMood] = useState<'energised' | 'nostalgic' | 'melancholy'>('energised');
  const [moodSync, setMoodSync] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [clientId, setClientId] = useState(() => localStorage.getItem(CLIENT_KEY) || '');
  const [token, setToken] = useState<SpotifyToken | null>(() => readToken());
  const [profile, setProfile] = useState<{ display_name?: string; images?: Array<{ url: string }> } | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<SpotifyPlaylist | null>(null);
  const [playlistItems, setPlaylistItems] = useState<SpotifyTrack[]>([]);
  const [queue, setQueue] = useState<SpotifyTrack[]>([]);
  const [recentTracks, setRecentTracks] = useState<SpotifyTrack[]>([]);
  const [customQueue, setCustomQueue] = useState<SpotifyTrack[]>(() => readCustomQueue());
  const [topTracks, setTopTracks] = useState<SpotifyTrack[]>([]);
  const [topArtists, setTopArtists] = useState<SpotifyArtist[]>([]);
  const [recentPlayCount, setRecentPlayCount] = useState(0);
  const [insightRange, setInsightRange] = useState<'short_term' | 'medium_term' | 'long_term'>('medium_term');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SpotifyTrack[]>([]);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [searchOffset, setSearchOffset] = useState(0);
  const [searchTotal, setSearchTotal] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const playerPollInFlightRef = useRef(false);
  const [volume, setVolumeValue] = useState(50);
  const [lyricsOnlyOpen, setLyricsOnlyOpen] = useState(false);
  const [roomRole, setRoomRole] = useState<'host' | 'participant' | null>(null);
  const [redirectCopied, setRedirectCopied] = useState(false);

  // Spotify requires an exact redirect URI. Keep OAuth on the dashboard route,
  // even if the player is opened from another dashboard URL.
  const redirectUri = useMemo(() => window.location.origin + '/dashboard', []);

  useEffect(() => {
    if (!isNocturneOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') { setIsNocturneOpen(false); setExpanded(false); } };
    window.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKeyDown); };
  }, [isNocturneOpen]);

  const copyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setRedirectCopied(true);
      window.setTimeout(() => setRedirectCopied(false), 2200);
    } catch {
      setError('Could not copy automatically. Select and copy the redirect URI shown below.');
    }
  };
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
    if (!response.ok) throw new Error(`SPOTIFY_${response.status}: ${payload.error?.message || 'Spotify API request failed.'}`);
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
    const pendingRoom = new URLSearchParams(window.location.search).get('spotifyRoom');
    if (pendingRoom) sessionStorage.setItem('eclipse_spotify_pending_room', pendingRoom);
    const challenge = await challengeFor(verifier);
    const url = new URL('https://accounts.spotify.com/authorize');
    url.search = new URLSearchParams({ response_type: 'code', client_id: id, scope: SCOPES.join(' '), redirect_uri: redirectUri, state, code_challenge_method: 'S256', code_challenge: challenge }).toString();
    window.location.assign(url.toString());
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) {
      if (params.get('error')) setError('Spotify authorization was cancelled or denied. Check that the registered Redirect URI exactly matches the one shown in Connection details.');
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
      const pendingRoom = sessionStorage.getItem('eclipse_spotify_pending_room') || '';
      const returnUrl = new URL(window.location.pathname, window.location.origin);
      if (pendingRoom) returnUrl.searchParams.set('spotifyRoom', pendingRoom);
      sessionStorage.removeItem('eclipse_spotify_pending_room');
      window.history.replaceState({}, document.title, returnUrl.pathname + returnUrl.search);
      setNotice('Spotify account connected.');
    })().catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Spotify connection failed.'); }).finally(() => { if (!cancelled) setBusy(''); });
    return () => { cancelled = true; };
  }, [redirectUri]);

  const loadPlayer = useCallback(async () => {
    if (!token || playerPollInFlightRef.current) return;
    playerPollInFlightRef.current = true;
    try {
      await ensureFreshToken();
      const [state, deviceData, profileData] = await Promise.all([
        api('/me/player').catch(() => null),
        api('/me/player/devices').catch(() => ({ devices: [] })),
        api('/me').catch(() => null),
      ]);
      setPlayback(state);
      publishSpotifyStatus(state);
      setProgress(state?.progress_ms || 0);
      setDevices(deviceData?.devices || []);
      setProfile(profileData);
      const active = deviceData?.devices?.find((d: SpotifyDevice) => d.is_active);
      if (active?.id) { setSelectedDevice(active.id); setVolumeValue(active.volume_percent ?? 50); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load Spotify.'); }
    finally { playerPollInFlightRef.current = false; }
  }, [api, ensureFreshToken, token]);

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

  useEffect(() => { progressRef.current = progress; }, [progress]);

  // Poll more closely near the end of a track so the next-song handoff is not left waiting for a full 7-second cycle.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let timer: number | undefined;
    const schedule = () => {
      const remaining = (playback?.item?.duration_ms || 0) - progressRef.current;
      const delay = playback?.is_playing && remaining > 0
        ? (remaining <= 12000 ? 2500 : Math.min(7000, Math.max(1000, remaining - 10000)))
        : 7000;
      timer = window.setTimeout(async () => {
        if (cancelled) return;
        await loadPlayer();
        if (!cancelled) schedule();
      }, delay);
    };
    schedule();
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [token, loadPlayer, playback?.is_playing, playback?.item?.id, playback?.item?.duration_ms]);

  const loadQueue = useCallback(async () => {
    if (!token) return;
    try {
      await ensureFreshToken();
      const [queueData, recentData] = await Promise.all([
        api('/me/player/queue').catch(() => null),
        api('/me/player/recently-played?limit=50').catch(() => null),
      ]);
      setQueue(Array.isArray(queueData?.queue) ? queueData.queue.filter((item: SpotifyTrack) => Boolean(item?.uri)).slice(0, 8) : []);
      const recentItems = Array.isArray(recentData?.items) ? recentData.items as SpotifyRecentEntry[] : [];
      setRecentTracks(recentItems.map(entry => entry.track).filter((item: SpotifyTrack | null | undefined): item is SpotifyTrack => Boolean(item?.uri)).slice(0, 8));
      setRecentPlayCount(recentItems.filter(entry => entry.played_at && Date.now() - new Date(entry.played_at).getTime() <= 7 * 24 * 60 * 60 * 1000).length);
    } catch { /* Queue/history endpoints can be unavailable for some Spotify accounts. */ }
  }, [api, ensureFreshToken, token]);

  const loadInsights = useCallback(async () => {
    if (!token) return;
    try {
      await ensureFreshToken();
      const [tracksData, artistsData] = await Promise.all([
        api('/me/top/tracks?time_range=' + insightRange + '&limit=10').catch(() => null),
        api('/me/top/artists?time_range=' + insightRange + '&limit=10').catch(() => null),
      ]);
      setTopTracks(Array.isArray(tracksData?.items) ? tracksData.items.filter((item: SpotifyTrack) => item?.uri) : []);
      setTopArtists(Array.isArray(artistsData?.items) ? artistsData.items : []);
    } catch { /* Spotify top-item insights are optional and may be unavailable. */ }
  }, [api, ensureFreshToken, insightRange, token]);

  useEffect(() => { if (token) { void loadPlayer(); void loadAccount(); void loadQueue(); } }, [token, loadPlayer, loadAccount, loadQueue]);
  useEffect(() => { if (token) void loadInsights(); }, [token, loadInsights]);
  useEffect(() => { localStorage.setItem('eclipse_spotify_custom_queue_v1', JSON.stringify(customQueue)); }, [customQueue]);
  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => { void loadQueue(); }, 30000);
    return () => window.clearInterval(timer);
  }, [token, loadQueue]);

  const run = async (label: string, action: () => Promise<unknown>) => {
    if (roomRole === 'participant' && ['play', 'queue', 'custom-queue', 'toggle', 'previous', 'next', 'seek', 'shuffle', 'repeat'].includes(label)) {
      setError('Only the listening room host can control shared playback.');
      return;
    }
    setBusy(label); setError(''); setNotice('');
    try { await ensureFreshToken(); await action(); setNotice('Spotify updated.'); await Promise.all([loadPlayer(), loadQueue()]); }
    catch (err) { setError(err instanceof Error ? err.message : 'Spotify action failed.'); }
    finally { setBusy(''); }
  };

  const search = async (offset = 0) => {
    const term = query.trim();
    if (!term || busy) return;
    setBusy('search'); setError(''); setNotice(''); setSearchedQuery(term);
    try {
      await ensureFreshToken();
      // Spotify Development Mode limits Search to 10 results per page.
      // An explicit market prevents empty results when the token has no market context.
      const params = new URLSearchParams({ q: term, type: 'track', limit: '10', offset: String(offset), market: 'PH' });
      const data = await api('/search?' + params.toString());
      const page = data?.tracks;
      const items = Array.isArray(page?.items) ? page.items.filter((track: SpotifyTrack | null) => Boolean(track?.id && track?.uri)) : [];
      setResults(items);
      setSearchOffset(Number.isFinite(Number(page?.offset)) ? Number(page.offset) : offset);
      setSearchTotal(Number.isFinite(Number(page?.total)) ? Number(page.total) : items.length);
    } catch (err) {
      setResults([]); setSearchTotal(0);
      const message = err instanceof Error ? err.message : 'Spotify search failed.';
      setError(/SPOTIFY_403/.test(message)
        ? 'Spotify denied catalog search access. Check that your Spotify app is active and your account is allowed to use it under Spotify Development Mode.'
        : message.replace(/^SPOTIFY_\\d{3}:\\s*/, 'Spotify: '));
    } finally { setBusy(''); }
  };

  const openPlaylist = (playlist: SpotifyPlaylist) => run('playlist', async () => {
    const data = await api('/playlists/' + encodeURIComponent(playlist.id) + '/items?limit=50');
    const entries = (data.items || []) as SpotifyPlaylistEntry[];
    setSelectedPlaylist(playlist);
    setPlaylistItems(entries.map(entry => entry.item || entry.track).filter((item): item is SpotifyTrack => Boolean(item && item.uri)));
  });
  const playTrack = (track: SpotifyTrack) => run('play', () => api('/me/player/play' + (selectedDevice ? '?device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT', { uris: [track.uri] }));
  const addToQueue = (track: SpotifyTrack) => run('queue', () => api('/me/player/queue?uri=' + encodeURIComponent(track.uri) + (selectedDevice ? '&device_id=' + encodeURIComponent(selectedDevice) : ''), 'POST'));
  const addToCustomQueue = (track: SpotifyTrack) => {
    if (roomRole === 'participant') { setError('Only the listening room host can change the shared queue.'); return; }
    setCustomQueue(items => items.some(item => item.uri === track.uri) ? items : [...items, track].slice(0, 30));
    setNotice('Added to your ECLIPSE queue.');
  };
  const moveCustomQueue = (index: number, direction: -1 | 1) => { if (roomRole === 'participant') return; setCustomQueue(items => { const next = [...items]; const target = index + direction; if (target < 0 || target >= next.length) return items; [next[index], next[target]] = [next[target], next[index]]; return next; }); };
  const removeCustomQueue = (index: number) => { if (roomRole === 'participant') return; setCustomQueue(items => items.filter((_, itemIndex) => itemIndex !== index)); };
  const playCustomQueue = () => { if (!customQueue.length) return; void run('custom-queue', () => api('/me/player/play' + (selectedDevice ? '?device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT', { uris: customQueue.map(track => track.uri) })); };
  const refreshDevices = () => run('devices', async () => { const data = await api('/me/player/devices'); setDevices(data?.devices || []); const active = data?.devices?.find((device: SpotifyDevice) => device.is_active); if (active?.id) { setSelectedDevice(active.id); setVolumeValue(active.volume_percent ?? 50); } });
  const playPlaylist = (playlist: SpotifyPlaylist) => run('play', () => api('/me/player/play' + (selectedDevice ? '?device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT', { context_uri: playlist.uri }));
  const disconnect = () => { publishSpotifyStatus(null); saveToken(null); setToken(null); setProfile(null); setPlayback(null); setDevices([]); setPlaylists([]); setSelectedPlaylist(null); setPlaylistItems([]); setResults([]); setQueue([]); setRecentTracks([]); setTopTracks([]); setTopArtists([]); setRecentPlayCount(0); setNotice('Spotify disconnected from this browser session.'); };

  const current = playback?.item;
  const total = current?.duration_ms || 0;
  useEffect(() => {
    if (!current?.id || !authenticated) { setIsSaved(false); return; }
    let cancelled = false;
    void api('/me/tracks/contains?ids=' + encodeURIComponent(current.id))
      .then((saved: boolean[]) => { if (!cancelled) setIsSaved(Boolean(saved?.[0])); })
      .catch(() => { if (!cancelled) setIsSaved(false); });
    return () => { cancelled = true; };
  }, [current?.id, authenticated, api]);
  const applyRemoteRoomState = useCallback(async (state: { track?: { uri: string } | null; is_playing?: boolean; progress_ms?: number; updated_at?: string }) => {
    if (!token || !state.track?.uri) return;
    await ensureFreshToken();
    const updatedAt = state.updated_at ? new Date(state.updated_at).getTime() : Date.now();
    const targetPosition = Math.max(0, Math.floor((Number(state.progress_ms) || 0) + (state.is_playing ? Math.max(0, Date.now() - updatedAt) : 0)));
    const deviceQuery = selectedDevice ? '?device_id=' + encodeURIComponent(selectedDevice) : '';
    if (!devices.some(device => device.is_active && Boolean(device.id))) return;
    if (playback?.item?.uri !== state.track.uri) {
      await api('/me/player/play' + deviceQuery, 'PUT', { uris: [state.track.uri], position_ms: targetPosition });
      if (!state.is_playing) await api('/me/player/pause' + deviceQuery, 'PUT');
      await loadPlayer();
      return;
    }
    let changed = false;
    if (state.is_playing && playback?.is_playing !== true) { await api('/me/player/play' + deviceQuery, 'PUT'); changed = true; }
    else if (!state.is_playing && playback?.is_playing === true) { await api('/me/player/pause' + deviceQuery, 'PUT'); changed = true; }
    if (Math.abs(progress - targetPosition) > 4000) {
      await api('/me/player/seek?position_ms=' + targetPosition + (selectedDevice ? '&device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT');
      changed = true;
    }
    if (changed) await loadPlayer();
  }, [api, ensureFreshToken, loadPlayer, playback?.is_playing, playback?.item?.uri, progress, selectedDevice, token, devices]);
  // Spotify's API progress is a snapshot; advance it locally between 7s server refreshes.
  useEffect(() => {
    if (!playback?.is_playing) return;
    const timer = window.setInterval(() => {
      setProgress(value => Math.min(total || Number.MAX_SAFE_INTEGER, value + 200));
    }, 200);
    return () => window.clearInterval(timer);
  }, [playback?.is_playing, total, current?.id]);
  const spotifyArtwork = current?.album?.images?.find(item => typeof item?.url === 'string' && item.url.trim())?.url || '';
  useEffect(() => {
    setResolvedArtwork('');
    setArtworkFailed(false);
  }, [current?.id]);
  useEffect(() => {
    if (!current?.id || (spotifyArtwork && !artworkFailed)) return;
    let cancelled = false;
    const albumId = current?.album?.id;
    const endpoint = albumId
      ? '/albums/' + encodeURIComponent(albumId)
      : '/tracks/' + encodeURIComponent(current.id);
    void api(endpoint).then((metadata: any) => {
      const images = metadata?.images || metadata?.album?.images || [];
      const fallback = images.find((item: { url?: string }) => typeof item?.url === 'string' && item.url.trim())?.url || '';
      if (!cancelled) setResolvedArtwork(fallback);
    }).catch(() => { if (!cancelled) setResolvedArtwork(''); });
    return () => { cancelled = true; };
  }, [current?.id, current?.album?.id, spotifyArtwork, artworkFailed, api]);
  const image = artworkFailed ? resolvedArtwork : (spotifyArtwork || resolvedArtwork);
  const handleArtworkError = () => {
    if (resolvedArtwork && image === resolvedArtwork) setResolvedArtwork('');
    else setArtworkFailed(true);
  };
  const trackKey = current?.id || current?.uri || 'idle';
  const progressPercent = total > 0 ? Math.min(100, Math.max(0, progress / total * 100)) : 0;
  useEffect(() => {
    if (!image) { setArtworkColor('116, 94, 126'); return; }
    const cover = new Image(); cover.crossOrigin = 'anonymous';
    cover.onload = () => { try { const canvas = document.createElement('canvas'); canvas.width = 12; canvas.height = 12; const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) return; ctx.drawImage(cover, 0, 0, 12, 12); const px = ctx.getImageData(0, 0, 12, 12).data; let r=0,g=0,b=0,n=0; for(let i=0;i<px.length;i+=4){const l=(px[i]+px[i+1]+px[i+2])/3;if(px[i+3]<128||l<22||l>238)continue;r+=px[i];g+=px[i+1];b+=px[i+2];n++;} if(n)setArtworkColor([Math.round(r/n),Math.round(g/n),Math.round(b/n)].join(', ')); } catch { setArtworkColor('116, 94, 126'); } };
    cover.src = image;
  }, [image]);
  const seek = (value: number) => run('seek', () => api('/me/player/seek?position_ms=' + Math.round(value), 'PUT'));
  const chooseDevice = (id: string) => { setSelectedDevice(id); if (id) void run('device', () => api('/me/player', 'PUT', { device_ids: [id], play: false })); };
  const changeVolume = (value: number) => { setVolumeValue(value); void run('volume', () => api('/me/player/volume?volume_percent=' + value + (selectedDevice ? '&device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT')); };

  const artistLabel = current?.artists?.map(a => a.name).join(', ') || '';
  const togglePlayback = () => { if (!current || busy) return; void run('toggle', () => api(playback?.is_playing ? '/me/player/pause' : '/me/player/play', 'PUT')); };
  const toggleSavedTrack = () => {
    if (!current || !authenticated || busy) return;
    const nextSaved = !isSaved;
    void run('save', async () => {
      await api('/me/tracks?ids=' + encodeURIComponent(current.id), nextSaved ? 'PUT' : 'DELETE');
      setIsSaved(nextSaved);
    });
  };
  const toggleShuffle = () => { const next = !playback?.shuffle_state; void run('shuffle', () => api('/me/player/shuffle?state=' + String(next), 'PUT')); };
  const cycleRepeat = () => {
    const next = playback?.repeat_state === 'off' ? 'context' : playback?.repeat_state === 'context' ? 'track' : 'off';
    void run('repeat', () => api('/me/player/repeat?state=' + next, 'PUT'));
  };
  const hasActiveDevice = devices.some(device => device.is_active && Boolean(device.id));
  const playerStyle = { '--spotify-art-color': artworkColor, '--spotify-progress': progressPercent + '%', '--nocturne-accent': moodSync ? 'rgb(' + artworkColor + ')' : '#c9b8ff' } as CSSProperties;
  const moodMetrics = nocturneMood === 'energised'
    ? [{ label: 'Energy', value: 88 }, { label: 'Warmth', value: 64 }, { label: 'Tempo', value: 92 }]
    : nocturneMood === 'nostalgic'
      ? [{ label: 'Energy', value: 52 }, { label: 'Warmth', value: 82 }, { label: 'Tempo', value: 58 }]
      : [{ label: 'Energy', value: 28 }, { label: 'Warmth', value: 35 }, { label: 'Tempo', value: 42 }];

  const player = <section className={'spotify-dock' + ((expanded || isNocturneOpen) ? ' is-expanded' : '') + (view === 'full' ? ' spotify-full-view' : '') + (isNocturneOpen ? ' spotify-nocturne-fullscreen' : '')} style={playerStyle}>
    {view !== 'full' && <div className="spotify-mini-wrap">
      <button type="button" className="spotify-mini" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-label={expanded ? 'Collapse music player' : 'Expand music player'}>
        <span className="spotify-mini-art" data-playing={Boolean(playback?.is_playing)}>{image ? <img key={trackKey + '-mini-art'} src={image} alt="" onError={handleArtworkError}/> : <Disc3 size={18}/>}<span className="spotify-mini-ring"/></span>
        <span className="spotify-mini-copy"><span key={trackKey + '-mini-title'} className="spotify-mini-title">{current?.name || (authenticated ? 'Nothing playing' : 'Spotify')}</span><span key={trackKey + '-mini-artist'} className="spotify-mini-artist">{artistLabel || (authenticated ? 'Spotify Connect' : 'Not connected')}</span><span className="spotify-mini-duration">{duration(progress)} / {duration(total)}</span></span>
        <span className={playback?.is_playing ? 'spotify-mini-eq is-active' : 'spotify-mini-eq'} aria-hidden="true"><i/><i/><i/><i/><i/></span>
        {busy && <span className="spotify-mini-loading" aria-label="Updating playback"/>}
      </button>
      <button type="button" className="spotify-mini-connect" onClick={() => { setExpanded(true); if (!authenticated && clientId.trim()) void connect(); }}>{authenticated ? 'CONNECTED' : 'CONNECT SPOTIFY'}</button>
    </div>}
    <div className={view === 'full' || expanded ? 'spotify-expanded is-open' : 'spotify-expanded'} aria-hidden={view !== 'full' && !expanded}>
      <div className="spotify-expanded-inner">
        {image && <img key={trackKey + '-backdrop'} className="spotify-expanded-backdrop" src={image} alt=""/>}
        <div className="spotify-expanded-content">
          <div className="nocturne-rotate-notice" role="status">
            <span aria-hidden="true">↻</span>
            <strong>Turn your phone sideways</strong>
            <small>Nocturne is designed for a wide, landscape view.</small>
          </div>
          <div className="spotify-nocturne-toolbar">
            <div className="spotify-nocturne-brand"><span className="spotify-nocturne-mark">◒</span><div><strong>nocturne</strong><small>MOOD-BASED MUSIC</small></div></div>
            <nav className="nocturne-top-nav" aria-label="Nocturne sections">
              <button type="button" aria-current={nocturneSection === 'listen' ? 'page' : undefined} className={nocturneSection === 'listen' ? 'is-active' : ''} onClick={() => setNocturneSection('listen')}>Listen now</button>
              <button type="button" aria-current={nocturneSection === 'moods' ? 'page' : undefined} className={nocturneSection === 'moods' ? 'is-active' : ''} onClick={() => setNocturneSection('moods')}>Moods</button>
              <button type="button" aria-current={nocturneSection === 'library' ? 'page' : undefined} className={nocturneSection === 'library' ? 'is-active' : ''} onClick={() => setNocturneSection('library')}>Library</button>
              <button type="button" aria-current={nocturneSection === 'radio' ? 'page' : undefined} className={nocturneSection === 'radio' ? 'is-active' : ''} onClick={() => setNocturneSection('radio')}>Radio</button>
            </nav>
            <div className="spotify-nocturne-actions">
              <div className="nocturne-now-playing" title={current ? current.name + ' — ' + artistLabel : 'Nothing playing'}>
                <span className="nocturne-now-art">{image ? <img src={image} alt=""/> : <Disc3 size={14}/>}</span>
                <span className="nocturne-now-copy"><strong>{current?.name || 'Nothing playing'}</strong><small>{artistLabel || 'Spotify'}</small></span>
                <span className="nocturne-now-duration">{duration(progress)} / {duration(total)}</span>
              </div>
              <button type="button" className="nocturne-sync" onClick={() => setMoodSync(value => !value)} aria-pressed={moodSync}><span>Mood sync</span><i className={moodSync ? 'is-on' : ''}/></button>
              {!isNocturneOpen && <button type="button" className="spotify-nocturne-action" onClick={() => { setExpanded(true); setIsNocturneOpen(true); }}><Maximize2 size={14}/><span>Full view</span></button>}
              <button type="button" className="spotify-nocturne-action spotify-nocturne-exit" onClick={() => { setIsNocturneOpen(false); setExpanded(false); }} aria-label="Exit full view"><Minimize2 size={16}/><span>Exit</span></button>
            </div>
          </div>

          <div className="nocturne-main-grid" data-mood={nocturneMood} data-sync={moodSync ? 'on' : 'off'}>
            <section className="nocturne-player-panel">
              <div className="nocturne-track-layout">
                <div className="nocturne-cover">
                  {image ? <img key={trackKey + '-nocturne-cover'} src={image} alt={current?.album?.name || 'Album artwork'} onError={handleArtworkError}/> : <div className="nocturne-cover-empty"><Disc3 size={52}/></div>}
                </div>
                <div className="nocturne-track-info">
                  <span className="nocturne-mood-tag"><i/>{nocturneMood === 'energised' ? 'Energised' : nocturneMood === 'nostalgic' ? 'Nostalgic' : 'Melancholy'}</span>
                  <h2>{current?.name || (authenticated ? 'Nothing playing' : 'Connect Spotify')}</h2>
                  <p className="nocturne-artist">{artistLabel || (authenticated ? 'Start a track on your Spotify device' : 'Your music, in the moment')}</p>
                  <div className="nocturne-vibe">
                    <div className="nocturne-vibe-head"><span>THE VIBE</span><span>{moodSync ? 'Palette follows album artwork' : 'Manual mood palette'}</span></div>
                    <div className="nocturne-mood-choices">
                      <button type="button" className={nocturneMood === 'energised' ? 'is-active' : ''} onClick={() => setNocturneMood('energised')}>Energised</button>
                      <button type="button" className={nocturneMood === 'nostalgic' ? 'is-active' : ''} onClick={() => setNocturneMood('nostalgic')}>Nostalgic</button>
                      <button type="button" className={nocturneMood === 'melancholy' ? 'is-active' : ''} onClick={() => setNocturneMood('melancholy')}>Melancholy</button>
                    </div>
                    <div className="nocturne-vibe-meters" aria-label="Visual mood preset levels">
                      {moodMetrics.map(metric => <div className="nocturne-vibe-meter" key={metric.label}>
                        <span>{metric.label}</span><i><b style={{width: metric.value + '%'}}/></i>
                      </div>)}
                    </div>
                    <p className="nocturne-vibe-note">Visual preset levels only — not live Spotify audio analysis.</p>
                  </div>
                  <div className="nocturne-track-actions">
                    <button type="button" onClick={toggleSavedTrack} disabled={!current || !authenticated || Boolean(busy)} aria-pressed={isSaved} aria-label={isSaved ? 'Remove from Spotify library' : 'Save to Spotify library'} title={isSaved ? 'Remove from Your Library' : 'Save to Your Library'}><Heart size={14} fill={isSaved ? 'currentColor' : 'none'}/></button>
                    <button type="button" onClick={() => { if (current) void addToQueue(current); }} disabled={!current || Boolean(busy) || roomRole === 'participant'} aria-label="Add track to Spotify queue" title="Add to Spotify queue"><ListPlus size={14}/></button>
                    <button type="button" onClick={() => { if (current?.uri) void navigator.clipboard?.writeText(current.uri).then(() => setNotice('Spotify track URI copied.')).catch(() => setError('Could not copy the Spotify track URI.')); }} aria-label="Copy track URI" title="Copy Spotify track URI"><Copy size={14}/></button>
                  </div>
                </div>
              </div>

              <div className={playback?.is_playing ? 'nocturne-waveform is-playing' : 'nocturne-waveform'} aria-label={playback?.is_playing ? 'Animated playback visualizer' : 'Playback paused'}>
                {Array.from({length:64}, (_, index) => {
                  const seed = Array.from(trackKey).reduce((sum, char) => sum + char.charCodeAt(0), 0);
                  const wave = Math.abs(Math.sin((index + seed) * .71) * .55 + Math.sin((index + seed) * .19 + .8) * .45);
                  const height = 5 + Math.round(wave * 35);
                  const delay = (index * 37 + seed * 3) % 760;
                  const speed = 430 + ((index * 83 + seed) % 690);
                  return <i key={index} className={index / 64 <= progressPercent / 100 ? 'is-played' : ''} style={{'--bar-height': height + 'px', '--bar-delay': delay + 'ms', '--bar-duration': speed + 'ms'} as CSSProperties}/>;
                })}
              </div>
              {authenticated && current ? <div className="nocturne-progress">
                <input aria-label="Playback position" type="range" min={0} max={Math.max(total,1)} value={Math.min(progress,total || 0)} onChange={e => setProgress(Number(e.target.value))} onMouseUp={e => void seek(Number((e.target as HTMLInputElement).value))} onTouchEnd={e => void seek(Number((e.target as HTMLInputElement).value))} disabled={roomRole === 'participant'}/>
                <div><span>{duration(progress)}</span><span>{duration(total)}</span></div>
              </div> : <p className="nocturne-idle">{authenticated ? 'Start playback on an active Spotify device.' : 'Connect your Spotify account in the player settings below.'}</p>}
              <div className="nocturne-controls">
                <div className="nocturne-control-side">
                  <button type="button" className={playback?.shuffle_state ? 'is-active' : ''} onClick={toggleShuffle} disabled={!authenticated || Boolean(busy) || roomRole === 'participant'} aria-label="Shuffle" title="Shuffle"><Shuffle size={17}/></button>
                  <button type="button" className={playback?.repeat_state && playback.repeat_state !== 'off' ? 'is-active' : ''} onClick={cycleRepeat} disabled={!authenticated || Boolean(busy) || roomRole === 'participant'} aria-label="Repeat" title="Repeat"><Repeat size={17}/></button>
                </div>
                <div className="nocturne-control-center">
                  <button type="button" onClick={() => void run('seek', () => api('/me/player/seek?position_ms=' + Math.max(0, progress - 10000), 'PUT'))} disabled={!authenticated || !current || Boolean(busy) || roomRole === 'participant'} aria-label="Rewind 10 seconds" title="Rewind 10 seconds"><RotateCcw size={16}/><small>10</small></button>
                  <button type="button" onClick={() => void run('previous', () => api('/me/player/previous','POST'))} disabled={!authenticated || Boolean(busy) || roomRole === 'participant'} aria-label="Previous track" title="Previous track"><SkipBack size={18}/></button>
                  <button type="button" className="nocturne-play" onClick={togglePlayback} disabled={!authenticated || !current || Boolean(busy) || roomRole === 'participant'} aria-label={playback?.is_playing ? 'Pause' : 'Play'}>{busy ? <Loader2 size={19} className="animate-spin"/> : playback?.is_playing ? <Pause size={20}/> : <Play size={20}/>}</button>
                  <button type="button" onClick={() => void run('next', () => api('/me/player/next','POST'))} disabled={!authenticated || Boolean(busy) || roomRole === 'participant'} aria-label="Next track" title="Next track"><SkipForward size={18}/></button>
                  <button type="button" onClick={() => void run('seek', () => api('/me/player/seek?position_ms=' + Math.min(total, progress + 10000), 'PUT'))} disabled={!authenticated || !current || Boolean(busy) || roomRole === 'participant'} aria-label="Forward 10 seconds" title="Forward 10 seconds"><RotateCw size={16}/><small>10</small></button>
                </div>
                <div className="nocturne-control-side nocturne-volume">
                  <Volume2 size={16}/>
                  <input aria-label="Volume" type="range" min={0} max={100} value={volume} disabled={!hasActiveDevice} onChange={e => changeVolume(Number(e.target.value))}/>
                </div>
              </div>
            </section>

            <aside className="spotify-nocturne-side" data-section={nocturneSection}>
              {nocturneSection === 'listen' && <div className="nocturne-panel-tabs" role="tablist" aria-label="Listen panel">
                <button type="button" role="tab" aria-selected={nocturnePanelTab === 'lyrics'} className={nocturnePanelTab === 'lyrics' ? 'is-active' : ''} onClick={() => setNocturnePanelTab('lyrics')}>Lyrics</button>
                <button type="button" role="tab" aria-selected={nocturnePanelTab === 'queue'} className={nocturnePanelTab === 'queue' ? 'is-active' : ''} onClick={() => setNocturnePanelTab('queue')}>Up next</button>
                <button type="button" role="tab" aria-selected={nocturnePanelTab === 'credits'} className={nocturnePanelTab === 'credits' ? 'is-active' : ''} onClick={() => setNocturnePanelTab('credits')}>Credits</button>
              </div>}
              <div className="nocturne-side-content">
                {nocturneSection === 'moods' ? <div className="nocturne-mood-library">
                  <span className="nocturne-eyebrow">MOOD COLLECTION</span>
                  <h3>Choose the atmosphere</h3>
                  <p>Change the look and feel of Nocturne without changing the music playing on Spotify.</p>
                  <div className="nocturne-mood-cards">
                    <button type="button" data-mood-card="energised" className={nocturneMood === 'energised' ? 'is-active' : ''} onClick={() => setNocturneMood('energised')}><i/><strong>Energised</strong><small>Bright, warm and full of movement</small></button>
                    <button type="button" data-mood-card="nostalgic" className={nocturneMood === 'nostalgic' ? 'is-active' : ''} onClick={() => setNocturneMood('nostalgic')}><i/><strong>Nostalgic</strong><small>Soft amber and faded memories</small></button>
                    <button type="button" data-mood-card="melancholy" className={nocturneMood === 'melancholy' ? 'is-active' : ''} onClick={() => setNocturneMood('melancholy')}><i/><strong>Melancholy</strong><small>Cool tones and a quieter atmosphere</small></button>
                  </div>
                  <p className="nocturne-mood-sync-note">Mood sync is {moodSync ? 'on — the player palette follows the album artwork' : 'off — your selected mood controls the palette'}.</p>
                </div> : nocturneSection === 'library' ? <div className="nocturne-queue-panel">
                  <div className="nocturne-queue-heading"><span>YOUR PLAYLISTS</span><small>{playlists.length} LOADED</small></div>
                  {playlists.map(playlist => <button type="button" className="nocturne-queue-item" key={playlist.id} onClick={() => void playPlaylist(playlist)} disabled={Boolean(busy)}>
                    <img src={playlist.images?.[0]?.url || ''} alt=""/><div><strong>{playlist.name}</strong><small>{playlist.items?.total ?? playlist.tracks?.total ?? 0} tracks</small></div><Play size={13}/>
                  </button>)}
                  {!playlists.length && <p className="nocturne-queue-empty">Connect Spotify or refresh your library to load playlists.</p>}
                </div> : nocturneSection === 'radio' ? <div className="nocturne-queue-panel">
                  <div className="nocturne-queue-heading"><span>RECENTLY PLAYED</span><small>{recentTracks.length} TRACKS</small></div>
                  {recentTracks.slice(0,12).map((track,index) => <button type="button" className="nocturne-queue-item" key={track.uri || track.id || index} onClick={() => void playTrack(track)} disabled={Boolean(busy) || roomRole === 'participant'}>
                    <img src={track.album?.images?.[0]?.url || ''} alt=""/><div><strong>{track.name}</strong><small>{track.artists?.map(artist => artist.name).join(', ')}</small></div><Play size={13}/>
                  </button>)}
                  {!recentTracks.length && <p className="nocturne-queue-empty">Your recent listening history will appear here.</p>}
                </div> : nocturnePanelTab === 'lyrics' ? <LyricsOnly track={current || null} progressMs={progress} isPlaying={Boolean(playback?.is_playing)} artworkColor={artworkColor} onClose={() => setLyricsOnlyOpen(false)} compact/> : nocturnePanelTab === 'queue' ? <div className="nocturne-queue-panel">
                  <div className="nocturne-queue-heading"><span>UP NEXT</span><small>{queue.length} TRACKS</small></div>
                  {queue.map((track, index) => <div className="nocturne-queue-item" key={track.uri || track.id || index}>
                    <img src={track.album?.images?.find(item => item?.url)?.url || ''} alt=""/>
                    <div><strong>{track.name}</strong><small>{track.artists?.map(artist => artist.name).join(', ')}</small></div>
                    <span>{duration(track.duration_ms)}</span>
                  </div>)}
                  {!queue.length && <p className="nocturne-queue-empty">Your Spotify queue is empty.</p>}
                  {customQueue.length > 0 && <p className="nocturne-queue-custom">ECLIPSE queue · {customQueue.length} saved tracks</p>}
                </div> : <div className="nocturne-credits-panel">
                  <span>NOW PLAYING</span><h3>{current?.name || 'No track selected'}</h3>
                  <p>{artistLabel || 'Unknown artist'}</p>
                  <dl><dt>ALBUM</dt><dd>{current?.album?.name || '—'}</dd><dt>DURATION</dt><dd>{duration(total)}</dd><dt>PLAYBACK</dt><dd>{playback?.is_playing ? 'Playing' : 'Paused'}</dd><dt>DEVICE</dt><dd>{playback?.device?.name || 'Spotify device'}</dd></dl>
                </div>}
              </div>
              <div className="nocturne-mood-next">
                <span className="nocturne-next-art">{queue[0]?.album?.images?.[0]?.url ? <img src={queue[0].album.images[0].url} alt=""/> : <Disc3 size={17}/>}</span>
                <span><small>UP NEXT</small><strong>{queue[0]?.name || 'Your next track'}</strong></span>
                <span className="nocturne-next-arrow">→</span>
              </div>
            </aside>         </div>
          {(error || notice) && <p role={error ? 'alert' : 'status'} className={error ? 'spotify-feedback is-error' : 'spotify-feedback'}>{error || notice}</p>}
          {!authenticated && <div className="nocturne-connect-inline"><p>Connect your Spotify account to use real playback, album artwork, queue and lyrics.</p><label>Spotify Client ID<input value={clientId} onChange={e => setClientId(e.target.value)} placeholder="Spotify Client ID"/></label><button type="button" onClick={() => void connect()} disabled={busy === 'connect'}>{busy === 'connect' ? 'Connecting…' : 'Connect Spotify'}</button><small>Redirect URI: {redirectUri}</small></div>}
          {authenticated && LISTENING_ROOM_PANEL_ENABLED && <SpotifyListeningRoom authenticated={authenticated} spotifyName={profile?.display_name || 'Spotify listener'} playback={playback} progress={progress} queue={customQueue} onApplyRemoteState={applyRemoteRoomState} onRoleChange={setRoomRole} />}
          <details className="spotify-advanced" open={view === 'full'}><summary>{authenticated ? 'Library & playback settings' : 'Connection details'}</summary>
    <div className="command-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-400/10 text-emerald-300"><Disc3 size={22}/></div><div><p className="text-[9px] uppercase tracking-[.22em] text-white/40">PERSONAL AUDIO / SPOTIFY CONNECT</p><h3 className="mt-1 text-base font-semibold text-white/90">Spotify player</h3></div></div>
        <div className="flex items-center gap-2"><span className={authenticated ? 'rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[9px] tracking-widest text-emerald-200' : 'rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[9px] tracking-widest text-white/45'}>{authenticated ? 'ACCOUNT CONNECTED' : 'NOT CONNECTED'}</span><button type="button" onClick={() => { setIsNocturneOpen(true); setExpanded(true); }} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-amber-200/20 bg-amber-100/[.07] px-3 text-[10px] font-semibold text-amber-100"><Maximize2 size={13}/> Full view</button></div>
      </div>
      {!authenticated ? <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4">
        <p className="text-xs leading-relaxed text-white/55">Connect your Spotify account securely with Spotify OAuth. Your client ID is saved in this browser; access and refresh tokens stay in this browser session and are not sent to the ECLIPSE bot.</p>
        <label className="mt-4 block text-[9px] uppercase tracking-[.16em] text-white/45">Spotify Client ID</label>
        <input value={clientId} onChange={e => setClientId(e.target.value)} placeholder="Paste your Spotify app Client ID" className="eclipse-input mt-2 w-full"/>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 break-all text-[10px] text-white/55">Redirect URI to add in Spotify Developer Dashboard: <strong className="font-semibold text-white/85">{redirectUri}</strong></p>
          <button type="button" onClick={() => void copyRedirectUri()} className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-white/10 bg-white/[.06] px-3 text-[10px] font-semibold text-white/75 hover:bg-white/10"><Copy size={13}/>{redirectCopied ? 'Copied' : 'Copy URI'}</button>
        </div>
        <p className="mt-2 text-[10px] text-amber-200/70">Register this exact HTTPS URL in Spotify Developer Dashboard → Settings → Redirect URIs, then save your Spotify app settings.</p>
        <button type="button" disabled={busy === 'connect'} onClick={() => void connect()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1ed760] px-4 text-xs font-bold text-black disabled:opacity-50">{busy === 'connect' ? <Loader2 size={15} className="animate-spin"/> : <ExternalLink size={15}/>} Connect Spotify</button>
      </div> : <>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-white/60">Connected as <b className="text-white/85">{profile?.display_name || 'Spotify user'}</b></p><SpotifyButton onClick={disconnect}><LogOut size={14}/> Disconnect</SpotifyButton></div>
        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(230px,.85fr)]">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4 spotify-legacy-playback">
            <div className="flex gap-3">
              {image ? <img src={image} alt="" className="h-20 w-20 rounded-full object-cover ring-1 ring-white/15 shadow-md"/> : <div className="grid h-20 w-20 place-items-center rounded-full bg-white/5 text-white/30 ring-1 ring-white/15 shadow-md"><Disc3 size={28}/></div>}
              <div className="min-w-0 flex-1 self-center"><p className="text-[9px] uppercase tracking-[.18em] text-white/35">NOW PLAYING</p><p className="mt-1 truncate text-sm font-semibold text-white/90">{current?.name || 'Nothing playing'}</p><p className="mt-1 truncate text-xs text-white/50">{current?.artists?.map(a => a.name).join(', ') || 'Start playback from search or a playlist'}</p><p className="mt-1 truncate text-[10px] text-white/35">{current?.album?.name || 'Spotify Connect'}</p></div>
            </div>
            <div className="mt-4"><input aria-label="Playback position" type="range" min={0} max={Math.max(total,1)} value={Math.min(progress,total || 0)} onChange={e => setProgress(Number(e.target.value))} onMouseUp={e => void seek(Number((e.target as HTMLInputElement).value))} onTouchEnd={e => void seek(Number((e.target as HTMLInputElement).value))} className="w-full accent-emerald-400" disabled={roomRole === 'participant'}/><div className="flex justify-between text-[9px] tabular-nums text-white/35"><span>{duration(progress)}</span><span>{duration(total)}</span></div></div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <SpotifyButton onClick={toggleShuffle} disabled={roomRole === 'participant'} title={playback?.shuffle_state ? 'Turn shuffle off' : 'Turn shuffle on'} pressed={Boolean(playback?.shuffle_state)}><Shuffle size={16}/></SpotifyButton>
              <SpotifyButton onClick={() => void run('previous', () => api('/me/player/previous','POST'))} disabled={roomRole === 'participant'} title="Previous"><SkipBack size={16}/></SpotifyButton>
              <button type="button" disabled={Boolean(busy) || roomRole === 'participant'} onClick={() => void run('toggle', () => api(playback?.is_playing ? '/me/player/pause' : '/me/player/play','PUT'))} className="grid h-12 w-12 place-items-center rounded-full bg-[#1ed760] text-black disabled:opacity-40">{busy ? <Loader2 size={18} className="animate-spin"/> : playback?.is_playing ? <Pause size={19}/> : <Play size={19} className="ml-0.5"/>}</button>
              <SpotifyButton onClick={() => void run('next', () => api('/me/player/next','POST'))} disabled={roomRole === 'participant'} title="Next"><SkipForward size={16}/></SpotifyButton>
              <SpotifyButton onClick={cycleRepeat} disabled={roomRole === 'participant'} title={'Repeat ' + (playback?.repeat_state || 'off')} pressed={Boolean(playback?.repeat_state && playback.repeat_state !== 'off')}><Repeat size={16}/>{playback?.repeat_state === 'track' ? '1' : ''}</SpotifyButton>
            </div>
            <button type="button" onClick={() => setLyricsOnlyOpen(true)} disabled={!current} className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.045] text-[10px] font-semibold tracking-[.16em] text-white/65 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"><Sparkles size={14}/> LYRICS ONLY</button>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white/75"><span className="flex items-center gap-2" title="Spotify Premium is required for Web API playback control. The mini-player equalizer reflects playback state, not live audio-frequency analysis."><Activity size={14}/> Playback device</span><SpotifyButton onClick={refreshDevices} disabled={Boolean(busy)} title="Refresh devices"><Activity size={13}/> Refresh</SpotifyButton></div>
            <select value={selectedDevice} onChange={e => chooseDevice(e.target.value)} className="eclipse-input mt-3 w-full"><option value="">Active device (automatic)</option>{devices.map(d => <option key={d.id || d.name} value={d.id || ''}>{d.name} · {d.type}{d.is_active ? ' · ACTIVE' : ''}</option>)}</select>
            <p className="mt-2 text-[10px] text-white/40">{devices.length ? (hasActiveDevice ? 'A Spotify Connect device is active.' : 'No active device. Open Spotify on a device, then refresh.') : 'No devices found. Open Spotify on a phone, desktop, or speaker, then refresh.'}</p>
            <div className="mt-4 flex items-center justify-between text-[10px] text-white/45"><span className="flex items-center gap-2">{volume === 0 ? <VolumeX size={14}/> : <Volume2 size={14}/>} Volume</span><b className="text-white/70">{volume}%</b></div>
            <input aria-label="Volume" type="range" min={0} max={100} value={volume} disabled={!hasActiveDevice} onChange={e => changeVolume(Number(e.target.value))} className="mt-2 w-full accent-emerald-400 disabled:opacity-30"/>
            <span className="sr-only" title="Spotify Premium is required for Web API playback control. The mini-player equalizer reflects playback state; Spotify does not expose live audio-frequency data through this player.">Playback details</span>
          </div>
        </div>
      </>}
    </div>
    {authenticated && <div className="grid gap-4 lg:grid-cols-2">
      <div className="command-surface">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/80"><Search size={15}/> Search Spotify</div>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); void search(); }}><input value={query} onChange={e => { setQuery(e.target.value); setSearchedQuery(''); setResults([]); setSearchOffset(0); setSearchTotal(0); }} placeholder="Search tracks or artists…" className="eclipse-input min-w-0 w-full flex-1 sm:w-auto"/><SpotifyButton onClick={() => void search()} disabled={!query.trim() || Boolean(busy)}><Search size={14}/> Search</SpotifyButton></form>
        <div className="mt-3 space-y-2">{results.map(track => <div key={track.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2 sm:flex-nowrap"><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-10 w-10 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[10px] text-white/40">{track.artists?.map(a => a.name).join(', ') || 'Unknown artist'} · {duration(track.duration_ms)}</p></div><SpotifyButton onClick={() => void playTrack(track)} disabled={Boolean(busy) || roomRole === 'participant'} title="Play track"><Play size={13}/></SpotifyButton><SpotifyButton onClick={() => void addToQueue(track)} disabled={Boolean(busy) || roomRole === 'participant'} title="Add to Spotify queue"><ListMusic size={13}/></SpotifyButton><SpotifyButton onClick={() => addToCustomQueue(track)} disabled={customQueue.length >= 30 || roomRole === 'participant'} title="Add to ECLIPSE queue"><ListPlus size={13}/></SpotifyButton></div>)}
          {searchedQuery && results.length === 0 && !busy && !error && <p className="rounded-xl border border-white/5 bg-white/[.025] p-4 text-center text-[10px] text-white/45">No tracks found for “{searchedQuery}”. Try another title or artist.</p>}
          {results.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3"><p className="text-[10px] text-white/40">Showing {searchOffset + 1}–{Math.min(searchOffset + results.length, searchTotal)} of {searchTotal}</p><div className="flex gap-2"><SpotifyButton onClick={() => void search(Math.max(0, searchOffset - 10))} disabled={Boolean(busy) || searchOffset <= 0}>Previous</SpotifyButton><SpotifyButton onClick={() => void search(searchOffset + 10)} disabled={Boolean(busy) || searchOffset + 10 >= searchTotal}>Next</SpotifyButton></div></div>}
        </div>
      </div>
      <div className="command-surface">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/80"><ListMusic size={15}/> Your playlists</div>
        <div className="mt-3 space-y-2">{playlists.map(playlist => <div key={playlist.id} className={selectedPlaylist?.id === playlist.id ? 'flex items-center gap-2 rounded-xl border border-emerald-300/20 bg-emerald-300/[.06] p-2' : 'flex items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2'}><img src={playlist.images?.[0]?.url || ''} alt="" className="h-10 w-10 rounded-lg object-cover"/><button type="button" onClick={() => void openPlaylist(playlist)} disabled={Boolean(busy)} className="min-w-0 flex-1 text-left"><p className="truncate text-[11px] font-semibold text-white/80">{playlist.name}</p><p className="text-[10px] text-white/65">{playlist.items?.total ?? playlist.tracks?.total ?? 0} tracks · Open playlist</p></button><SpotifyButton onClick={() => void playPlaylist(playlist)} disabled={Boolean(busy) || roomRole === 'participant'} title="Play playlist"><Play size={13}/></SpotifyButton></div>)}{playlists.length === 0 && <p className="py-5 text-center text-[10px] text-white/35">No playlists found.</p>}</div>
        {selectedPlaylist && <div className="mt-4 border-t border-white/10 pt-3"><div className="mb-3 flex items-center justify-between gap-2"><p className="truncate text-xs font-semibold text-white/80">{selectedPlaylist.name}</p><span className="text-[9px] text-white/35">{playlistItems.length} loaded</span></div><div className="max-h-72 space-y-2 overflow-y-auto">{playlistItems.map((track, index) => <div key={track.id || track.uri || index} className="flex items-center gap-2 rounded-lg bg-white/[.025] p-2"><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-9 w-9 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[9px] text-white/40">{track.artists?.map(a => a.name).join(', ')}</p></div><SpotifyButton onClick={() => void playTrack(track)} disabled={Boolean(busy) || roomRole === 'participant'} title="Play track"><Play size={12}/></SpotifyButton><SpotifyButton onClick={() => void addToQueue(track)} disabled={Boolean(busy) || roomRole === 'participant'} title="Add to Spotify queue"><ListMusic size={12}/></SpotifyButton><SpotifyButton onClick={() => addToCustomQueue(track)} disabled={customQueue.length >= 30 || roomRole === 'participant'} title="Add to ECLIPSE queue"><ListPlus size={12}/></SpotifyButton></div>)}{playlistItems.length === 0 && <p className="py-4 text-center text-[10px] text-white/35">No playable items were returned. Spotify may only expose full item lists for playlists you own or collaborate on.</p>}</div></div>}
      </div>
    </div>}
    {authenticated && <div className="command-surface spotify-custom-queue">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="flex items-center gap-2 text-xs font-semibold text-white/80"><ListMusic size={15}/> ECLIPSE queue</div><p className="mt-1 text-[10px] text-white/40">A reorderable play sequence saved in this browser. Play starts this ordered list on your selected Spotify device.</p></div><div className="flex gap-2"><SpotifyButton onClick={playCustomQueue} disabled={!customQueue.length || Boolean(busy) || roomRole === 'participant'}><Play size={12}/> Play queue</SpotifyButton><SpotifyButton onClick={()=>setCustomQueue([])} disabled={!customQueue.length || roomRole === 'participant'}>Clear</SpotifyButton></div></div>
      <div className="mt-3 space-y-2">{customQueue.map((track,index)=><div key={track.uri} className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2"><span className="w-5 text-center text-[10px] text-white/35">{index+1}</span><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-9 w-9 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[9px] text-white/40">{track.artists?.map(a=>a.name).join(', ')}</p></div><SpotifyButton onClick={()=>moveCustomQueue(index,-1)} disabled={index===0 || roomRole === 'participant'} title="Move up"><ArrowUp size={12}/></SpotifyButton><SpotifyButton onClick={()=>moveCustomQueue(index,1)} disabled={index===customQueue.length-1 || roomRole === 'participant'} title="Move down"><ArrowDown size={12}/></SpotifyButton><SpotifyButton onClick={()=>removeCustomQueue(index)} disabled={roomRole === 'participant'} title="Remove"><X size={12}/></SpotifyButton></div>)}{!customQueue.length && <p className="py-4 text-center text-[10px] text-white/40">Your ECLIPSE queue is empty. Add tracks from Search or your playlists.</p>}</div>
    </div>}
    {authenticated && <div className="grid gap-4 lg:grid-cols-2 spotify-library-extras">
      <div className="command-surface">
        <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2 text-xs font-semibold text-white/80"><ListMusic size={15}/> Up next</div><SpotifyButton onClick={loadQueue} disabled={Boolean(busy)} title="Refresh queue"><Activity size={13}/> Refresh</SpotifyButton></div>
        <div className="mt-3 space-y-2">{queue.map((track,index)=><div key={track.uri || track.id || index} className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2"><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-9 w-9 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[9px] text-white/40">{track.artists?.map(a=>a.name).join(', ')}</p></div><span className="text-[9px] text-white/30">#{index+1}</span></div>)}{!queue.length && <p className="py-4 text-center text-[10px] text-white/40">Spotify has not returned any upcoming tracks. Add tracks from Search or a playlist.</p>}</div>
      </div>
      <div className="command-surface">
        <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-xs font-semibold text-white/80"><Activity size={15}/> Listening insights</div><select aria-label="Analytics period" value={insightRange} onChange={event=>setInsightRange(event.target.value as 'short_term'|'medium_term'|'long_term')} className="eclipse-input !min-h-8 !w-auto !py-1 text-[10px]"><option value="short_term">Last 4 weeks</option><option value="medium_term">Last 6 months</option><option value="long_term">All time (approx.)</option></select></div>
        <div className="mt-3 grid grid-cols-3 gap-2"><div className="rounded-xl bg-white/[.035] p-3"><p className="text-[9px] uppercase tracking-widest text-white/40">Top tracks</p><p className="mt-1 text-xl font-semibold text-white/85">{topTracks.length}</p></div><div className="rounded-xl bg-white/[.035] p-3"><p className="text-[9px] uppercase tracking-widest text-white/40">Top artists</p><p className="mt-1 text-xl font-semibold text-white/85">{topArtists.length}</p></div><div className="rounded-xl bg-white/[.035] p-3"><p className="text-[9px] uppercase tracking-widest text-white/40">Recent plays · 7d</p><p className="mt-1 text-xl font-semibold text-white/85">{recentPlayCount}</p></div></div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2"><div><p className="mb-2 text-[9px] uppercase tracking-widest text-white/40">Your top tracks</p>{topTracks.slice(0,5).map((track,index)=><div key={track.uri} className="mb-2 flex items-center gap-2"><span className="w-4 text-[9px] text-white/30">{index+1}</span><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-8 w-8 rounded-md object-cover"/><div className="min-w-0"><p className="truncate text-[10px] text-white/80">{track.name}</p><p className="truncate text-[9px] text-white/40">{track.artists?.map(a=>a.name).join(', ')}</p></div></div>)}{!topTracks.length && <p className="text-[10px] text-white/40">No top tracks returned. Reconnect Spotify once if you have not approved the new top-items permission.</p>}</div><div><p className="mb-2 text-[9px] uppercase tracking-widest text-white/40">Your top artists</p>{topArtists.slice(0,5).map((artist,index)=><div key={artist.id} className="mb-2 flex items-center gap-2"><span className="w-4 text-[9px] text-white/30">{index+1}</span><img src={artist.images?.[2]?.url || artist.images?.[0]?.url || ''} alt="" className="h-8 w-8 rounded-full object-cover"/><div className="min-w-0"><p className="truncate text-[10px] text-white/80">{artist.name}</p><p className="truncate text-[9px] text-white/40">{artist.genres?.slice(0,2).join(' · ') || 'Artist'}</p></div></div>)}{!topArtists.length && <p className="text-[10px] text-white/40">No top artists returned. Reconnect Spotify once if you have not approved the new top-items permission.</p>}</div></div>
        <p className="mt-2 text-[9px] text-white/30">Based on Spotify's ranked top items and the latest 50 recently played events; the 7-day count is not a complete listening-time or lifetime play-count report.</p>
      </div>
      <div className="command-surface">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/80"><Activity size={15}/> Recently played</div>
        <div className="mt-3 space-y-2">{recentTracks.map((track,index)=><div key={track.uri || track.id || index} className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[.025] p-2"><img src={track.album?.images?.[2]?.url || track.album?.images?.[0]?.url || ''} alt="" className="h-9 w-9 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] font-semibold text-white/80">{track.name}</p><p className="truncate text-[9px] text-white/40">{track.artists?.map(a=>a.name).join(', ')}</p></div><SpotifyButton onClick={()=>void playTrack(track)} disabled={Boolean(busy) || roomRole === 'participant'} title="Play again"><Play size={12}/></SpotifyButton></div>)}{!recentTracks.length && <p className="py-4 text-center text-[10px] text-white/40">No recent tracks returned. If you just added history access, disconnect and reconnect Spotify once to approve the new permission.</p>}</div>
      </div>
    </div>}
          </details>
        </div>
      </div>
    </div>
    {lyricsOnlyOpen && <LyricsOnly track={current || null} progressMs={progress} isPlaying={Boolean(playback?.is_playing)} artworkColor={artworkColor} onClose={() => setLyricsOnlyOpen(false)}/>}
  </section>;
  const portalRoot = isNocturneOpen ? document.querySelector('.ec-dashboard') : null;
  return isNocturneOpen && portalRoot ? createPortal(player, portalRoot) : player;
}
