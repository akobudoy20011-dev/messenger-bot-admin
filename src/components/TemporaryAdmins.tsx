import { useEffect, useId, useState, type ReactNode } from 'react';

type TempAdmin = { user_id: string; granted_by: string; granted_at: string; expires_at: string; status: string; reason: string; active: boolean };
type PermanentAdmin = { user_id: string; name?: string; photo_url?: string; role: string; removable?: boolean; trusted?: boolean; original_owner?: boolean; source?: string };
type Approval = { id: number; requested_by: string; action_type: 'mass_action' | 'role_change'; reason: string; status: string; created_at: string; payload: unknown };

function InfoToggle({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="info-block">
    <div className="info-block__head">
      <span className="info-block__title">{title}</span>
      <button type="button" className="info-block__btn" aria-expanded={open}
        aria-controls={id} aria-label={open ? `Hide ${title} details` : `Show ${title} details`}
        onClick={() => setOpen(value => !value)}>!</button>
    </div>
    {open && <div id={id} className="info-block__body">{children}</div>}
  </div>;
}


export default function TemporaryAdmins({ threadId, disabled, request }: {
  threadId: string; disabled: boolean; request: (path: string, method?: string, body?: unknown) => Promise<any>;
}) {
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [admins, setAdmins] = useState<TempAdmin[]>([]);
  const [permanentAdmins, setPermanentAdmins] = useState<PermanentAdmin[]>([]);
  const [permanentUserId, setPermanentUserId] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const endpoint = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/temp-admins';
  const permanentEndpoint = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/permanent-admins';
  const approvalEndpoint = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/admin-approvals';

  const refresh = async () => {
    try {
      const [adminResult, approvalResult, permanentResult] = await Promise.all([request(endpoint), request(approvalEndpoint), request(permanentEndpoint)]);
      setAdmins(Array.isArray(adminResult?.admins) ? adminResult.admins : []);
      setApprovals(Array.isArray(approvalResult?.approvals) ? approvalResult.approvals : []);
      setPermanentAdmins(Array.isArray(permanentResult?.admins) ? permanentResult.admins : []);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not load group administration data.'); }
  };
  useEffect(() => { setAdmins([]); setPermanentAdmins([]); setApprovals([]); setStatus(''); void refresh(); }, [threadId]);

  const addPermanent = async (targetId = permanentUserId.trim()) => {
    if (busy || disabled || !/^\d{6,20}$/.test(targetId)) { setStatus('Enter a valid numeric Messenger member ID.'); return; }
    setBusy(true);
    try { await request(permanentEndpoint, 'POST', { user_id: targetId, owner_token: ownerPassword }); if (targetId === permanentUserId.trim()) setPermanentUserId(''); setStatus('Trusted-admin protection enabled.'); await refresh(); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Could not add trusted administrator.'); }
    finally { setBusy(false); }
  };
  const removePermanent = async (id: string) => {
    if (busy || disabled) return;
    setBusy(true);
    try { await request(permanentEndpoint + '/' + encodeURIComponent(id), 'DELETE', { owner_token: ownerPassword }); setStatus('Permanent administrator removed.'); await refresh(); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Could not remove permanent administrator.'); }
    finally { setBusy(false); }
  };
  const grant = async () => {
    if (busy || disabled || !/^\d{6,20}$/.test(userId.trim())) { setStatus('Enter a valid numeric Messenger member ID.'); return; }
    setBusy(true);
    try {
      await request(endpoint, 'POST', { user_id: userId.trim(), reason: reason.trim() });
      setUserId(''); setReason(''); setStatus('Five-day temporary grant recorded.'); await refresh();
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not grant temporary access.'); }
    finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    if (busy || disabled) return;
    setBusy(true);
    try { await request(endpoint + '/' + encodeURIComponent(id), 'DELETE'); setStatus('Temporary grant revoked.'); await refresh(); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Could not revoke temporary access.'); }
    finally { setBusy(false); }
  };
  const review = async (id: number, decision: 'approved' | 'rejected') => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const result = await request(approvalEndpoint + '/' + id + '/review', 'POST', { decision });
      setStatus(result?.message || 'Approval decision recorded.'); await refresh();
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not review approval.'); }
    finally { setBusy(false); }
  };
  const remaining = (value: string) => {
    const ms = new Date(value).getTime() - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return 'Expired';
    return Math.floor(ms / 86400000) + 'd ' + Math.floor((ms % 86400000) / 3600000) + 'h remaining';
  };
  const pending = approvals.filter(a => a.status === 'pending');

  return <section className="gm-section" aria-label="Group administration" style={{ marginTop: 12, padding: 12, borderRadius: 14 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', textAlign: 'left' }}>
      <span style={{ fontWeight: 600 }}>Group administration</span>
    </div>
    <InfoToggle title="Group administration details">
      <p>Trusted admins are protected separately from five-day temporary grants. Names are display labels; Messenger IDs remain the identity keys. Only a verified original owner can add or remove trusted admins.</p>
    </InfoToggle>
      <div style={{ marginTop: 12, padding: 12, border: '1px solid var(--border, #2b2f3a)', borderRadius: 12 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Permanent administrators &amp; trusted protection</h3>
        <p className="gm-note" style={{ marginTop: 0 }}>Enter the original-owner token below, then tap Trust beside a Messenger admin to protect them. Trusting does not itself grant Messenger admin status.</p>
        <div
          className="permanent-admin-list"
          role="region"
          aria-label="Permanent administrators list"
          tabIndex={0}
          style={{ display: 'grid', gap: 6, maxHeight: 220, overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 6px 0 0' }}
        >
          {permanentAdmins.map(admin => <div key={admin.user_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 0' }}>
            <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 9 }}>
              {admin.photo_url
                ? <img src={admin.photo_url} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                : <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: 'var(--surface, #20232c)', color: 'var(--text, #d9deea)', fontWeight: 700 }}>
                    {(admin.name || '·').trim().split(/\\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '·'}
                  </span>}
              <div style={{ minWidth: 0 }}><strong style={{ overflowWrap: 'anywhere' }}>{admin.name || ('Unnamed ····' + admin.user_id.slice(-4))}</strong><div className="gm-note">{admin.role}</div><div className="gm-note" style={{ overflowWrap: 'anywhere' }}>{admin.user_id}</div></div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
              {admin.original_owner && <span className="gm-note" title="Original owners already have owner-level protection">Original owner ✓</span>}
              {admin.source === 'messenger' && !admin.trusted && !admin.original_owner && <button type="button" className="gm-btn is-primary" disabled={busy || disabled || ownerPassword.length < 32} title={ownerPassword.length < 6 ? 'Enter the original-owner token below first' : 'Protect this administrator'} onClick={() => void addPermanent(admin.user_id)}>Trust</button>}
              {admin.trusted && <span className="gm-note" title="Protected by bot trusted-admin rules">Trusted ✓</span>}
              {admin.removable && <button type="button" className="gm-btn" disabled={busy || disabled} onClick={() => void removePermanent(admin.user_id)}>Remove</button>}
            </div>
          </div>)}
          {!permanentAdmins.length && <p className="gm-note">No permanent administrators configured.</p>}
        </div>
        {permanentAdmins.length > 4 && <div className="gm-note" aria-hidden="true" style={{ textAlign: 'center', paddingTop: 4 }}>Scroll to see all {permanentAdmins.length} administrators ↓</div>}
        <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          <input type="password" autoComplete="current-password" value={ownerPassword} onChange={e => setOwnerPassword(e.target.value)} placeholder="Original-owner token" aria-label="Owner password" disabled={disabled || busy} />
          <div style={{ display: 'flex', gap: 8 }}>
          <input value={permanentUserId} onChange={e => setPermanentUserId(e.target.value)} inputMode="numeric" placeholder="Messenger member ID" aria-label="Permanent administrator ID" disabled={disabled || busy} style={{ minWidth: 0, flex: 1 }} />
          <button type="button" className="gm-btn" disabled={disabled || busy || !/^\d{6,20}$/.test(permanentUserId.trim()) || ownerPassword.length < 6} onClick={() => void addPermanent()}>Add</button>
          </div>
        </div>
        <p className="gm-note">Set DASHBOARD_OWNER_TOKEN in the bot's Render environment (at least 32 characters). This password authorizes trusted-admin changes.</p>
      </div>
      <InfoToggle title="Temporary GC administrators">
        <p>Five-day grants. Kick limits and approval enforcement are not wired in yet.</p>
      </InfoToggle>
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
    <div style={{ borderTop: '1px solid var(--border, #2b2f3a)', marginTop: 18, paddingTop: 14 }}>
      <InfoToggle title="Mass-action & role-change approvals">
        <p>Review queue only. Approving an item does not run the action.</p>
      </InfoToggle>
      <div style={{ display: 'grid', gap: 8 }}>
        {pending.map(item => <div key={item.id} style={{ border: '1px solid var(--border, #2b2f3a)', background: 'var(--surface, #101116)', borderRadius: 12, padding: 12 }}>
          <strong>#{item.id} · {item.action_type === 'mass_action' ? 'Mass action' : 'Sensitive role change'}</strong>
          <div className="gm-note">Requested by {item.requested_by} · {new Date(item.created_at).toLocaleString()}</div>
          {item.reason && <div className="gm-note">{item.reason}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" className="gm-btn is-primary" disabled={disabled || busy} onClick={() => void review(item.id, 'approved')}>Approve</button>
            <button type="button" className="gm-btn" disabled={disabled || busy} onClick={() => void review(item.id, 'rejected')}>Reject</button>
          </div>
        </div>)}
        {!pending.length && <p className="gm-note">No pending approvals.</p>}
      </div>
    </div>
    {status && <p className="gm-note" role="status" aria-live="polite">{status}</p>}
  </section>;
}
