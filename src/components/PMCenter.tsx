import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, RefreshCw, Send, Users, Swords, Square } from 'lucide-react';

type Group = { thread_id: string; name: string; participant_count?: number };
type Member = { user_id: string; name: string; resolved?: boolean };
type Battle = { recipient_id: string; recipient_name: string; status: string; turns: number; max_turns: number; stop_reason?: string | null };
type PmDiagnostics = { listener?: string; last_event_at?: string | null; last_sender_id?: string | null; last_stage?: string; last_error?: string | null; last_error_code?: string | null; last_error_at?: string | null; last_message_id?: string | null; last_reaction_at?: string | null; last_processing_delay_ms?: number | null; last_typing_started_at?: string | null; last_typing_stopped_at?: string | null; active_battles?: number };
type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
};

export default function PMCenter({ request }: Props) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [groupId, setGroupId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [message, setMessage] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'single' | 'battle'>('single');
  const [openingMessage, setOpeningMessage] = useState('uy, ikaw na naman 😭');
  const [battleConfirmed, setBattleConfirmed] = useState(false);
  const [battles, setBattles] = useState<Battle[]>([]);
  const [loadingBattles, setLoadingBattles] = useState(false);
  const [startingBattle, setStartingBattle] = useState(false);
  const [selfLaughEnabled, setSelfLaughEnabled] = useState(true);
  const [selfLaughReaction, setSelfLaughReaction] = useState('😂');
  const [cognitiveDelayMin, setCognitiveDelayMin] = useState(300);
  const [cognitiveDelayMax, setCognitiveDelayMax] = useState(1800);
  const [savingBattleSettings, setSavingBattleSettings] = useState(false);
  const [diagnostics, setDiagnostics] = useState<PmDiagnostics>({});
  const [loadingDiagnostics, setLoadingDiagnostics] = useState(false);

  const selectedGroup = useMemo(() => groups.find(group => group.thread_id === groupId), [groups, groupId]);
  const selectedMember = useMemo(() => members.find(member => member.user_id === memberId), [members, memberId]);

  async function loadGroups() {
    setLoadingGroups(true);
    setError('');
    try {
      const payload = await request('/api/dashboard/groups');
      const rows = Array.isArray(payload.groups) ? payload.groups : [];
      setGroups(rows);
      if (groupId && !rows.some((row: Group) => row.thread_id === groupId)) {
        setGroupId('');
        setMembers([]);
        setMemberId('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load groups.');
    } finally {
      setLoadingGroups(false);
    }
  }

  async function loadMembers(nextGroupId: string) {
    setGroupId(nextGroupId);
    setMemberId('');
    setMembers([]);
    setConfirmed(false);
    setNotice('');
    if (!nextGroupId) return;
    setLoadingMembers(true);
    setError('');
    try {
      const payload = await request(`/api/dashboard/pm/${encodeURIComponent(nextGroupId)}/members`);
      setMembers(Array.isArray(payload.members) ? payload.members : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load group members.');
    } finally {
      setLoadingMembers(false);
    }
  }

  async function sendPrivateMessage() {
    if (!groupId || !memberId || !message.trim() || !confirmed || sending) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      await request('/api/dashboard/pm/send', 'POST', {
        thread_id: groupId,
        user_id: memberId,
        message: message.trim(),
        confirmed: true,
      });
      setNotice(`Message sent to ${selectedMember?.name || 'the selected member'}.`);
      setMessage('');
      setConfirmed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Messenger could not confirm delivery.');
    } finally {
      setSending(false);
    }
  }

  async function loadBattles() {
    setLoadingBattles(true);
    try {
      const payload = await request('/api/dashboard/pm/battles');
      setBattles(Array.isArray(payload.sessions) ? payload.sessions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load PM Battles.');
    } finally {
      setLoadingBattles(false);
    }
  }

  async function loadBattleSettings() {
    try {
      const payload = await request('/api/dashboard/pm/battles/settings');
      setSelfLaughEnabled(payload.settings?.self_laugh_enabled !== false);
      setSelfLaughReaction(payload.settings?.self_laugh_reaction || '😂');
      setCognitiveDelayMin(Number(payload.settings?.cognitive_delay_min_ms ?? 300));
      setCognitiveDelayMax(Number(payload.settings?.cognitive_delay_max_ms ?? 1800));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load PM Battle settings.');
    }
  }

  async function saveBattleSettings() {
    setSavingBattleSettings(true);
    setError('');
    setNotice('');
    try {
      const payload = await request('/api/dashboard/pm/battles/settings', 'POST', {
        self_laugh_enabled: selfLaughEnabled,
        self_laugh_reaction: selfLaughReaction,
        cognitive_delay_min_ms: cognitiveDelayMin,
        cognitive_delay_max_ms: cognitiveDelayMax,
      });
      setSelfLaughEnabled(payload.settings?.self_laugh_enabled !== false);
      setSelfLaughReaction(payload.settings?.self_laugh_reaction || '😂');
      setCognitiveDelayMin(Number(payload.settings?.cognitive_delay_min_ms ?? cognitiveDelayMin));
      setCognitiveDelayMax(Number(payload.settings?.cognitive_delay_max_ms ?? cognitiveDelayMax));
      setNotice('PM Battle settings saved.');
      await loadDiagnostics();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save PM Battle settings.');
    } finally {
      setSavingBattleSettings(false);
    }
  }

  async function loadDiagnostics() {
    setLoadingDiagnostics(true);
    try {
      const payload = await request('/api/dashboard/pm/diagnostics');
      setDiagnostics(payload.diagnostics || {});
      setSelfLaughEnabled(payload.settings?.self_laugh_enabled !== false);
      setSelfLaughReaction(payload.settings?.self_laugh_reaction || '😂');
      setCognitiveDelayMin(Number(payload.settings?.cognitive_delay_min_ms ?? 300));
      setCognitiveDelayMax(Number(payload.settings?.cognitive_delay_max_ms ?? 1800));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load PM diagnostics.');
    } finally {
      setLoadingDiagnostics(false);
    }
  }

  async function startBattle() {
    if (!groupId || !memberId || !openingMessage.trim() || !battleConfirmed || startingBattle) return;
    setStartingBattle(true);
    setError('');
    setNotice('');
    try {
      await request('/api/dashboard/pm/battles/start', 'POST', {
        thread_id: groupId,
        user_id: memberId,
        recipient_name: selectedMember?.name || 'Selected member',
        opening_message: openingMessage.trim(),
        confirmed: true,
      });
      setNotice(`PM Battle started with ${selectedMember?.name || 'the selected member'}.`);
      setBattleConfirmed(false);
      await loadBattles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start PM Battle.');
      await loadDiagnostics();
    } finally {
      setStartingBattle(false);
    }
  }

  async function stopBattle(userId: string) {
    setError('');
    setNotice('');
    try {
      await request('/api/dashboard/pm/battles/stop', 'POST', { user_id: userId });
      setNotice('PM Battle stopped.');
      await loadBattles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not stop PM Battle.');
    }
  }

  // Load once when the page opens; the request prop is supplied inline by App.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void loadGroups(); void loadBattles(); void loadBattleSettings(); void loadDiagnostics(); }, []);

  useEffect(() => {
    setConfirmed(false);
    setBattleConfirmed(false);
  }, [memberId, message, openingMessage]);

  return (
    <section className="mx-auto w-full max-w-5xl space-y-5 px-1 pb-8">
      <div className="rounded-2xl border border-white/10 bg-black/30 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[.24em] text-white/45">Private messaging</p>
            <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold text-white"><MessageCircle size={22}/> PM Center</h2>
            <p className="mt-2 max-w-2xl text-sm text-white/55">Choose one group member and send one private message. No recipient opt-in database or bulk-send mode is used.</p>
          </div>
          <button type="button" onClick={() => void loadGroups()} disabled={loadingGroups} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white/75 hover:bg-white/5 disabled:opacity-50">
            <RefreshCw size={15} className={loadingGroups ? 'animate-spin' : ''}/> Refresh groups
          </button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</div>}

      <div className="flex gap-2 rounded-xl border border-white/10 bg-black/25 p-1">
        <button type="button" onClick={() => setMode('single')} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${mode === 'single' ? 'bg-white/10 text-white' : 'text-white/50'}`}>One-time PM</button>
        <button type="button" onClick={() => setMode('battle')} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${mode === 'battle' ? 'bg-white/10 text-white' : 'text-white/50'}`}><Swords size={15} className="mr-1 inline"/> PM Battle</button>
      </div>

      {mode === 'single' && (
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-white/10 bg-black/25 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white"><Users size={17}/> 1. Select a group</div>
          <select value={groupId} onChange={event => void loadMembers(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white">
            <option value="">Choose a group chat</option>
            {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name} · {group.participant_count ?? '?'} members</option>)}
          </select>
          <div className="flex items-center gap-2 text-sm font-semibold text-white"><Users size={17}/> 2. Select one member</div>
          <select value={memberId} onChange={event => setMemberId(event.target.value)} disabled={!groupId || loadingMembers} className="w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white disabled:opacity-40">
            <option value="">{loadingMembers ? 'Loading members…' : 'Choose a member'}</option>
            {members.map(member => <option key={member.user_id} value={member.user_id}>{member.name}{member.resolved ? '' : ' · name unresolved'}</option>)}
          </select>
          <p className="text-xs leading-relaxed text-white/40">The recipient is checked against the selected group's live member list again before sending.</p>
        </div>

        <div className="space-y-4 rounded-2xl border border-white/10 bg-black/25 p-5">
          <div className="text-sm font-semibold text-white">3. Write your message</div>
          <textarea value={message} onChange={event => setMessage(event.target.value)} maxLength={2000} rows={7} placeholder="Write a private message…" className="w-full resize-y rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white outline-none focus:border-violet-300/40" />
          <div className="flex justify-between text-xs text-white/40"><span>One recipient per send</span><span>{message.length}/2000</span></div>
          <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
            <p className="text-xs uppercase tracking-wider text-white/40">Recipient preview</p>
            <p className="mt-1 text-sm text-white">{selectedMember?.name || 'No member selected'}</p>
            <p className="text-xs text-white/40">{selectedGroup?.name || 'No group selected'}</p>
          </div>
          <label className="flex items-start gap-3 text-xs leading-relaxed text-white/60">
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={!selectedMember || !message.trim()} className="mt-0.5 accent-violet-300"/>
            I confirm this is the correct person and I intend to send this message privately.
          </label>
          <button type="button" onClick={() => void sendPrivateMessage()} disabled={!selectedMember || !message.trim() || !confirmed || sending} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-200 px-4 py-3 text-sm font-semibold text-[#17101e] transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40">
            <Send size={16}/>{sending ? 'Sending…' : 'Send private message'}
          </button>
        </div>
      </div>
      )}

      {mode === 'battle' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white"><Swords size={17}/> Start a PM Battle</div>
              <div className="space-y-3">
                <label className="block text-xs text-white/55">Group chat
                  <select value={groupId} onChange={event => void loadMembers(event.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white">
                    <option value="">Choose a group chat</option>
                    {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name} · {group.participant_count ?? '?'} members</option>)}
                  </select>
                </label>
                <label className="block text-xs text-white/55">Target member
                  <select value={memberId} onChange={event => setMemberId(event.target.value)} disabled={!groupId || loadingMembers} className="mt-1 w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white disabled:opacity-40">
                    <option value="">{loadingMembers ? 'Loading members…' : 'Choose one member'}</option>
                    {members.map(member => <option key={member.user_id} value={member.user_id}>{member.name}{member.resolved ? '' : ' · name unresolved'}</option>)}
                  </select>
                </label>
              </div>
              <p className="text-xs leading-relaxed text-white/45">The selected member is looked up from the GC. The exchange then continues privately using the existing Banat pool with AI-assisted comebacks.</p>
              <textarea value={openingMessage} onChange={event => setOpeningMessage(event.target.value)} maxLength={1200} rows={4} placeholder="Opening banat…" className="w-full resize-y rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white outline-none focus:border-violet-300/40"/>
              <div className="flex justify-between text-xs text-white/40"><span>One selected recipient</span><span>{openingMessage.length}/1200</span></div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-3">
                <p className="text-xs uppercase tracking-wider text-white/40">Battle target</p>
                <p className="mt-1 text-sm text-white">{selectedMember?.name || 'Select a member first'}</p>
                <p className="text-xs text-white/40">{selectedGroup?.name || 'No group selected'}</p>
              </div>
              <label className="flex items-start gap-3 text-xs leading-relaxed text-white/60">
                <input type="checkbox" checked={battleConfirmed} onChange={event => setBattleConfirmed(event.target.checked)} disabled={!selectedMember || !openingMessage.trim()} className="mt-0.5 accent-violet-300"/>
                I confirm the recipient and want to start this private exchange.
              </label>
              <button type="button" onClick={() => void startBattle()} disabled={!selectedMember || !openingMessage.trim() || !battleConfirmed || startingBattle} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-200 px-4 py-3 text-sm font-semibold text-[#17101e] transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-40">
                <Swords size={16}/>{startingBattle ? 'Starting…' : 'Start PM Battle'}
              </button>
            </div>

            <div className="space-y-4 rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">Active & recent battles</h3>
                <button type="button" onClick={() => void loadBattles()} disabled={loadingBattles} className="inline-flex items-center gap-2 text-xs text-white/55 hover:text-white disabled:opacity-40"><RefreshCw size={13} className={loadingBattles ? 'animate-spin' : ''}/> Refresh</button>
              </div>
              {battles.length === 0 ? <p className="rounded-xl border border-dashed border-white/10 px-3 py-8 text-center text-sm text-white/40">No PM Battles yet.</p> : battles.map(battle => (
                <div key={battle.recipient_id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.03] p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{battle.recipient_name}</p>
                    <p className="text-xs text-white/45">{battle.status} · {battle.turns}/{battle.max_turns} replies{battle.stop_reason ? ` · ${battle.stop_reason}` : ''}</p>
                  </div>
                  {battle.status === 'active' && <button type="button" onClick={() => void stopBattle(battle.recipient_id)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-300/20 px-2.5 py-2 text-xs text-rose-200 hover:bg-rose-300/10"><Square size={12}/> Stop</button>}
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">Cognitive processing delay</h3>
                <span className="text-xs text-white/45">PM Battle only</span>
              </div>
              <p className="text-xs leading-relaxed text-white/45">Set the processing-time range. Longer or more structured messages move toward the upper end. This is an actual processing pause, not simulated reading activity.</p>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-white/55">Minimum (ms)
                  <input type="number" min={100} max={2000} step={50} value={cognitiveDelayMin} onChange={event => setCognitiveDelayMin(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-2.5 text-sm text-white"/>
                </label>
                <label className="block text-xs text-white/55">Maximum (ms)
                  <input type="number" min={300} max={5000} step={50} value={cognitiveDelayMax} onChange={event => setCognitiveDelayMax(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-2.5 text-sm text-white"/>
                </label>
              </div>
              <p className="text-xs text-white/40">Allowed range: 100–2,000 ms minimum and 300–5,000 ms maximum. Maximum must be at least the minimum.</p>
              <button type="button" onClick={() => void saveBattleSettings()} disabled={savingBattleSettings || !Number.isInteger(cognitiveDelayMin) || !Number.isInteger(cognitiveDelayMax) || cognitiveDelayMin < 100 || cognitiveDelayMin > 2000 || cognitiveDelayMax < 300 || cognitiveDelayMax > 5000 || cognitiveDelayMax < cognitiveDelayMin} className="w-full rounded-xl border border-white/10 px-3 py-2 text-sm text-white/80 hover:bg-white/5 disabled:opacity-40">{savingBattleSettings ? 'Saving…' : 'Save processing settings'}</button>
            </div>
            <div className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">Self-laugh reaction</h3>
                <label className="flex items-center gap-2 text-xs text-white/65"><input className="ec-pill-toggle" type="checkbox" role="switch" checked={selfLaughEnabled} onChange={event => setSelfLaughEnabled(event.target.checked)}/> Enabled</label>
              </div>
              <p className="text-xs text-white/45">React to the bot’s own opening message and each comeback using that exact sent message ID. Delay: randomized 1–3 seconds.</p>
              <label className="block text-xs text-white/55">Reaction
                <select value={selfLaughReaction} onChange={event => setSelfLaughReaction(event.target.value)} disabled={!selfLaughEnabled} className="mt-1 w-full rounded-xl border border-white/10 bg-[#100d15] px-3 py-3 text-sm text-white disabled:opacity-40">
                  {['😂','😆','🤣','😭','💀','❤️','🔥','👍'].map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => void saveBattleSettings()} disabled={savingBattleSettings} className="w-full rounded-xl border border-white/10 px-3 py-2 text-sm text-white/80 hover:bg-white/5 disabled:opacity-40">{savingBattleSettings ? 'Saving…' : 'Save reaction settings'}</button>
            </div>
            <div className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">PM diagnostics</h3>
                <button type="button" onClick={() => void loadDiagnostics()} disabled={loadingDiagnostics} className="inline-flex items-center gap-2 text-xs text-white/55 hover:text-white disabled:opacity-40"><RefreshCw size={13} className={loadingDiagnostics ? 'animate-spin' : ''}/> Refresh</button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-white/[.03] p-3"><p className="text-white/40">Listener</p><p className="mt-1 text-white">{diagnostics.listener || 'Unknown'}</p></div>
                <div className="rounded-lg bg-white/[.03] p-3"><p className="text-white/40">Active battles</p><p className="mt-1 text-white">{diagnostics.active_battles ?? '—'}</p></div>
                <div className="rounded-lg bg-white/[.03] p-3"><p className="text-white/40">Last stage</p><p className="mt-1 break-words text-white">{diagnostics.last_stage || 'Waiting'}</p></div>
                <div className="rounded-lg bg-white/[.03] p-3"><p className="text-white/40">Last event</p><p className="mt-1 text-white">{diagnostics.last_event_at ? new Date(diagnostics.last_event_at).toLocaleTimeString() : '—'}</p></div>
              </div>
              {diagnostics.last_error && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/10 p-3 text-xs text-rose-200">Last error{diagnostics.last_error_code ? ` (${diagnostics.last_error_code})` : ''}: {diagnostics.last_error}</p>}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-white/[.03] p-3"><p className="text-white/40">Processing delay</p><p className="mt-1 text-white">{diagnostics.last_processing_delay_ms != null ? `${diagnostics.last_processing_delay_ms} ms` : '—'}</p></div>
                <div className="rounded-lg bg-white/[.03] p-3"><p className="text-white/40">Typing lifecycle</p><p className="mt-1 text-white">{diagnostics.last_typing_started_at ? (diagnostics.last_typing_stopped_at ? 'Stopped' : 'Active') : 'Idle'}</p></div>
              </div>
              <p className="break-all text-xs text-white/40">Last sender: {diagnostics.last_sender_id || '—'} · Last message ID: {diagnostics.last_message_id || '—'}</p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-white/40">The bot only replies after the selected person replies. A recipient can stop the exchange by messaging “stop”. Battles stop after 20 replies or 30 minutes of inactivity, and active sessions clear when the bot restarts. Settings reset to defaults after a bot restart.</p>
        </div>
      )}
    </section>
  );
}
