import { useCallback, useEffect, useState } from 'react';

export default function RaidShieldCard({ threadId, disabled, request }: { threadId: string; disabled: boolean; request: (path: string, method?: string, body?: unknown) => Promise<any> }) {
  const [payload, setPayload] = useState<any>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const url = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/raid-shield';
  const load = useCallback(async () => { try { setPayload(await request(url)); setStatus(''); } catch (e) { setStatus(e instanceof Error ? e.message : 'Could not load Raid Shield.'); } }, [request, url]);
  useEffect(() => { void load(); }, [load]);
  const action = async (kind: 'lockdown' | 'release') => { if (busy || disabled) return; setBusy(true); try { await request(url + '/' + kind, 'POST', kind === 'lockdown' ? { duration_ms: 300000 } : {}); setStatus(kind === 'lockdown' ? 'Five-minute lockdown enabled.' : 'Lockdown released.'); await load(); } catch (e) { setStatus(e instanceof Error ? e.message : 'Action failed.'); } finally { setBusy(false); } };
  const state = payload?.state;
  const incidents = Array.isArray(payload?.incidents) ? payload.incidents : [];
  return <section className="ops-panel"><header className="ops-panel-head"><div><p>SECURITY</p><h3>Raid Shield</h3></div><span>{String(state?.protection_level || 'normal').toUpperCase()}</span></header><p className="gm-note">Shared AutoMod risk signals. This panel never bans or mass-removes members.</p><p className="gm-note">Risk score: {Number(state?.score || 0).toFixed(1)}</p><div className="cp-footer"><button type="button" className="gm-text-link" disabled={disabled || busy} onClick={() => void load()}>Refresh</button>{state?.protection_level === 'lockdown' ? <button type="button" className="gm-text-link" disabled={disabled || busy} onClick={() => void action('release')}>Release lockdown</button> : <button type="button" className="gm-text-link" disabled={disabled || busy} onClick={() => void action('lockdown')}>Enable 5-minute lockdown</button>}</div>{status && <p className="gm-note" role="status">{status}</p>}<strong>Recent signals</strong>{incidents.length ? <ul>{incidents.slice(0, 8).map((item: any) => <li key={String(item.id) + String(item.created_at)}>{String(item.event_type || 'signal').replace(/_/g, ' ')} · {item.severity} · score {Number(item.score || 0).toFixed(1)}<small>{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</small></li>)}</ul> : <p className="gm-note">No persisted incidents yet.</p>}</section>;
}
