import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Headphones, Link2, LogOut, Radio, Users, X } from 'lucide-react';
import { getDashboardSessionHeaders, setDashboardSession } from '@/lib/dashboardSession';

type RoomTrack = { id?: string; uri: string; name: string; artists: string[]; album: string; image: string; duration_ms: number };
type RoomState = { track: RoomTrack | null; is_playing: boolean; progress_ms: number; duration_ms: number; queue: RoomTrack[]; version: number; updated_at: string };
type RoomMember = { name: string; is_host: boolean; joined_at?: string };
type Room = { id: string; name: string; host_name: string; is_host: boolean; state: RoomState; expires_at: string; members: RoomMember[] };
type SpotifyTrack = { id?: string; uri: string; name: string; artists?: Array<{ name: string }>; album?: { name?: string; images?: Array<{ url: string }> }; duration_ms: number };
type Props = {
  authenticated: boolean;
  spotifyName: string;
  playback: { is_playing: boolean; progress_ms: number; item?: SpotifyTrack | null } | null;
  progress: number;
  queue: SpotifyTrack[];
  onApplyRemoteState: (state: RoomState) => Promise<void>;
  onRoleChange: (role: 'host' | 'participant' | null) => void;
};

function csrfCookie() {
  const item = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('eclipse_dashboard_csrf='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice('eclipse_dashboard_csrf='.length)); } catch { return ''; }
}

