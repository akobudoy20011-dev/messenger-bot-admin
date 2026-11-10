import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, RefreshCw, Send, Users } from 'lucide-react';

type Group = { thread_id: string; name: string; participant_count?: number };
type Member = { user_id: string; name: string; resolved?: boolean };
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

  // Load once when the page opens; the request prop is supplied inline by App.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void loadGroups(); }, []);

  useEffect(() => {
    setConfirmed(false);
  }, [memberId, message]);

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
    </section>
  );
}
