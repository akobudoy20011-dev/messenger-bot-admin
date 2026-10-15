import { useCallback, useEffect, useState } from 'react';
import './DatabaseAiCenter.css';
import {
  Activity, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight,
  Cpu, Database, KeyRound, RefreshCw, ShieldCheck, Trash2, Zap,
} from 'lucide-react';

type ProviderId = 'groq' | 'openai' | 'gemini' | 'anthropic';
type ProviderStatus = { configured: boolean; model: string };
type AiSettings = {
  configured: boolean;
  enabled: boolean;
  activeProvider: ProviderId;
  providers: Record<ProviderId, ProviderStatus>;
};
type TableInfo = { name: string; estimated_rows: number | string; total_size_bytes: number | string; table_size_bytes?: number | string; index_size_bytes?: number | string; toast_and_aux_size_bytes?: number | string; restricted: boolean };
type ColumnStorage = { name: string; type: string; average_width_bytes: number | string; null_fraction: number | string; distinct_estimate: number | string; estimated_rows: number | string; estimated_data_bytes: number | string };
type DbHistory = { captured_at: string; database_size_bytes: number | string; active_connections: number; table_count: number };
type TableGrowth = { table: string; first_size_bytes: number | string; latest_size_bytes: number | string; growth_bytes: number | string };
type DbOverview = {
  ok: boolean;
  database: {
    reachable: boolean;
    error?: string;
    database?: string;
    role?: string;
    checked_at?: string;
    database_size_bytes?: number | string;
    active_connections?: number;
    max_connections?: number;
    table_count?: number;
    largest_tables?: Array<{ table: string; total_size_bytes: number | string; table_size_bytes?: number | string; index_size_bytes?: number | string; toast_and_aux_size_bytes?: number | string; estimated_rows: number | string }>;
  };
  usage?: {
    available: boolean;
    message: string;
    publicNetworkTransferBytes?: number;
    privateNetworkTransferBytes?: number;
    storageBytesMonth?: number;
    computeUnitSeconds?: number;
  };
  checked_at?: string;
};
type RowsResponse = {
  table: string;
  columns: Array<{ name: string; type: string; redacted: boolean }>;
  rows: Array<Record<string, unknown>>;
  limit: number;
  offset: number;
  total: number;
};
type Request = (path: string, method?: string, body?: unknown) => Promise<any>;

const PROVIDERS: Array<{ id: ProviderId; label: string; model: string }> = [
  { id: 'groq', label: 'Groq', model: 'openai/gpt-oss-20b' },
  { id: 'openai', label: 'OpenAI', model: 'gpt-4o-mini' },
  { id: 'gemini', label: 'Google Gemini', model: 'gemini-3.8-flash' },
  { id: 'anthropic', label: 'Anthropic', model: 'claude-haiku-4-5' },
];

function formatBytes(value?: number | string) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let amount = bytes / 1024;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index += 1; }
  return amount.toFixed(2) + ' ' + units[index];
}

function formatSignedBytes(value: number) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0 B';
  return (value > 0 ? '+' : '−') + formatBytes(Math.abs(value));
}

