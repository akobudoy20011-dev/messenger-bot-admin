import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';

type Engine = {
  id: string;
  label: string;
  installed: boolean;
  selectable: boolean;
  status: string;
  reason?: string;
};

type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  authenticated: boolean;
};

export default function MessengerEngineControl({ request, authenticated }: Props) {
  const [engines, setEngines] = useState<Engine[]>([]);
  const [active, setActive] = useState('unknown');
  const [selected, setSelected] = useState('3.5.2');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Loading Messenger engine status…');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!authenticated) {
      setMessage('Owner dashboard authentication is required to view engine controls.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/messenger-engine');
      if (!payload?.ok || !Array.isArray(payload.engines)) throw new Error('Messenger engine endpoint returned an incomplete response.');
      setEngines(payload.engines);
      setActive(String(payload.active_engine || 'unknown'));
      const available = payload.engines.find((engine: Engine) => engine.selectable);
      if (available) setSelected(available.id);
      setMessage(payload.message || 'Engine status refreshed.');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load Messenger engine status.');
    }
  }, [authenticated, request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const verify = async () => {
    if (!authenticated || busy) return;
    setBusy(true);
    setMessage('Validating selected Messenger engine…');
    try {
      const payload = await request('/api/dashboard/messenger-engine', 'POST', { version: selected });
      setMessage(payload.message || 'Engine selection checked.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Engine selection was rejected.');
    } finally {
      setBusy(false);
    }
  };

  const activeVersion = active.startsWith('ws3-fca@') ? active.slice('ws3-fca@'.length) : '';
  const activeEngine = engines.find(engine => engine.id === activeVersion);
  const legacy = engines.find(engine => engine.id === '2.0.1');

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }} aria-label="Messenger engine controls">
    <header className="ops-panel-head">
      <div><p>MESSENGER / RUNTIME COMPATIBILITY</p><h3>FCA engine controls</h3></div>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={busy} aria-label="Refresh Messenger engine status">
        <RefreshCw size={13}/> Refresh
      </button>
    </header>
    <p className="ops-copy">Select only an engine installed and verified by this bot build. Engine changes are never hot-swapped while Messenger is connected.</p>
    {error && <p role="alert" className="ops-health-error">{error}</p>}
    <div className="ops-status-row"><span>Currently active</span><b>{active}</b></div>
    <div className="ops-status-row"><span>Installed engine</span><b>{activeEngine?.installed ? 'VERIFIED PACKAGE PRESENT' : 'CHECK BUILD'}</b></div>
    <label className="ops-label" style={{display:'block',marginTop:12}}>
      Engine selection
      <select aria-label="Messenger FCA engine selection" value={selected} onChange={event => setSelected(event.target.value)} disabled={!authenticated || busy} style={{display:'block',width:'100%',marginTop:7}}>
        {engines.map(engine => <option key={engine.id} value={engine.id} disabled={!engine.selectable}>{engine.label}{engine.selectable ? ' · available' : ' · blocked'}</option>)}
      </select>
    </label>
    <div className="ops-button-row" style={{marginTop:12}}>
      <button type="button" className="ops-button" onClick={() => void verify()} disabled={!authenticated || busy || selected !== '3.5.2'}>
        <Activity size={14}/>{busy ? 'Checking…' : 'Verify current engine'}
      </button>
    </div>
    <div style={{display:'flex',alignItems:'center',gap:7,marginTop:12,color:'#efb16d',fontSize:10}}>
      <AlertTriangle size={14}/>
      <span>{legacy?.reason || 'Legacy engine is not approved for production use.'}</span>
    </div>
    <p className="ops-footnote" role="status">{message}</p>
    <p className="ops-footnote">The legacy 2.0.1 engine remains unavailable until login/session behavior, proxy fail-closed routing and byte accounting, recipient-side delivery, command/API compatibility, and reconnect lifecycle are verified. This control cannot bypass those gates.</p>
  </section>;
}
