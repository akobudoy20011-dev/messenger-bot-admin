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
  const [installedVersion, setInstalledVersion] = useState('unknown');
  const [runtimeConnection, setRuntimeConnection] = useState('unknown');
  const [restartRequired, setRestartRequired] = useState(false);
  const [selected, setSelected] = useState('');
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
      if (!payload?.ok || !Array.isArray(payload.engines)) {
        throw new Error('Messenger engine endpoint returned an incomplete response.');
      }
      setEngines(payload.engines);
      setActive(String(payload.active_engine || 'unknown'));
      setInstalledVersion(String(payload.installed_version || 'unknown'));
      setRuntimeConnection(String(payload.runtime_connection || 'unknown'));
      setRestartRequired(Boolean(payload.restart_required));
      const selectedVersion = String(payload.selected_engine || payload.active_engine || '').replace(/^ws3-fca@/, '');
      const available = payload.engines.find((engine: Engine) => engine.id === selectedVersion && engine.selectable);
      const loaded = payload.engines.find((engine: Engine) => engine.id === String(payload.installed_version || '') && engine.selectable);
      const safeFallback = loaded || payload.engines.find((engine: Engine) => engine.selectable);
      setSelected(available?.id || safeFallback?.id || '');
      setMessage(available
        ? (payload.message || 'Engine status refreshed.')
        : safeFallback
          ? 'The saved engine is unavailable in this build. Choose an installed engine and save to repair the selection; the running engine has not been changed.'
          : 'No supported Messenger engine is installed in this build.');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load Messenger engine status.');
    }
  }, [authenticated, request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const applySelection = async () => {
    const choice = engines.find(engine => engine.id === selected);
    if (!authenticated || busy || !choice?.selectable) return;
    setBusy(true);
    setMessage('Saving the engine for the next service start…');
    setError('');
    try {
      const payload = await request('/api/dashboard/messenger-engine', 'POST', { version: selected });
      if (!payload?.ok) throw new Error(payload?.error || 'Engine selection could not be saved.');
      setRestartRequired(Boolean(payload.restart_required));
      setMessage(payload.message || 'Engine selection saved.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Engine selection was rejected.');
    } finally {
      setBusy(false);
    }
  };

  const activeEngine = engines.find(engine => active === 'ws3-fca@' + engine.id);
  const installedEngine = engines.find(engine => engine.id === installedVersion && engine.installed);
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
    <div className="ops-status-row"><span>Currently active</span><b>{activeEngine?.label || active}</b></div>
    <div className="ops-status-row"><span>Loaded package</span><b>{installedEngine?.label || (installedVersion === 'unknown' ? 'VERSION UNAVAILABLE' : 'ws3-fca@' + installedVersion)}</b></div>
    <div className="ops-status-row"><span>Messenger connection</span><b>{runtimeConnection.toUpperCase()}</b></div>
    <label className="ops-label" style={{display:'block',marginTop:12}}>
      Engine selection
      <select aria-label="Messenger FCA engine selection" value={selected} onChange={event => setSelected(event.target.value)} disabled={!authenticated || busy} style={{display:'block',width:'100%',marginTop:7}}>
        {engines.map(engine => <option key={engine.id} value={engine.id} disabled={!engine.selectable}>{engine.label}{engine.selectable ? ' · available' : ' · not installed'}</option>)}
      </select>
    </label>
    <div className="ops-button-row" style={{marginTop:12}}>
      <button type="button" className="ops-button" onClick={() => void applySelection()} disabled={!authenticated || busy || !engines.some(engine => engine.id === selected && engine.selectable)}>
        <Activity size={14}/>{busy ? 'Saving…' : 'Save engine selection'}
      </button>
    </div>
    <div style={{display:'flex',alignItems:'center',gap:7,marginTop:12,color:'#efb16d',fontSize:10}}>
      <AlertTriangle size={14}/>
      <span>{legacy?.reason || 'Legacy engine is not approved for production use.'}</span>
    </div>
    <p className="ops-footnote" role="status">{message}</p>
    <p className="ops-footnote">{restartRequired ? 'A service restart is required before the selected engine becomes active.' : 'The selected engine matches the package loaded by this process.'} Engine selection is persisted in the backend. A connected Messenger session is never hot-swapped.</p>
  </section>;
}
