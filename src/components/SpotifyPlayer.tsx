import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronUp, ChevronDown, Copy, Disc3, Heart, ListPlus, Loader2, LogOut, Pause, Play, Plus, RefreshCw, Search, SkipBack, SkipForward, Repeat, Shuffle, Trash2, Volume2, Minimize2, RotateCcw, RotateCw } from 'lucide-react';
import LyricsOnly from './LyricsOnly';
import { createPortal } from 'react-dom';

type SpotifyToken = { access_token: string; refresh_token?: string; expires_at: number };
type SpotifyDevice = { id: string | null; name: string; type: string; is_active: boolean; volume_percent: number | null };
type SpotifyTrack = { id: string; uri: string; name: string; artists: Array<{ name: string }>; album: { id?: string; name: string; images?: Array<{ url: string }> }; duration_ms: number };
type SpotifyPlaylist = { id: string; uri: string; name: string; images?: Array<{ url: string }>; items?: { total: number }; tracks?: { total: number }; owner?: { display_name: string } };
type SpotifyPlaylistEntry = { item?: SpotifyTrack | null; track?: SpotifyTrack | null; is_local?: boolean };
type SpotifyRecentEntry = { track?: SpotifyTrack | null; played_at?: string };
type SpotifyArtist = { id: string; name: string; images?: Array<{ url: string }>; genres?: string[]; popularity?: number };
type SpotifyProfile = { display_name?: string; country?: string; images?: Array<{ url: string }> };
type Playback = { is_playing: boolean; progress_ms: number; item?: SpotifyTrack | null; device?: SpotifyDevice | null; shuffle_state?: boolean; repeat_state?: string };

const CLIENT_KEY = 'eclipse_spotify_client_id';
const TOKEN_KEY = 'eclipse_spotify_token';
const CUSTOM_QUEUE_KEY = 'eclipse_spotify_custom_queue_v1';
const SCOPES = ['user-read-private','user-read-email','user-read-playback-state','user-modify-playback-state','user-read-currently-playing','playlist-read-private','playlist-read-collaborative','user-read-recently-played','user-top-read','user-library-modify'];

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

function readCustomQueue(): SpotifyTrack[] { try { const value = JSON.parse(localStorage.getItem(CUSTOM_QUEUE_KEY) || '[]'); return Array.isArray(value) ? value.filter((item: SpotifyTrack) => item?.uri).slice(0, 30) : []; } catch { return []; } }
function duration(ms = 0) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function SpotifyButton({ children, onClick, disabled = false, title, pressed }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; title?: string; pressed?: boolean }) {
  return <button type="button" title={title} aria-pressed={pressed} disabled={disabled} onClick={onClick} className={'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ' + (pressed ? 'border-emerald-400/40 bg-emerald-400/10 text-[#1ed760]' : 'border-white/10 bg-white/[.055] text-white/75 hover:bg-white/10')}>{children}</button>;
}

