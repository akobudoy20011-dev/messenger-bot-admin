import { useEffect, useState } from 'react';

type TempAdmin = { user_id: string; granted_by: string; granted_at: string; expires_at: string; status: string; reason: string; active: boolean };

export default function TemporaryAdmins({ threadId, disabled, request }: {
  threadId: string; disabled: boolean; request: (path: string, method?: string, body?: unknown) => Promise<any>;
}) {
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [admins, setAdmins] = useState<TempAdmin[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const endpoint = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/temp-admins';
  const refresh = async () => {
    try {
      const result = await request(endpoint);
      setAdmins(Array.isArray(result?.admins) ? result.admins : []);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load temporary admins.');
    }
  };
  useEffect(() => {
    setAdmins([]);
    setStatus('');
    void refresh();
  }, [threadId]);

  const grant = async () => {
    if (busy || disabled || !/^\d{6,20}$/.test(userId.trim())) {
      setStatus('Enter a valid numeric Messenger member ID.');
      return;
    }
    setBusy(true);
    try {
      await request(endpoint, 'POST', { user_id: userId.trim(), reason: reason.trim() });
      setUserId('');
      setReason('');
      setStatus('Five-day temporary grant recorded.');
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not grant temporary access.');
    } finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await request(endpoint + '/' + encodeURIComponent(id), 'DELETE');
      setStatus('Temporary grant revoked.');
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not revoke temporary access.');
    } finally { setBusy(false); }
  };
  const remaining = (value: string) => {
    const ms = new Date(value).getTime() - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return 'Expired';
    const days = Math.floor(ms / 86400000);
    const hours = Math.floor((ms % 86400000) / 3600000);
    return days + 'd ' + hours + 'h remaining';
  };

  return <section className="gm-section" aria-label="Temporary GC administrators" style={{ marginTop: 16, padding: 16, borderRadius: 16 }}>
    <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Temporary GC administrators</h3>
    <p className="gm-note">Five-day probation · no bans · limited kicks · warnings and spam reports enabled. Mass actions and sensitive role changes require trusted-admin approval.</p>
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      <input value={userId} onChange={e => setUserId(e.target.value)} inputMode="numeric" placeholder="Messenger member ID" aria-label="Messenger member ID" disabled={disabled || busy} />
      <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} placeholder="Reason (optional)" aria-label="Grant reason" disabled={disabled || busy} />
      <button type="button" className="gm-btn is-primary" disabled={disabled || busy || !/^\d{6,20}$/.test(userId.trim())} onClick={() => void grant()}>{busy ? 'Saving…' : 'Grant for 5 days'}</button>
    </div>
    <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
      {admins.map(admin => <div key={admin.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', border: '1px solid var(--border, #2b2f3a)', background: 'var(--surface, #101116)', borderRadius: 12, padding: 12 }}>
        <div style={{ minWidth: 0 }}>
          <strong style={{ overflowWrap: 'anywhere' }}>{admin.user_id}</strong>
          <div className="gm-note">{admin.active ? remaining(admin.expires_at) : admin.status === 'revoked' ? 'Revoked' : 'Expired'} · granted by {admin.granted_by}</div>
          {admin.reason && <div className="gm-note">{admin.reason}</div>}
        </div>
        {admin.active && <button type="button" className="gm-btn" disabled={disabled || busy} onClick={() => void revoke(admin.user_id)}>Revoke</button>}
      </div>)}
      {!admins.length && <p className="gm-note">No temporary administrators recorded for this group.</p>}
    </div>
    {status && <p className="gm-note" role="status" aria-live="polite">{status}</p>}
  </section>;
}
