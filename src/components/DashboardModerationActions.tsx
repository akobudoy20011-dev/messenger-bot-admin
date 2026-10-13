import { useEffect, useState } from 'react';
import { ShieldAlert, UserMinus, Ban } from 'lucide-react';

type Props = {
  apiUrl: string;
  dashboardKey: string;
  threadId: string;
  members: Array<{ user_id: string; name: string }>;
  disabled?: boolean;
  onComplete?: (message: string) => void;
};

export default function DashboardModerationActions({
  apiUrl, dashboardKey, threadId, disabled = false, onComplete,
}: Props) {
  const [targetId, setTargetId] = useState('');
  const [groupMembers, setGroupMembers] = useState<Array<{ user_id: string; name: string }>>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!apiUrl || !dashboardKey || !threadId) {
      setMembersLoading(false);
      setGroupMembers([]);
      setMembersError(!dashboardKey ? 'Unlock the dashboard to load members.' : 'Bot API URL is not configured.');
      return;
    }
    setMembersLoading(true);
    setMembersError('');
    setGroupMembers([]);
    setTargetId('');
    fetch(apiUrl.replace(/\/$/, '') + '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/members', {
      headers: { 'X-ECLIPSE-DASHBOARD-KEY': dashboardKey },
    })
      .then(async response => {
        const payload = await response.json().catch(() => ({})) as { members?: Array<{ user_id: string; name: string }>; error?: string };
        if (!response.ok) throw new Error(payload.error || 'Could not load members (' + response.status + ').');
        return payload;
      })
      .then(payload => {
        if (cancelled) return;
        const rows = Array.isArray(payload.members) ? payload.members : [];
        const preferredNames = new Map(
          members
            .filter(member => /^\d{6,32}$/.test(String(member.user_id || '')) &&
              String(member.name || '').trim() &&
              !/^(facebook user|messenger user(?:\s+\d+)?|user)$/i.test(String(member.name || '').trim()))
            .map(member => [String(member.user_id), String(member.name).trim()] as const),
        );
        const usableRows = rows
          .filter(member => /^\d{6,32}$/.test(String(member.user_id || '')))
          .map(member => {
            const userId = String(member.user_id);
            const fetchedName = String(member.name || '').trim();
            const preferredName = preferredNames.get(userId);
            const fetchedNameIsGeneric = !fetchedName ||
              /^(facebook user|messenger user(?:\s+\d+)?|user)$/i.test(fetchedName);
            return {
              ...member,
              user_id: userId,
              name: fetchedNameIsGeneric
                ? (preferredName || ('Name unavailable · ' + userId))
                : fetchedName,
            };
          });
        setGroupMembers(usableRows);
        if (!usableRows.length) setMembersError('Messenger returned no member IDs for this group. Refresh the bot connection and try again.');
      })
      .catch(error => {
        if (!cancelled) setMembersError(error instanceof Error ? error.message : 'Could not load group members.');
      })
      .finally(() => { if (!cancelled) setMembersLoading(false); });
    return () => { cancelled = true; };
  }, [apiUrl, dashboardKey, threadId, members]);

  async function act(action: 'kick' | 'ban') {
    if (!/^\d{6,20}$/.test(targetId)) {
      setError('Choose a member from the list so the numeric Messenger ID is used.');
      return;
    }
    const target = groupMembers.find(member => member.user_id === targetId);
    if (!target) {
      setError('That member is no longer in the current member list. Refresh the group and try again.');
      return;
    }
    if (!window.confirm(`Are you sure you want to ${action === 'ban' ? 'ban and remove' : 'remove'} ${target.name} from this group?`)) return;

    setBusy(true);
    setError('');
    setStatus('');
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/api/dashboard/groups/${encodeURIComponent(threadId)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-ECLIPSE-DASHBOARD-KEY': dashboardKey },
        body: JSON.stringify({ user_id: targetId, reason: reason.trim() || undefined }),
      });
      const payload = await response.json().catch(() => ({})) as {
        ok?: boolean; message?: string | null; error?: string; error_code?: string | null;
        uncertain?: boolean; ban_saved?: boolean | null;
      };
      if (!response.ok) throw new Error(payload.error || `Moderation request failed (${response.status}).`);
      if (payload.ok) {
        const banNote = action === 'ban'
          ? (payload.ban_saved === false ? ' Member removed, but the local ban record failed to save.' : ' Local ban record saved.')
          : '';
        const message = `${target.name} was removed from the group.${banNote}`;
        setStatus(message);
        onComplete?.(message);
        setTargetId('');
        setReason('');
      } else {
        const detail = payload.message || payload.error_code || 'Messenger refused the removal.';
        const banNote = action === 'ban' && payload.ban_saved === true
          ? ' The local ban was saved, but group removal failed.'
          : '';
        const uncertainty = payload.uncertain ? ' Messenger may still be processing the action; verify the group before retrying.' : '';
        setError(`${detail}${banNote}${uncertainty}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation request failed.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="command-surface space-y-3" aria-labelledby="dashboard-moderation-title">
    <div className="flex items-center gap-2">
      <ShieldAlert size={16} className="text-white/50" />
      <h3 id="dashboard-moderation-title" className="text-sm text-white/85">Kick / Ban member</h3>
    </div>
    <label className="block space-y-1.5 text-xs text-white/50">
      <span>Messenger member</span>
      <select className="eclipse-input w-full" value={targetId} onChange={event => setTargetId(event.target.value)} disabled={disabled || busy || membersLoading}>
        <option value="">{membersLoading ? 'Loading members…' : 'Choose a member…'}</option>
        {groupMembers.map(member => <option key={member.user_id} value={member.user_id}>{member.name} · {member.user_id}</option>)}
      </select>
    </label>
    {membersError && <p className="text-xs text-amber-200" role="status">{membersError}</p>}
    {!membersLoading && !membersError && groupMembers.length > 0 && <p className="text-[10px] text-white/40">{groupMembers.length} members loaded for this group.</p>}
    <label className="block space-y-1.5 text-xs text-white/50">
      <span>Reason (optional)</span>
      <input className="eclipse-input w-full" maxLength={200} value={reason} onChange={event => setReason(event.target.value)} placeholder="Reason for removal" disabled={disabled || busy} />
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="eclipse-button-secondary inline-flex items-center gap-2" disabled={disabled || busy || !targetId} onClick={() => void act('kick')}>
        <UserMinus size={14} /> {busy ? 'Working…' : 'Kick'}
      </button>
      <button type="button" className="eclipse-button inline-flex items-center gap-2" disabled={disabled || busy || !targetId} onClick={() => void act('ban')}>
        <Ban size={14} /> {busy ? 'Working…' : 'Ban + kick'}
      </button>
    </div>
    {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
    {status && <p className="text-xs text-emerald-300" role="status">{status}</p>}
    <p className="text-[10px] leading-5 text-white/30">Uses the selected member’s numeric ID. The bot API must save the local ban record and complete the removal.</p>
  </section>;
}