export default function SpotifyPlayer() {
  const [isNocturneOpen, setIsNocturneOpen] = useState(false);
  const [overlayHost, setOverlayHost] = useState<HTMLElement | null>(null);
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
  const [profile, setProfile] = useState<SpotifyProfile | null>(null);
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
  const [scrub, setScrub] = useState<number | null>(null);
  const progressRef = useRef(0);
  const playerPollInFlightRef = useRef(false);
  const [volume, setVolumeValue] = useState(50);
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null);
  const [roomRole, setRoomRole] = useState<'host' | 'participant' | null>(null);
  const [redirectCopied, setRedirectCopied] = useState(false);

  // Spotify requires an exact redirect URI. Keep OAuth on the dashboard route,
  // even if the player is opened from another dashboard URL.
  const redirectUri = useMemo(() => window.location.origin + '/dashboard', []);

  useEffect(() => { setOverlayHost(document.querySelector('.ec-dashboard')); }, []);

  useEffect(() => {
    if (!isNocturneOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsNocturneOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKeyDown); };
  }, [isNocturneOpen]);

  useEffect(() => {
    const openNocturne = () => setIsNocturneOpen(true);
    window.addEventListener('eclipse:open-nocturne', openNocturne);
    return () => window.removeEventListener('eclipse:open-nocturne', openNocturne);
  }, []);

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
  useEffect(() => { localStorage.setItem(CUSTOM_QUEUE_KEY, JSON.stringify(customQueue)); }, [customQueue]);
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
      const params = new URLSearchParams({ q: term, type: 'track', limit: '10', offset: String(offset), market: profile?.country || 'PH' });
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
  const moveCustomQueue = (index: number, direction: -1 | 1) => {
    if (roomRole === 'participant') return;
    setCustomQueue(items => { const next = [...items]; const target = index + direction; if (target < 0 || target >= next.length) return items; [next[index], next[target]] = [next[target], next[index]]; return next; });
  };
  const removeCustomQueue = (index: number) => { if (roomRole === 'participant') return; setCustomQueue(items => items.filter((_, i) => i !== index)); };
  const playCustomQueue = () => { if (!customQueue.length) return; void run('custom-queue', () => api('/me/player/play' + (selectedDevice ? '?device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT', { uris: customQueue.map(track => track.uri) })); };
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
  const changeVolume = (value: number) => { setVolumeDraft(null); setVolumeValue(value); void run('volume', () => api('/me/player/volume?volume_percent=' + value + (selectedDevice ? '&device_id=' + encodeURIComponent(selectedDevice) : ''), 'PUT')); };
  const refreshDevices = () => run('devices', async () => { const data = await api('/me/player/devices'); setDevices(data?.devices || []); const active = data?.devices?.find((device: SpotifyDevice) => device.is_active); if (active?.id) { setSelectedDevice(active.id); setVolumeValue(active.volume_percent ?? 50); } });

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

  const player = <section className="spotify-dock" style={playerStyle}>
    <button
      type="button"
      className="spotify-now-pill"
      onClick={() => setIsNocturneOpen(true)}
      aria-label="Open Nocturne"
      title="Open Nocturne"
    >
      <span className="spotify-now-pill-title">{current?.name || (authenticated ? 'Nothing playing' : 'Connect Spotify')}</span>
      {authenticated && <span className="spotify-now-pill-artist">{artistLabel || 'Spotify'}</span>}
      {authenticated && total > 0 && <span className="spotify-now-pill-duration">{duration(total)}</span>}
    </button>

  </section>;
  const overlay = overlayHost && isNocturneOpen ? createPortal(
    <div className="spotify-nocturne-fullscreen">
    <div className="spotify-expanded is-open" aria-hidden={false}>
      <div className="spotify-expanded-inner">
        {image && <img key={trackKey + '-backdrop'} className="spotify-expanded-backdrop" src={image} alt=""/>}
        <div className="spotify-expanded-content">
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
                <span className="nocturne-now-copy"><strong>{current?.name || 'Nothing playing'}</strong><small>{artistLabel || 'Spotify'}</small></span>
                <span className="nocturne-now-duration">{duration(progress)} / {duration(total)}</span>
              </div>
              <button type="button" className="spotify-nocturne-action spotify-nocturne-exit" onClick={() => setIsNocturneOpen(false)} aria-label="Close Nocturne"><Minimize2 size={16}/><span>Close</span></button>
            </div>
          </div>

          <div className="nocturne-main-grid" data-mood={nocturneMood} data-sync={moodSync ? 'on' : 'off'} data-connected={authenticated ? 'true' : 'false'}>
            <section className="nocturne-player-panel">
              <div className="nocturne-track-layout">
                <div className="nocturne-cover">
                  {image ? <img key={trackKey + '-nocturne-cover'} src={image} alt={current?.album?.name || 'Album artwork'} onError={handleArtworkError}/> : <div className="nocturne-cover-empty"><Disc3 size={52}/></div>}
                </div>
                <div className="nocturne-track-info">
                  <div className="nocturne-track-meta"><span className="nocturne-mood-tag"><i/>{nocturneMood === 'energised' ? 'Energised' : nocturneMood === 'nostalgic' ? 'Nostalgic' : 'Melancholy'}</span><button type="button" className="nocturne-sync" onClick={() => setMoodSync(value => !value)} aria-pressed={moodSync}><span>Mood sync</span><i className={moodSync ? 'is-on' : ''}/></button></div>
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
                    <button type="button" onClick={() => { if (current) addToCustomQueue(current); }} disabled={!current || roomRole === 'participant'} aria-label="Add track to ECLIPSE queue" title="Add to ECLIPSE queue"><Plus size={14}/></button>
                    <button type="button" onClick={() => { if (current?.uri) void navigator.clipboard?.writeText(current.uri).then(() => setNotice('Spotify track URI copied.')).catch(() => setError('Could not copy the Spotify track URI.')); }} aria-label="Copy track URI" title="Copy Spotify track URI"><Copy size={14}/></button>
                  </div>
                </div>
              </div>

              {authenticated && <>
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
                  <input aria-label="Volume" type="range" min={0} max={100} value={volumeDraft ?? volume} disabled={!hasActiveDevice} onChange={e => setVolumeDraft(Number(e.target.value))} onPointerUp={e => { if (volumeDraft !== null) changeVolume(Number((e.target as HTMLInputElement).value)); }} onKeyUp={e => { if (volumeDraft !== null) changeVolume(Number((e.target as HTMLInputElement).value)); }}/>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <select aria-label="Playback device" value={selectedDevice} onChange={e => chooseDevice(e.target.value)} disabled={!devices.length || Boolean(busy)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none">
                  {!devices.length && <option value="">No devices found</option>}
                  {devices.map(device => <option key={device.id || device.name} value={device.id || ''} disabled={!device.id}>{device.name}{device.is_active ? ' (active)' : ''}</option>)}
                </select>
                <SpotifyButton onClick={() => void refreshDevices()} disabled={Boolean(busy)} title="Refresh devices"><RefreshCw size={13}/></SpotifyButton>
              </div>
              </>}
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
                </div> : nocturneSection === 'library' ? <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
                  <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void search(0); }}>
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search tracks" aria-label="Search Spotify tracks" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none placeholder:text-white/35"/>
                    <SpotifyButton onClick={() => void search(0)} disabled={!query.trim() || Boolean(busy) || !authenticated}><Search size={13}/></SpotifyButton>
                  </form>
                  {results.length > 0 && <div className="flex min-h-0 flex-col gap-2 overflow-auto">
                    <p className="text-[10px] uppercase tracking-widest text-white/45">Results for “{searchedQuery}” · {searchTotal}</p>
                    {results.map(track => <div key={track.uri} className="nocturne-queue-item"><img src={track.album?.images?.[0]?.url || ''} alt=""/><div><strong>{track.name}</strong><small>{track.artists?.map(a => a.name).join(', ')}</small></div><button type="button" onClick={() => void playTrack(track)} aria-label="Play track"><Play size={13}/></button><button type="button" onClick={() => void addToQueue(track)} aria-label="Add to Spotify queue"><ListPlus size={13}/></button><button type="button" onClick={() => addToCustomQueue(track)} aria-label="Add to ECLIPSE queue"><Plus size={13}/></button></div>)}
                    <div className="flex justify-between"><SpotifyButton onClick={() => void search(Math.max(0, searchOffset - 10))} disabled={searchOffset === 0 || Boolean(busy)}>Previous</SpotifyButton><SpotifyButton onClick={() => void search(searchOffset + 10)} disabled={searchOffset + 10 >= searchTotal || Boolean(busy)}>Next</SpotifyButton></div>
                  </div>}
                  {selectedPlaylist ? <div className="flex min-h-0 flex-col gap-2 overflow-auto"><div className="flex items-center justify-between"><strong className="truncate text-xs text-white">{selectedPlaylist.name}</strong><SpotifyButton onClick={() => { setSelectedPlaylist(null); setPlaylistItems([]); }}>Back</SpotifyButton></div>{playlistItems.map((track, index) => <div className="nocturne-queue-item" key={track.uri + index}><img src={track.album?.images?.[0]?.url || ''} alt=""/><div><strong>{track.name}</strong><small>{track.artists?.map(a => a.name).join(', ')}</small></div><button type="button" onClick={() => void playTrack(track)} aria-label="Play track"><Play size={13}/></button><button type="button" onClick={() => addToCustomQueue(track)} aria-label="Add to ECLIPSE queue"><Plus size={13}/></button></div>)}</div> : <div className="nocturne-queue-panel"><div className="nocturne-queue-heading"><span>YOUR PLAYLISTS</span><small>{playlists.length} LOADED</small></div>{playlists.map(playlist => <button type="button" className="nocturne-queue-item" key={playlist.id} onClick={() => void openPlaylist(playlist)} disabled={Boolean(busy)}><img src={playlist.images?.[0]?.url || ''} alt=""/><div><strong>{playlist.name}</strong><small>{playlist.items?.total ?? playlist.tracks?.total ?? 0} tracks</small></div><ChevronDown size={13}/></button>)}{!playlists.length && <p className="nocturne-queue-empty">Connect Spotify or refresh your library to load playlists.</p>}</div>}
                </div> : nocturneSection === 'radio' ? <div className="nocturne-queue-panel">
                  <div className="flex items-center justify-between"><span className="nocturne-queue-heading">TOP TRACKS</span><select aria-label="Time range" value={insightRange} onChange={e => setInsightRange(e.target.value as 'short_term' | 'medium_term' | 'long_term')}><option value="short_term">4 weeks</option><option value="medium_term">6 months</option><option value="long_term">All time</option></select></div>
                  {topTracks.slice(0,6).map(track => <button type="button" className="nocturne-queue-item" key={track.uri} onClick={() => void playTrack(track)} disabled={Boolean(busy) || roomRole === 'participant'}><img src={track.album?.images?.[0]?.url || ''} alt=""/><div><strong>{track.name}</strong><small>{track.artists?.map(artist => artist.name).join(', ')}</small></div><Play size={13}/></button>)}
                  {!topTracks.length && <p className="nocturne-queue-empty">Your top tracks will appear after you listen for a while.</p>}
                  <div className="nocturne-queue-heading">TOP ARTISTS</div><div className="flex flex-wrap gap-2">{topArtists.slice(0,8).map(artist => <span key={artist.id} className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1 text-[11px] text-white/75">{artist.name}</span>)}</div>
                  <div className="nocturne-queue-heading">RECENTLY PLAYED · {recentPlayCount} IN 7 DAYS</div>
                  {recentTracks.slice(0,12).map((track,index) => <button type="button" className="nocturne-queue-item" key={track.uri || track.id || index} onClick={() => void playTrack(track)} disabled={Boolean(busy) || roomRole === 'participant'}><img src={track.album?.images?.[0]?.url || ''} alt=""/><div><strong>{track.name}</strong><small>{track.artists?.map(artist => artist.name).join(', ')}</small></div><Play size={13}/></button>)}
                  {!recentTracks.length && <p className="nocturne-queue-empty">Your recent listening history will appear here.</p>}
                </div> : nocturnePanelTab === 'lyrics' ? (authenticated ? (authenticated ? <LyricsOnly track={current || null} progressMs={progress} isPlaying={Boolean(playback?.is_playing)} artworkColor={artworkColor} onClose={() => setNocturnePanelTab('queue')} compact/> : <p className="nocturne-lyrics-empty">Connect Spotify to see lyrics synced with your music.</p>) : <p className="nocturne-lyrics-empty">Connect Spotify to see lyrics synced with your music.</p>) : nocturnePanelTab === 'queue' ? <div className="nocturne-queue-panel">
                  <div className="nocturne-queue-heading"><span>UP NEXT</span><small>{queue.length} TRACKS</small></div>
                  {queue.map((track, index) => <div className="nocturne-queue-item" key={track.uri || track.id || index}>
                    <img src={track.album?.images?.find(item => item?.url)?.url || ''} alt=""/>
                    <div><strong>{track.name}</strong><small>{track.artists?.map(artist => artist.name).join(', ')}</small></div>
                    <span>{duration(track.duration_ms)}</span>
                  </div>)}
                  {!queue.length && <p className="nocturne-queue-empty">Your Spotify queue is empty.</p>}
                  <div className="flex items-center justify-between pt-2"><span className="nocturne-queue-heading">ECLIPSE QUEUE · {customQueue.length}</span>{customQueue.length > 0 && <SpotifyButton onClick={playCustomQueue} disabled={Boolean(busy) || roomRole === 'participant'}><Play size={13}/>Play all</SpotifyButton>}</div>
                  {customQueue.map((track,index) => <div className="nocturne-queue-item" key={track.uri + index}><img src={track.album?.images?.[0]?.url || ''} alt=""/><div><strong>{track.name}</strong><small>{track.artists?.map(a => a.name).join(', ')}</small></div><button type="button" onClick={() => moveCustomQueue(index,-1)} aria-label="Move up" disabled={roomRole === 'participant'}><ChevronUp size={13}/></button><button type="button" onClick={() => moveCustomQueue(index,1)} aria-label="Move down" disabled={roomRole === 'participant'}><ChevronDown size={13}/></button><button type="button" onClick={() => removeCustomQueue(index)} aria-label="Remove from queue" disabled={roomRole === 'participant'}><Trash2 size={13}/></button></div>)}
                  {!customQueue.length && <p className="nocturne-queue-empty">Add tracks from Library or Radio to build your ECLIPSE queue.</p>}
                </div> : <div className="nocturne-credits-panel">
                  <span>NOW PLAYING</span><h3>{current?.name || 'No track selected'}</h3>
                  <p>{artistLabel || 'Unknown artist'}</p>
                  <dl><dt>ALBUM</dt><dd>{current?.album?.name || '—'}</dd><dt>DURATION</dt><dd>{duration(total)}</dd><dt>PLAYBACK</dt><dd>{playback?.is_playing ? 'Playing' : 'Paused'}</dd><dt>DEVICE</dt><dd>{playback?.device?.name || 'Spotify device'}</dd><dt>ACCOUNT</dt><dd>{profile?.display_name || '—'}</dd></dl>
                  {authenticated && <SpotifyButton onClick={disconnect}><LogOut size={13}/>Disconnect Spotify</SpotifyButton>}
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

        </div>
      </div>
    </div>
    </div>,
    overlayHost
  ) : null;
  return <>{player}{overlay}</>;
}