function displayValue(value: unknown) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function DatabaseAiCenter({ request, dashboardKey }: { request: Request; dashboardKey: string }) {
  const [overview, setOverview] = useState<DbOverview | null>(null);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [columnStorage, setColumnStorage] = useState<{ table: string; columns: ColumnStorage[]; note: string } | null>(null);
  const [history, setHistory] = useState<DbHistory[]>([]);
  const [tableGrowth, setTableGrowth] = useState<TableGrowth[]>([]);
  const [historyMessage, setHistoryMessage] = useState('');
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [provider, setProvider] = useState<ProviderId>('groq');
  const [model, setModel] = useState('openai/gpt-oss-20b');
  const [apiKey, setApiKey] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [rows, setRows] = useState<RowsResponse | null>(null);
  const [selectedTable, setSelectedTable] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!dashboardKey) return;
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      request('/api/dashboard/database/overview'),
      request('/api/dashboard/database/tables'),
      request('/api/dashboard/ai-settings'),
      request('/api/dashboard/database/history'),
    ]);
    if (results[0].status === 'fulfilled') setOverview(results[0].value as DbOverview);
    else setError(results[0].reason instanceof Error ? results[0].reason.message : 'Database status could not be loaded.');
    if (results[1].status === 'fulfilled') setTables(Array.isArray(results[1].value.tables) ? results[1].value.tables : []);
    if (results[3].status === 'fulfilled') {
      setHistory(Array.isArray(results[3].value.history) ? results[3].value.history : []);
      setTableGrowth(Array.isArray(results[3].value.fastest_growing_tables) ? results[3].value.fastest_growing_tables : []);
      setHistoryMessage(String(results[3].value.message || ''));
    }
    if (results[2].status === 'fulfilled') {
      const next = results[2].value.settings as AiSettings;
      setSettings(next);
      setEnabled(next.enabled);
      setProvider(next.activeProvider);
      setModel(next.providers?.[next.activeProvider]?.model || PROVIDERS.find(item => item.id === next.activeProvider)?.model || '');
    }
    setLoading(false);
  }, [dashboardKey, request]);

  const loadColumnStorage = useCallback(async (tableName: string) => {
    setColumnStorage(null);
    setError('');
    try {
      const payload = await request('/api/dashboard/database/tables/' + encodeURIComponent(tableName) + '/columns');
      setColumnStorage({ table: String(payload.table || tableName), columns: Array.isArray(payload.columns) ? payload.columns : [], note: String(payload.note || '') });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Column storage estimates could not be loaded.');
    }
  }, [request]);

  const loadRows = useCallback(async (tableName: string, offset = 0) => {
    setSelectedTable(tableName);
    setRows(null);
    setError('');
    try {
      const payload = await request('/api/dashboard/database/tables/' + encodeURIComponent(tableName) + '/rows?limit=25&offset=' + offset);
      setRows(payload as RowsResponse);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not inspect table records.');
    }
  }, [request]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const changeProvider = (next: ProviderId) => {
    setProvider(next);
    setModel(settings?.providers?.[next]?.model || PROVIDERS.find(item => item.id === next)?.model || '');
    setApiKey('');
  };

  const saveSettings = async () => {
    setSaving(true);
    setError('');
    setStatus('');
    try {
      const payload = await request('/api/dashboard/ai-settings', 'POST', {
        activeProvider: provider,
        provider,
        enabled,
        model,
        apiKey,
      });
      setSettings(payload.settings as AiSettings);
      setApiKey('');
      setStatus('AI settings saved. Provider keys are encrypted before storage in Neon.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const clearKey = async () => {
    if (!window.confirm('Remove the saved API key for ' + (PROVIDERS.find(item => item.id === provider)?.label || provider) + '?')) return;
    setSaving(true);
    setError('');
    try {
      const payload = await request('/api/dashboard/ai-settings', 'POST', {
        activeProvider: provider, provider, enabled, model, clearKey: true,
      });
      setSettings(payload.settings as AiSettings);
      setApiKey('');
      setStatus('Saved API key removed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The saved key could not be removed.');
    } finally {
      setSaving(false);
    }
  };

  const testProvider = async () => {
    setTesting(true);
    setError('');
    setStatus('');
    try {
      const payload = await request('/api/dashboard/ai-settings/test', 'POST', {});
      setStatus(String(payload.message || 'Provider test succeeded.'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Provider test failed.');
    } finally {
      setTesting(false);
    }
  };

  const db = overview?.database;
  const usage = overview?.usage;
  const selectedProviderStatus = settings?.providers?.[provider];

  return <div className="ops-database-ai">
    <section className="ops-panel">
      <header className="ops-panel-head"><div><p>NEON / DATABASE</p><h3>Database status & usage</h3></div><Database size={18}/></header>
      <div className="ops-button-row">
        <button type="button" className="ops-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/>{loading ? 'Refreshing…' : 'Refresh status'}</button>
        <span className={'ops-local-badge'}>{db?.reachable ? <CheckCircle2 size={12}/> : <AlertTriangle size={12}/>} {db?.reachable ? 'Database reachable' : db ? 'Database unavailable' : 'Checking database'}</span>
      </div>
      {error && <p className="ops-health-error" role="alert">{error}</p>}
      <div className="ops-status-row"><span>Database / role</span><b>{db?.reachable ? (db.database || '—') + ' / ' + (db.role || '—') : '—'}</b></div>
      <div className="ops-status-row"><span>Database size</span><b>{db?.reachable ? formatBytes(db.database_size_bytes) : '—'}</b></div>
      <div className="ops-status-row"><span>Connections</span><b>{db?.reachable ? String(db.active_connections ?? '—') + ' / ' + String(db.max_connections ?? '—') : '—'}</b></div>
      <div className="ops-status-row"><span>Public tables</span><b>{db?.reachable ? String(db.table_count ?? '—') : '—'}</b></div>
      <div className="ops-status-row"><span>Last check</span><b>{db?.checked_at ? new Date(db.checked_at).toLocaleString() : 'Not available'}</b></div>
      {!db?.reachable && db?.error && <p className="ops-health-error" role="status">{db.error}</p>}
      {db?.reachable && Boolean(db.largest_tables?.length) && <>
        <h4 className="ops-subheading">Largest tables</h4>
        {db.largest_tables?.slice(0, 5).map(table => <div className="ops-status-row" key={table.table}><span>{table.table}<small className="ops-table-meta">{Number(table.estimated_rows || 0).toLocaleString()} estimated rows</small></span><b>{formatBytes(table.total_size_bytes)}</b></div>)}
      </>}
      <h4 className="ops-subheading">Neon billed usage</h4>
      {usage?.available ? <>
        <div className="ops-status-row"><span>Public network transfer (month)</span><b>{formatBytes(usage.publicNetworkTransferBytes)}</b></div>
        <div className="ops-status-row"><span>Private network transfer (month)</span><b>{formatBytes(usage.privateNetworkTransferBytes)}</b></div>
        <div className="ops-status-row"><span>Storage usage (byte-hours)</span><b>{Number(usage.storageBytesMonth || 0).toLocaleString()} byte-hours</b></div>
        <div className="ops-status-row"><span>Compute unit seconds</span><b>{Number(usage.computeUnitSeconds || 0).toLocaleString()}</b></div>
      </> : <p className="ops-footnote">{usage?.message || 'Billed usage metrics are not available yet.'}</p>}
      <p className="ops-footnote">Neon usage data may lag by about 15 minutes. This panel refreshes only when opened or manually refreshed; it does not poll the database.</p>
    </section>

    <section className="ops-panel">
      <header className="ops-panel-head"><div><p>STORAGE / TRENDS</p><h3>Database growth history</h3></div><Activity size={18}/></header>
      <p className="ops-copy">Snapshots are captured at most every 6 hours and retained for 30 days. History begins after the first successful check; old history is not reconstructed.</p>
      {historyMessage && <p className="ops-footnote">{historyMessage}</p>}
      {history.length > 0 ? <>
        <div className="ops-status-row"><span>Earliest snapshot</span><b>{new Date(history[0].captured_at).toLocaleString()}</b></div>
        <div className="ops-status-row"><span>Latest snapshot</span><b>{new Date(history[history.length - 1].captured_at).toLocaleString()}</b></div>
        <div className="ops-status-row"><span>Recorded size change</span><b>{formatSignedBytes(Number(history[history.length - 1].database_size_bytes) - Number(history[0].database_size_bytes))}</b></div>
      </> : <p className="ops-footnote">No snapshots recorded yet. Refresh the database status while the database is reachable to start history.</p>}
      <h4 className="ops-subheading">Fastest-growing tables (30 days)</h4>
      {tableGrowth.length ? tableGrowth.slice(0, 8).map(item => <div className="ops-status-row" key={item.table}><span>{item.table}<small className="ops-table-meta">{formatBytes(item.first_size_bytes)} → {formatBytes(item.latest_size_bytes)}</small></span><b>{formatSignedBytes(Number(item.growth_bytes))}</b></div>) : <p className="ops-footnote">Growth rankings appear after at least two snapshots.</p>}
    </section>

    <section className="ops-panel">
      <header className="ops-panel-head"><div><p>AI / PROVIDERS</p><h3>AI configuration</h3></div><Cpu size={18}/></header>
      <p className="ops-copy">Choose a provider and model, manage its key, and enable or disable AI without editing Render variables for every change.</p>
      <label className="ops-check"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)}/> Enable AI replies</label>
      <label className="ops-label">Active provider
        <select value={provider} onChange={event => changeProvider(event.target.value as ProviderId)}>
          {PROVIDERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="ops-label">Model ID
        <input value={model} maxLength={120} onChange={event => setModel(event.target.value)} placeholder="Provider model ID"/>
      </label>
      <label className="ops-label">API key
        <input type="password" autoComplete="new-password" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder={selectedProviderStatus?.configured ? 'Saved key is hidden — leave blank to keep it' : 'Enter provider API key'} />
      </label>
      <div className="ops-status-row"><span>Saved key</span><b>{selectedProviderStatus?.configured ? 'Configured · hidden' : 'Not configured'}</b></div>
      <div className="ops-status-row"><span>Stored configuration</span><b>{settings?.configured ? 'Encrypted settings present' : 'Using environment defaults until saved'}</b></div>
      <div className="ops-button-row">
        <button type="button" className="ops-button" onClick={() => void saveSettings()} disabled={saving || !dashboardKey || !model.trim()}><ShieldCheck size={14}/>{saving ? 'Saving…' : 'Save settings'}</button>
        <button type="button" className="ops-button ops-button-muted" onClick={() => void testProvider()} disabled={testing || saving || !settings?.configured || !selectedProviderStatus?.configured}><Zap size={14}/>{testing ? 'Testing…' : 'Test provider'}</button>
        <button type="button" className="ops-button ops-button-muted" onClick={() => void clearKey()} disabled={saving || !selectedProviderStatus?.configured}><Trash2 size={14}/> Clear key</button>
      </div>
      <p className="ops-footnote"><KeyRound size={12} style={{ display: 'inline', verticalAlign: 'middle' }}/> Keys are encrypted server-side with AES-256-GCM. The encryption key stays in Render environment variables; keys are never returned to this page or saved in browser storage.</p>
      {status && <p className="ops-footnote" role="status">{status}</p>}
    </section>

    <section className="ops-panel">
      <header className="ops-panel-head"><div><p>POSTGRES / INSPECTOR</p><h3>Tables & records</h3></div><Activity size={18}/></header>
      <p className="ops-copy">Read-only inspection of public-schema tables. Credential/session tables are restricted and sensitive columns are redacted.</p>
      <div className="ops-table-list">
        {tables.map(table => <div className="ops-status-row" key={table.name}>
          <span><b>{table.name}</b><small className="ops-table-meta">{Number(table.estimated_rows || 0).toLocaleString()} estimated rows · {formatBytes(table.total_size_bytes)}</small></span>
          {table.restricted
            ? <span className="ops-footnote">Restricted</span>
            : <div className="ops-button-row"><button type="button" className="ops-button ops-button-muted" onClick={() => void loadColumnStorage(table.name)} disabled={loading}>Storage</button><button type="button" className="ops-button ops-button-muted" onClick={() => void loadRows(table.name)} disabled={loading}>Inspect</button></div>}
        </div>)}
        {!tables.length && <p className="ops-footnote">Table list unavailable until the database is reachable.</p>}
      </div>
      {columnStorage && <div className="ops-table-inspector">
        <div className="ops-button-row"><h4 className="ops-subheading">{columnStorage.table} · column estimates</h4><span className="ops-footnote">Approximate</span></div>
        <div className="ops-table-scroll"><table className="ops-data-table">
          <thead><tr><th>Column</th><th>Type</th><th>Avg width</th><th>Nulls</th><th>Estimated data</th></tr></thead>
          <tbody>{columnStorage.columns.map(column => <tr key={column.name}><td>{column.name}</td><td>{column.type}</td><td>{formatBytes(column.average_width_bytes)}</td><td>{(Number(column.null_fraction || 0) * 100).toFixed(1)}%</td><td>{formatBytes(column.estimated_data_bytes)}</td></tr>)}</tbody>
        </table></div>
        <p className="ops-footnote">{columnStorage.note} Per-column estimates are not exact on-disk allocations and won't sum perfectly to table size.</p>
      </div>}
      {rows && selectedTable && <div className="ops-table-inspector">
        <div className="ops-button-row"><h4 className="ops-subheading">{rows.table}</h4><span className="ops-footnote">{rows.total.toLocaleString()} rows</span></div>
        <div className="ops-table-scroll"><table className="ops-data-table">
          <thead><tr>{rows.columns.map(column => <th key={column.name}>{column.name}{column.redacted ? ' *' : ''}</th>)}</tr></thead>
          <tbody>{rows.rows.map((row, index) => <tr key={rows.offset + index}>{rows.columns.map(column => <td key={column.name}><span title={displayValue(row[column.name])}>{displayValue(row[column.name])}</span></td>)}</tr>)}</tbody>
        </table></div>
        {!rows.rows.length && <p className="ops-footnote">No records on this page.</p>}
        <div className="ops-button-row">
          <button type="button" className="ops-button ops-button-muted" onClick={() => void loadRows(rows.table, Math.max(0, rows.offset - rows.limit))} disabled={rows.offset === 0}><ChevronLeft size={13}/> Previous</button>
          <span className="ops-footnote">{rows.offset + 1}–{Math.min(rows.offset + rows.rows.length, rows.total)} of {rows.total}</span>
          <button type="button" className="ops-button ops-button-muted" onClick={() => void loadRows(rows.table, rows.offset + rows.limit)} disabled={rows.offset + rows.limit >= rows.total}><ChevronRight size={13}/> Next</button>
        </div>
        <p className="ops-footnote">* Credential-like columns are redacted by the server. Record pages are limited to 25 rows.</p>
      </div>}
    </section>
  </div>;
}
