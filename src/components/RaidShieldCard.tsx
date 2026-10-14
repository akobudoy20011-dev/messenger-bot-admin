import { useCallback, useEffect, useState } from 'react';

type ActionStatus = 'pending' | 'approved' | 'rejected' | 'completed' | 'failed';

type Props = {
  threadId: string;
  disabled: boolean;
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
};

const ACTION_STATUSES: { value: ActionStatus; label: string }[] = [
  { value: 'pending', label: 'Pending approval' },
  { value: 'approved', label: 'Approved · processing status' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'failed', label: 'Failed' },
];

function formatDate(value: unknown) {
  if (!value) return 'Time unavailable';
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString();
}

export default function RaidShieldCard({ threadId, disabled, request }: Props) {
  const [payload, setPayload] = useState<any>(null);
  const [actions, setActions] = useState<any[]>([]);
  const [actionStatus, setActionStatus] = useState<ActionStatus>('pending');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [approvalMode, setApprovalMode] = useState<any>(null);
  const [approvalBusy, setApprovalBusy] = useState(false);

  const url = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/raid-shield';
  const queueUrl = url + '/actions';

  const load = useCallback(async () => {
    try {
      const [next, queue] = await Promise.all([
        request(url),
        request(queueUrl + '?status=' + encodeURIComponent(actionStatus)),
      ]);
      setPayload(next);
      setActions(Array.isArray(queue.actions) ? queue.actions : []);
      setStatus('');
      try {
        const approval = await request(url + '/approval-mode');
        setApprovalMode(approval.approval_mode || null);
      } catch {
        // Older bot deployments may not have this route yet. Keep existing
        // Raid Shield controls usable and show the missing capability below.
        setApprovalMode(null);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load Raid Shield.');
    }
  }, [request, url, queueUrl, actionStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeLockdown = async (kind: 'lockdown' | 'release') => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await request(
        url + '/' + kind,
        'POST',
        kind === 'lockdown' ? { duration_ms: 300000 } : {},
      );
      setStatus(kind === 'lockdown' ? 'Five-minute lockdown enabled.' : 'Lockdown released.');
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Lockdown action failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleApprovalAutomation = async () => {
    if (approvalBusy || busy || disabled || !approvalMode) return;
    setApprovalBusy(true);
    try {
      const payload = await request(url + '/approval-mode', 'PUT', { enabled: approvalMode.enabled !== true });
      setApprovalMode(payload.approval_mode || null);
      setStatus(payload.approval_mode?.enabled
        ? 'Automatic join approval enabled for this group.'
        : 'Automatic join approval disabled for this group.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not update join-approval automation.');
    } finally {
      setApprovalBusy(false);
    }
  };

  const review = async (id: number, decision: 'approve' | 'reject') => {
    if (busy || disabled) return;
    if (decision === 'approve' && !window.confirm(
      'Approve and attempt to remove this member from the group?',
    )) return;

    setBusy(true);
    try {
      await request(queueUrl + '/' + id + '/review', 'POST', { decision });
      setStatus(decision === 'approve'
        ? 'Approved removal request processed.'
        : 'Action rejected.');
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Review action failed.');
    } finally {
      setBusy(false);
    }
  };

  const state = payload?.state;
  const incidents = Array.isArray(payload?.incidents) ? payload.incidents : [];

  return (
    <section className="ops-panel">
      <header className="ops-panel-head">
        <div><p>SECURITY</p><h3>Raid Shield</h3></div>
        <span>{String(state?.protection_level || 'normal').toUpperCase()}</span>
      </header>

      <p className="gm-note">
        Shared AutoMod risk signals. Risk-triggered removals require admin approval.
        Raid Shield lockdown records internal risk state; it does not change Messenger
        group permissions.
      </p>

      <div className="gm-approval-mode-control" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, padding: 12, marginTop: 12, border: '1px solid rgba(255,255,255,.08)', borderRadius: 12 }}>
        <div>
          <strong>Raid-triggered join approval</strong>
          <p className="gm-note">
            When 5 or more joins are detected within 30 seconds, temporarily require
            approval for new members. Restore the previous OFF state after 2 quiet minutes.
          </p>
          {approvalMode?.automation_active && <p className="gm-note">Messenger approval is active from automation.</p>}
          {approvalMode?.ownership_lost && <p className="gm-note">A manual setting change was detected; automation will not override it.</p>}
          {approvalMode?.last_error && <p className="gm-note" role="alert">{String(approvalMode.last_error)}</p>}
          {!approvalMode && <p className="gm-note">Join-approval control is unavailable until the bot has the new route. Refresh after the bot deploys.</p>}
          {approvalMode && approvalMode.api_available === false && <p className="gm-note" role="status">Messenger is disconnected. Reconnect the bot before enabling automatic join approval; an already-active automation can still be switched OFF.</p>}
          {approvalMode && approvalMode.api_supported === false && <p className="gm-note" role="status">The current ws3-fca runtime does not expose the required approval-mode read/write methods. Automation will fail closed without changing Messenger settings.</p>}
          {approvalMode?.last_action && <small>Last action: {String(approvalMode.last_action).replace(/_/g, ' ')}</small>}
        </div>
        <button type="button" role="switch" aria-checked={approvalMode?.enabled === true}
          aria-label="Raid-triggered join approval automation"
          className="gm-switch"
          disabled={disabled || busy || approvalBusy || !approvalMode || (!approvalMode.enabled && (approvalMode.api_available !== true || approvalMode.api_supported === false))}
          onClick={() => void toggleApprovalAutomation()}>
          <span />
        </button>
      </div>
      <p className="gm-note">Risk score: {Number(state?.score || 0).toFixed(1)}</p>
      {state?.protection_level === 'lockdown' && (
        <p className="gm-note">
          Lockdown expires: {state?.lockdown_until
            ? formatDate(state.lockdown_until)
            : 'Expiry not available'}
        </p>
      )}

      <div className="cp-footer">
        <button type="button" className="gm-text-link" disabled={disabled || busy}
          onClick={() => void load()}>Refresh</button>
        {state?.protection_level === 'lockdown' ? (
          <button type="button" className="gm-text-link" disabled={disabled || busy}
            onClick={() => void changeLockdown('release')}>Release lockdown</button>
        ) : (
          <button type="button" className="gm-text-link" disabled={disabled || busy}
            onClick={() => void changeLockdown('lockdown')}>Enable 5-minute lockdown</button>
        )}
      </div>

      {status && <p className="gm-note" role="status">{status}</p>}

      <div className="cp-footer">
        <strong>Approval actions</strong>
        <label>
          <span className="gm-note">Show</span>{' '}
          <select
            aria-label="Filter Raid Shield approval actions by status"
            value={actionStatus}
            disabled={busy}
            onChange={event => setActionStatus(event.target.value as ActionStatus)}
          >
            {ACTION_STATUSES.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      {actions.length ? (
        <ul>
          {actions.map((item: any) => (
            <li key={String(item.id)}>
              <strong>Remove member</strong> · ID ending {String(item.target_id || '').slice(-4)}
              <small>
                {String(item.status || 'unknown').toUpperCase()} ·{' '}
                {String(item.reason || 'Risk signal').replace(/_/g, ' ')} ·{' '}
                {formatDate(item.created_at)}
              </small>
              {item.reviewed_at && <small>Reviewed: {formatDate(item.reviewed_at)}</small>}
              {item.review_note && <small role="note">Review note: {String(item.review_note).slice(0, 300)}</small>}
              {item.completed_at && <small>Finished: {formatDate(item.completed_at)}</small>}
              {actionStatus === 'pending' && (
                <div className="cp-footer">
                  <button type="button" className="gm-text-link" disabled={disabled || busy}
                    onClick={() => void review(Number(item.id), 'approve')}>Approve removal</button>
                  <button type="button" className="gm-text-link" disabled={disabled || busy}
                    onClick={() => void review(Number(item.id), 'reject')}>Reject</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="gm-note">No actions with this status.</p>
      )}

      <strong>Recent signals</strong>
      {incidents.length ? (
        <ul>
          {incidents.slice(0, 8).map((item: any) => (
            <li key={String(item.id) + String(item.created_at)}>
              {String(item.event_type || 'signal').replace(/_/g, ' ')} · {item.severity}
              {' · score '}{Number(item.score || 0).toFixed(1)}
              <small>{formatDate(item.created_at)}</small>
            </li>
          ))}
        </ul>
      ) : <p className="gm-note">No persisted incidents yet.</p>}
    </section>
  );
}
