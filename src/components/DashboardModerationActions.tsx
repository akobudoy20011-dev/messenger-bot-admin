import { useState } from 'react';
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
  apiUrl, dashboardKey, threadId, members, disabled = false, onComplete,
}: Props) {
  const [targetId, setTargetId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function act(action: 'kick' | 'ban') {
    if (!/^\d{6,20}$/.test(targetId)) {
      setError('Choose a member from the list so the numeric Messenger ID is used.');
      return;
    }
    const target = members.find(member => member.user_id === targetId);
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
      <select className="eclipse-input w-full" value={targetId} onChange={event => setTargetId(event.target.value)} disabled={disabled || busy}>
        <option value="">Choose a member…</option>
        {members.map(member => <option key={member.user_id} value={member.user_id}>{member.name} · {member.user_id}</option>)}
      </select>
    </label>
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