async function roomRequest(path: string, method = 'GET', body?: unknown) {
  const csrf = csrfCookie();
  const response = await fetch(path, {
    method, credentials: 'include', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...getDashboardSessionHeaders(method), ...(csrf && method !== 'GET' ? { 'X-ECLIPSE-CSRF-TOKEN': csrf } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || 'Listening Room request failed (' + response.status + ').'));
  return payload;
}

function toRoomTrack(track: SpotifyTrack | null | undefined): RoomTrack | null {
  if (!track?.uri) return null;
  return {
    id: track.id, uri: track.uri, name: track.name,
    artists: (track.artists || []).map(item => item.name),
    album: track.album?.name || '', image: track.album?.images?.[0]?.url || '',
    duration_ms: track.duration_ms || 0,
  };
}

export default function SpotifyListeningRoom({ authenticated, spotifyName, playback, progress, queue, onApplyRemoteState, onRoleChange }: Props) {
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [roomName, setRoomName] = useState('ECLIPSE Listening Room');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [needsDashboardLogin, setNeedsDashboardLogin] = useState(false);
  const [dashboardPasskey, setDashboardPasskey] = useState('');
  const roomRef = useRef<Room | null>(null);
  const playbackRef = useRef({ playback, progress, queue, spotifyName });
  const onApplyRemoteStateRef = useRef(onApplyRemoteState);
  const pollingRef = useRef(false);
  const joinedFromLinkRef = useRef('');

  useEffect(() => { roomRef.current = room; onRoleChange(room ? (room.is_host ? 'host' : 'participant') : null); }, [room, onRoleChange]);
  useEffect(() => { playbackRef.current = { playback, progress, queue, spotifyName }; }, [playback, progress, queue, spotifyName]);
  useEffect(() => { onApplyRemoteStateRef.current = onApplyRemoteState; }, [onApplyRemoteState]);

  const updateRoom = useCallback((payload: { room?: Room }) => {
    if (payload.room) { setRoom(payload.room); setRoomCode(payload.room.id); }
  }, []);

  const joinRoom = useCallback(async (id: string) => {
    const cleanId = id.trim();
    if (!cleanId) throw new Error('Paste a valid listening room link or code.');
    const payload = await roomRequest('/api/spotify/rooms/' + encodeURIComponent(cleanId) + '/join', 'POST', { display_name: spotifyName });
    updateRoom(payload);
    setError('');
    setNotice('Joined ' + (payload.room?.name || 'the listening room') + '.');
  }, [spotifyName, updateRoom]);

  useEffect(() => {
    if (!authenticated) return;
    const id = new URLSearchParams(window.location.search).get('spotifyRoom') || '';
    if (!id || joinedFromLinkRef.current === id || roomRef.current) return;
    joinedFromLinkRef.current = id;
    void joinRoom(id).catch(err => setError(err instanceof Error ? err.message : 'Could not join the listening room.'));
  }, [authenticated, joinRoom]);

  const createRoom = async () => {
    setBusy('create'); setError(''); setNotice('');
    try {
      const current = playbackRef.current;
      const track = toRoomTrack(current.playback?.item || null);
      const payload = await roomRequest('/api/spotify/rooms', 'POST', {
        name: roomName, display_name: current.spotifyName,
        state: { track, is_playing: Boolean(current.playback?.is_playing), progress_ms: current.progress, duration_ms: track?.duration_ms || 0, queue: current.queue.map(item => toRoomTrack(item)).filter(Boolean) },
      });
      updateRoom(payload);
      setNotice('Listening room created. Share the invite link with your friends.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not create a listening room.';
      if (/dashboard login required/i.test(message)) setNeedsDashboardLogin(true);
      setError(message);
    }
    finally { setBusy(''); }
  };

  const loginDashboardAccount = async () => {
    setBusy('dashboard-login'); setError(''); setNotice('');
    try {
      if (!dashboardPasskey.trim()) throw new Error('Enter your ECLIPSE dashboard passkey.');
      const response = await fetch('/api/access/login', {
        method: 'POST', credentials: 'include', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: dashboardPasskey.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.sessionToken) throw new Error(String(payload.error || 'Dashboard account sign-in failed.'));
      setDashboardSession(String(payload.sessionToken), String(payload.csrfToken || ''));
      setDashboardPasskey('');
      setNeedsDashboardLogin(false);
      setNotice('Dashboard account connected. You can now create or join a room.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dashboard account sign-in failed.');
    } finally { setBusy(''); }
  };

  const joinFromInput = async () => {
    setBusy('join'); setError(''); setNotice('');
    try {
      const id = roomCode.includes('spotifyRoom=')
        ? new URL(roomCode, window.location.origin).searchParams.get('spotifyRoom') || ''
        : roomCode;
      await joinRoom(id);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not join the listening room.'); }
    finally { setBusy(''); }
  };

  const leaveRoom = async () => {
    const active = roomRef.current;
    if (!active) return;
    setBusy('leave'); setError(''); setNotice('');
    try {
      await roomRequest('/api/spotify/rooms/' + encodeURIComponent(active.id) + '/leave', 'POST', {});
      setRoom(null); setRoomCode('');
      setNotice(active.is_host ? 'Listening room ended.' : 'You left the listening room.');
      const url = new URL(window.location.href);
      url.searchParams.delete('spotifyRoom');
      window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not leave the listening room.'); }
    finally { setBusy(''); }
  };

  const inviteLink = room ? window.location.origin + window.location.pathname + '?spotifyRoom=' + encodeURIComponent(room.id) : '';
  const copyInvite = async () => {
    if (!inviteLink) return;
    try { await navigator.clipboard.writeText(inviteLink); setNotice('Invite link copied.'); }
    catch { window.prompt('Copy this listening room invite link:', inviteLink); }
  };

  useEffect(() => {
    if (!room || !authenticated) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled || pollingRef.current) return;
      pollingRef.current = true;
      try {
        const active = roomRef.current;
        if (!active) return;
        if (active.is_host) {
          const current = playbackRef.current;
          const track = toRoomTrack(current.playback?.item || null);
          const payload = await roomRequest('/api/spotify/rooms/' + encodeURIComponent(active.id) + '/state', 'PUT', {
            state: { track, is_playing: Boolean(current.playback?.is_playing), progress_ms: current.progress, duration_ms: track?.duration_ms || 0, queue: current.queue.map(item => toRoomTrack(item)).filter(Boolean) },
          });
          if (!cancelled) updateRoom(payload);
        } else {
          const payload = await roomRequest('/api/spotify/rooms/' + encodeURIComponent(active.id));
          if (!cancelled && payload.room) { updateRoom(payload); await onApplyRemoteStateRef.current(payload.room.state || {}); }
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Listening room sync failed.');
      } finally { pollingRef.current = false; }
    };
    void tick();
    const timer = window.setInterval(() => { void tick(); }, 2500);
    const heartbeat = window.setInterval(() => {
      const active = roomRef.current;
      if (active) void roomRequest('/api/spotify/rooms/' + encodeURIComponent(active.id) + '/heartbeat', 'POST', {}).catch(() => {});
    }, 10000);
    return () => { cancelled = true; window.clearInterval(timer); window.clearInterval(heartbeat); };
  }, [room?.id, room?.is_host, authenticated, updateRoom]);

  if (!authenticated) return null;

  return <section className="command-surface mt-4 border border-emerald-300/15 bg-black/25">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-200"><Headphones size={17}/></span>
        <div><p className="text-[9px] uppercase tracking-[.2em] text-white/40">LISTEN TOGETHER</p><h3 className="mt-0.5 text-sm font-semibold text-white/85">Spotify Listening Room</h3></div>
      </div>
      {room && <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1 text-[9px] tracking-widest text-emerald-200">{room.is_host ? 'HOST' : 'JOINED'}</span>}
    </div>

    {needsDashboardLogin && <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[.05] p-3">
      <p className="text-xs font-semibold text-white/85">ECLIPSE dashboard sign-in required</p>
      <p className="mt-1 text-[10px] leading-relaxed text-white/45">Spotify is connected, but Listening Rooms also need your individual ECLIPSE dashboard account. Enter the passkey you created when setting up your dashboard account. Your shared Dashboard API key is not a substitute.</p>
      <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={event => { event.preventDefault(); void loginDashboardAccount(); }}>
        <input type="password" autoComplete="current-password" value={dashboardPasskey} onChange={event => setDashboardPasskey(event.target.value)} placeholder="ECLIPSE dashboard passkey" className="eclipse-input min-w-0 flex-1" aria-label="ECLIPSE dashboard passkey"/>
        <button type="submit" disabled={busy === 'dashboard-login' || !dashboardPasskey.trim()} className="inline-flex min-h-10 items-center justify-center rounded-xl bg-white/[.1] px-3 text-xs font-semibold text-white/85 disabled:opacity-40">{busy === 'dashboard-login' ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>}
    {!room ? <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr]">
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-3">
        <p className="text-xs font-semibold text-white/80">Start a room</p>
        <p className="mt-1 text-[10px] leading-relaxed text-white/40">Create a private room and invite friends with a link. You control shared playback.</p>
        <input value={roomName} onChange={event => setRoomName(event.target.value)} maxLength={80} className="eclipse-input mt-3 w-full" aria-label="Listening room name"/>
        <button type="button" onClick={() => void createRoom()} disabled={Boolean(busy)} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1ed760] px-3 text-xs font-bold text-black disabled:opacity-50"><Radio size={14}/>{busy === 'create' ? 'Creating…' : 'Create room'}</button>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-3">
        <p className="text-xs font-semibold text-white/80">Join a room</p>
        <p className="mt-1 text-[10px] leading-relaxed text-white/40">Paste the invite link or room code shared by the host.</p>
        <input value={roomCode} onChange={event => setRoomCode(event.target.value)} placeholder="Paste invite link or room code" className="eclipse-input mt-3 w-full" aria-label="Listening room invite"/>
        <button type="button" onClick={() => void joinFromInput()} disabled={Boolean(busy) || !roomCode.trim()} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[.06] px-3 text-xs font-semibold text-white/80 disabled:opacity-40"><Link2 size={14}/>{busy === 'join' ? 'Joining…' : 'Join room'}</button>
      </div>
    </div> : <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[.025] p-3">
        <div className="min-w-0"><p className="truncate text-xs font-semibold text-white/85">{room.name}</p><p className="mt-1 text-[10px] text-white/40">Hosted by {room.host_name} · {room.members.length} online</p></div>
        <div className="flex flex-wrap gap-2">
          {room.is_host && <button type="button" onClick={() => void copyInvite()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[.06] px-3 text-[10px] font-semibold text-white/75"><Copy size={13}/> Copy invite</button>}
          <button type="button" onClick={() => void leaveRoom()} disabled={Boolean(busy)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[.06] px-3 text-[10px] font-semibold text-white/55 disabled:opacity-40">{room.is_host ? <X size={13}/> : <LogOut size={13}/>} {room.is_host ? 'End room' : 'Leave'}</button>
        </div>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr]">
        <div className="rounded-xl border border-white/10 bg-white/[.02] p-3">
          <p className="flex items-center gap-2 text-[10px] font-semibold text-white/65"><Users size={13}/> Participants</p>
          <div className="mt-2 space-y-2">{room.members.map((member, index) => <div key={member.name + index} className="flex items-center justify-between gap-2 text-[10px]"><span className="truncate text-white/70">{member.name}{member.is_host ? ' · Host' : ''}</span><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/></div>)}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.02] p-3">
          <p className="text-[10px] font-semibold text-white/65">Shared queue</p>
          <div className="mt-2 max-h-44 space-y-2 overflow-y-auto">{(room.state?.queue || []).map((track, index) => <div key={track.uri} className="flex items-center gap-2"><img src={track.image || ''} alt="" className="h-7 w-7 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-[10px] text-white/75">{index + 1}. {track.name}</p><p className="truncate text-[9px] text-white/35">{track.artists.join(', ')}</p></div></div>)}{!room.state?.queue?.length && <p className="text-[10px] text-white/35">The host's ECLIPSE queue will appear here.</p>}</div>
        </div>
      </div>
      <p className="mt-3 text-[10px] leading-relaxed text-white/40">{room.is_host ? 'You are hosting. Use the Spotify controls above; track changes and playback progress are shared with the room.' : 'You are following the host. Keep Spotify open on an active device; your own Spotify account plays the same track and follows the host’s position.'}</p>
    </>}

    {(error || notice) && <p role={error ? 'alert' : 'status'} className={'mt-3 text-[10px] ' + (error ? 'text-rose-300' : 'text-emerald-200/80')}>{error || notice}</p>}
    <p className="mt-2 text-[9px] leading-relaxed text-white/25">Each person needs their own Spotify connection and an active device. ECLIPSE does not transmit or rebroadcast audio. Rooms expire after inactivity.</p>
  </section>;
}
