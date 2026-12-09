import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, Archive, Check, Clock3, Command,
  Copy, Database, Download, GitBranch, MapPin, Palette, Play, RotateCcw, Save, ShieldCheck, Smile, Square, Users
} from 'lucide-react';
import GroupManager from './GroupManager';
import DashboardModerationActions from './DashboardModerationActions';
import LiveChat from './LiveChat';
import GroupProfileCard from './GroupProfileCard';
import AntiSpamCard from './AntiSpamCard';
import RaidShieldCard from './RaidShieldCard';
import DatabaseAiCenter from './DatabaseAiCenter';
import AutoWelcomePanel from './AutoWelcomePanel';
import BurstRoastPanel from './BurstRoastPanel';
import TrollControlCatalog from './TrollControlCatalog';
import JaidenBanatEditor from './JaidenBanatEditor';
import SecurityPanel from './SecurityPanel';
import MessengerProxyMonitor from './MessengerProxyMonitor';
import MessengerEngineControl from './MessengerEngineControl';
import PlatformRuntimePanel from './PlatformRuntimePanel';
import './OperationsHubHealth.css';

type Appearance = { theme: 'eclipse' | 'gold' | 'nebula' | 'custom'; background: string; overlay: number; accent: string; glass: number; compact: boolean };
type Group = { thread_id: string; name: string; participant_count: number; last_seen_at: string | null; bot_enabled?: boolean; roast_enabled?: boolean; slash_pool_enabled?: boolean; fun_enabled?: boolean; target_user_id?: string | null; target_name?: string | null; bang_enabled?: boolean; jaiden_interval_seconds?: number; jaiden_cooldown_mode?: 'extend' | 'queue' | 'ignore'; jaiden_reply_mode?: 'always' | 'random'; jaiden_typing_enabled?: boolean; target_set_at?: string | null; archived?: boolean; left?: boolean };
type GroupMember = { user_id: string; name: string };
type Job = { status: string; nickname?: string; interval_seconds?: number; started_at?: string; finished_at?: string; error?: string | null };
type AuditRow = { message: string; at: string };
type LiveEvent = { id: string; type: string; message: string; created_at: string; meta?: Record<string, unknown> };
type DeliveryBucket = { hour: string; sent: number; failed: number; avgLatencyMs: number };
type DeliveryAnalytics = {
  generated_at: string;
  hours: number;
  retention_hours: number;
  retention_limit: number;
  sample_count: number;
  sent: number;
  failed: number;
  success_rate: number | null;
  avg_latency_ms: number;
  lifetime: { sent: number; failed: number };
  failure_codes: Record<string, number>;
  last_failure: { at: string; code: string; elapsed_ms: number; attachment: boolean } | null;
  hourly: DeliveryBucket[];
  note: string;
};
type LiveChatStats = {
  ok: boolean;
  active_threads: number;
  buffered_messages: number;
  max_threads: number;
  max_messages_per_thread: number;
  rss_mb: number;
  heap_used_mb: number;
  heap_total_mb: number;
  checked_at: string;
};
type LiveHealth = {
  ok: boolean;
  botDisabled?: boolean;
  botPaused?: boolean;
  uptime?: number;
  database?: boolean | null;
  timestamp?: string;
  watchdog?: {
    ok?: boolean;
    mode?: string;
    messengerConnected?: boolean;
    listenerActivityAgeMs?: number;
    eventLoopAgeMs?: number;
    consecutiveFailures?: number;
    startupGrace?: boolean;
  };
};

// Keep identical concurrent requests from triggering duplicate network actions.
const inFlightDashboardRequests = new Map<string, Promise<unknown>>();
const DASHBOARD_REQUEST_TIMEOUT_MS = 15000;

const API_URL = String(import.meta.env.VITE_ECLIPSE_API_URL || '').replace(/\/$/, '');
const APPEARANCE_KEY = 'eclipse-dashboard-appearance-v1';
const AUDIT_KEY = 'eclipse-dashboard-local-audit-v1';
const defaults: Appearance = { theme: 'eclipse', background: '#050509', overlay: 76, accent: '#a994c7', glass: 78, compact: false };
const THEME_PRESETS = [
  { id: 'eclipse' as const, name: 'Eclipse Dark', background: '#050509', accent: '#a994c7', description: 'The original deep-black ECLIPSE look.' },
  { id: 'gold' as const, name: 'Obsidian Gold', background: '#090909', accent: '#c9a45c', description: 'Black surfaces with warm gold accents.' },
  { id: 'nebula' as const, name: 'Nebula', background: '#100d1c', accent: '#9b86e8', description: 'Deep violet with a soft cosmic accent.' },
];

function readAppearance(): Appearance {
  try {
    const value = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || 'null');
    return value && typeof value === 'object' ? { ...defaults, ...value } : defaults;
  } catch { return defaults; }
}

function audit(message: string) {
  try {
    const current = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]');
    const next = [{ message, at: new Date().toISOString() }, ...(Array.isArray(current) ? current : [])].slice(0, 50);
    localStorage.setItem(AUDIT_KEY, JSON.stringify(next));
  } catch { /* Local history is best-effort. */ }
}

function Panel({ title, eyebrow, icon: Icon, children }: {
  title: string; eyebrow: string; icon: typeof Activity; children: React.ReactNode;
}) {
  return <section className="ops-panel">
    <header className="ops-panel-head"><div><p>{eyebrow}</p><h3>{title}</h3></div><Icon size={18} /></header>
    {children}
  </section>;
}


function MessengerProxySettings({ request, authenticated }: {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  authenticated: boolean;
}) {
  const [settings, setSettings] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Loading Messenger network mode…");

  const refresh = useCallback(async () => {
    if (!authenticated) {
      setStatus("Owner authentication is required to manage Messenger network mode.");
      return;
    }
    try {
      const payload = await request("/api/dashboard/messenger-proxy/settings");
      setSettings(payload);
      setStatus(payload.restart_required
        ? "Saved mode differs from the active mode. Restart Render to apply it."
        : "Saved mode is active.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load Messenger network mode.");
    }
  }, [authenticated, request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const save = async (enabled: boolean) => {
    if (busy || !authenticated) return;
    setBusy(true);
    setStatus("Saving network mode…");
    try {
      const payload = await request("/api/dashboard/messenger-proxy/settings", "PUT", { enabled });
      await refresh();
      setStatus(payload.message || "Network mode saved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save Messenger network mode.");
    } finally {
      setBusy(false);
    }
  };

  const enabled = settings?.enabled !== false;
  const activeEnabled = settings?.active_enabled !== false;
  return <Panel title="Messenger proxy" eyebrow="NETWORK ROUTING" icon={ShieldCheck}>
    <p className="ops-copy">Choose how Messenger login, HTTPS requests and the MQTT listener connect. Proxy is the default and stays enabled unless you deliberately switch it off.</p>
    <div className="ops-status-row"><span>Selected mode</span><b>{enabled ? "PROXY" : "RENDER DIRECT"}</b></div>
    <div className="ops-status-row"><span>Currently active</span><b>{activeEnabled ? "PROXY" : "RENDER DIRECT"}</b></div>
    <div className="ops-button-row" style={{marginTop:12}}>
      <button type="button" className="ops-button" onClick={() => void save(!enabled)} disabled={!authenticated || busy || !settings}>
        {busy ? <Clock3 size={14}/> : <Activity size={14}/>}
        {busy ? "Saving…" : enabled ? "Disable proxy" : "Enable proxy"}
      </button>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={busy}>
        <RotateCcw size={13}/> Refresh
      </button>
    </div>
    {settings?.restart_required && <p className="ops-footnote" role="status">A Render service restart is required. The current Messenger listener will keep using its existing network until restart.</p>}
    <p className="ops-footnote" role="status">{status}</p>
    <p className="ops-footnote">Proxy OFF deliberately uses Render’s outbound IP. It is never an automatic fallback. Proxy ON fails closed if the configured proxy cannot be reached.</p>
  </Panel>;
}


function JaidenForceCountdownPanel({ request, enabled, authenticated, threadId, groupName }: {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  enabled: boolean;
  authenticated: boolean;
  threadId: string;
  groupName: string;
}) {
  const [status, setStatus] = useState<any>({ active: false });
  const [message, setMessage] = useState("Choose a group with a configured Jaiden target.");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!enabled || !threadId) { setStatus({ active: false }); return; }
    try {
      const payload = await request('/api/dashboard/jaiden-target-countdown/live?thread_id=' + encodeURIComponent(threadId));
      setStatus(payload.status || { active: false });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load countdown status.');
    }
  }, [enabled, threadId, request]);
  useEffect(() => {
    void refresh();
    if (!enabled || !threadId) return;
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [refresh, enabled, threadId]);
  const forceStart = async () => {
    if (!threadId || busy) return;
    if (!window.confirm('Start a forced 1–100 countdown in "' + groupName + '" now? It will ignore the selected target’s messages and continue at 2-second intervals until completion or you stop it.')) return;
    setBusy(true);
    setMessage('Starting forced countdown…');
    try {
      const payload = await request('/api/dashboard/jaiden-target-countdown/force-start', 'POST', { thread_id: threadId });
      setStatus(payload.status || { active: true, forced: true, completedCount: 0 });
      setMessage('Forced countdown started. Target activity will be ignored until this run ends.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start forced countdown.');
    } finally { setBusy(false); void refresh(); }
  };
  const forceStop = async () => {
    if (!threadId || busy) return;
    if (!window.confirm('Stop this countdown now and post a partial Lapag Resibo in the selected group?')) return;
    setBusy(true);
    setMessage('Stopping countdown and posting partial resibo…');
    try {
      const payload = await request('/api/dashboard/jaiden-target-countdown/force-stop', 'POST', { thread_id: threadId });
      setMessage(payload.message || 'Countdown stopped and partial resibo posted.');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not stop the countdown.');
    } finally { setBusy(false); }
  };
  const active = Boolean(status.active);
  const count = Math.max(0, Math.min(100, Number(status.completedCount || 0)));
  return <section className="ops-panel" style={{gridColumn:'1 / -1',borderColor:'rgba(225,29,72,.28)'}}>
    <header className="ops-panel-head"><div><p>JAIDEN TARGET / MANUAL CONTROL</p><h3>Force countdown</h3></div><Activity size={18}/></header>
    <p className="ops-copy">Start the 1–100 sequence immediately without waiting for five minutes of inactivity. A forced run ignores the selected target’s messages—even if they are online or actively chatting—and keeps the normal 2-second interval.</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,marginTop:14}}>
      <div style={{padding:13,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.025)'}}>
        <p className="ops-eyebrow">SELECTED GROUP</p><strong style={{fontSize:13}}>{groupName || 'No group selected'}</strong>
        <p className="ops-footnote" style={{overflowWrap:'anywhere'}}>{threadId || 'Choose a group in Group controls.'}</p>
      </div>
      <div style={{padding:13,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.025)'}}>
        <p className="ops-eyebrow">LIVE PROGRESS</p><strong style={{fontSize:22,fontVariantNumeric:'tabular-nums'}}>{active ? count + ' / 100' : '—'}</strong>
        <div style={{height:6,background:'rgba(255,255,255,.09)',borderRadius:99,overflow:'hidden',marginTop:9}}><div style={{height:'100%',width:(active ? count : 0) + '%',background:'#c75a6a',transition:'width .25s ease'}}/></div>
        <p className="ops-footnote">{active ? (status.forced ? 'FORCED RUN · target activity ignored' : status.status || 'Countdown active') : 'No active countdown reported for this group.'}</p>
      </div>
    </div>
    <div className="ops-button-row" style={{marginTop:14}}>
      <button type="button" className="ops-button" onClick={() => void forceStart()} disabled={!authenticated || !threadId || busy || active}><Play size={14}/>{busy ? 'Working…' : 'Force start 1–100'}</button>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void forceStop()} disabled={!authenticated || !threadId || busy || !active}><Square size={13}/> Stop & lapag resibo</button>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={!threadId || busy}><RotateCcw size={13}/> Refresh status</button>
    </div>
    <p className="ops-footnote" role="status">{message}</p>
  </section>;
}

type JaidenRecord = {
  id: number; thread_id: string; thread_name: string; target_user_id: string;
  target_name: string; result: 'WIN' | 'LOSE'; reason: string;
  started_at: string | number; ended_at: string | number; duration_seconds: string | number;
};
type JaidenRecordStats = {
  total?: number | string; wins?: number | string; losses?: number | string;
  unique_targets?: number | string; total_duration_seconds?: number | string;
  average_duration_seconds?: number | string; longest_duration_seconds?: number | string;
};
function formatEncounterDuration(value: number) {
  const seconds = Math.max(0, Math.floor(value || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours) return hours + 'h ' + minutes + 'm';
  if (minutes) return minutes + 'm ' + remainder + 's';
  return remainder + 's';
}
function JaidenRecordsOverview({ request, enabled }: {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  enabled: boolean;
}) {
  const [records, setRecords] = useState<JaidenRecord[]>([]);
  const [stats, setStats] = useState<JaidenRecordStats>({});
  const [status, setStatus] = useState('Connect the bot API to load saved encounter history.');
  const [loading, setLoading] = useState(false);
  const [clearingLosses, setClearingLosses] = useState(false);
  const [targetSearch, setTargetSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'ALL' | 'WIN' | 'LOSE'>('ALL');
  const [periodFilter, setPeriodFilter] = useState<'ALL' | '7' | '30' | '90'>('ALL');
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await request('/api/dashboard/jaiden-target-countdown/records?limit=100');
      setRecords(Array.isArray(payload.records) ? payload.records : []);
      setStats(payload.stats || {});
      setStatus('Live records · synced from the bot database');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load encounter history.');
    } finally { setLoading(false); }
  }, [request]);
  const clearLossHistory = useCallback(async () => {
    const currentLosses = Number(stats.losses || 0);
    if (!currentLosses || clearingLosses) return;
    const confirmed = window.confirm('Permanently delete all ' + currentLosses + ' LOSE records? This cannot be undone. WIN records will be kept.');
    if (!confirmed) return;
    setClearingLosses(true);
    try {
      const payload = await request('/api/dashboard/jaiden-target-countdown/records/losses', 'DELETE');
      if (!payload?.ok) throw new Error(payload?.error || 'Could not clear loss history.');
      await refresh();
      setStatus('Permanently deleted ' + Number(payload.deleted || 0) + ' loss record(s). WIN history was preserved.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not clear loss history.');
    } finally { setClearingLosses(false); }
  }, [request, refresh, stats.losses, clearingLosses]);
  useEffect(() => { if (enabled) void refresh(); }, [enabled, refresh]);
  const wins = Number(stats.wins || 0);
  const losses = Number(stats.losses || 0);
  const total = wins + losses;
  const winRate = total ? Math.round((wins / total) * 100) : 0;
  const filteredRecords = records.filter(record => {
    const query = targetSearch.trim().toLowerCase();
    const matchesTarget = !query || [record.target_name, record.target_user_id, record.thread_name, record.thread_id]
      .some(value => String(value || '').toLowerCase().includes(query));
    const matchesResult = resultFilter === 'ALL' || record.result === resultFilter;
    const age = Date.now() - new Date(Number(record.ended_at)).getTime();
    const matchesPeriod = periodFilter === 'ALL' || (Number.isFinite(age) && age <= Number(periodFilter) * 86400000);
    return matchesTarget && matchesResult && matchesPeriod;
  });
  const targetLeaderboard = Object.values(records.reduce<Record<string, { name: string; count: number; wins: number; losses: number; duration: number }>>((map, record) => {
    const key = record.target_user_id || record.target_name || 'unknown';
    const current = map[key] || { name: record.target_name || 'Unknown target', count: 0, wins: 0, losses: 0, duration: 0 };
    current.count += 1;
    current.wins += record.result === 'WIN' ? 1 : 0;
    current.losses += record.result === 'LOSE' ? 1 : 0;
    current.duration += Number(record.duration_seconds || 0);
    map[key] = current;
    return map;
  }, {})).sort((a, b) => b.count - a.count || b.losses - a.losses).slice(0, 5);
  const exportRecords = () => {
    const columns = ['target_name','target_user_id','result','reason','thread_name','thread_id','started_at','ended_at','duration_seconds'];
    const quote = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const csv = [columns.join(','), ...filteredRecords.map(record => columns.map(column => quote((record as unknown as Record<string, unknown>)[column])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'jaiden-target-encounters.csv';
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus('Exported ' + filteredRecords.length + ' filtered encounter records.');
  };
  const statCard = (label: string, value: string | number, detail: string, icon: React.ElementType) => {
    const Icon = icon;
    return <div style={{minWidth:0,padding:16,border:'1px solid rgba(255,255,255,.08)',borderRadius:12,background:'rgba(255,255,255,.025)'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',color:'#8c929e',fontSize:10,fontWeight:800,letterSpacing:'.12em'}}><span>{label}</span><Icon size={16} color="#c75a6a"/></div>
      <div style={{marginTop:12,font:'700 26px Manrope,sans-serif',color:'#f0f1f4'}}>{value}</div>
      <div style={{marginTop:4,color:'#777e8b',fontSize:11}}>{detail}</div>
    </div>;
  };
  return <section className="ops-panel" style={{gridColumn:'1 / -1'}}>
    <header className="ops-panel-head"><div><p>JAIDEN TARGET / RECORDS</p><h3>Encounter overview</h3></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={loading || clearingLosses}><RotateCcw size={13}/>{loading ? ' Syncing…' : ' Refresh records'}</button><button type="button" className="ops-button ops-button-muted" onClick={() => void clearLossHistory()} disabled={loading || clearingLosses || losses === 0} style={{borderColor:"rgba(228,154,164,.35)",color:"#e49aa4"}}><AlertTriangle size={13}/>{clearingLosses ? ' Clearing…' : ' Clear total losses'}</button></div></header>
    <p className="ops-copy">Permanent Auto Target history. Each encounter is stored once using the Messenger target ID and actual start/end timestamps.</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:10,marginTop:16}}>
      {statCard('TOTAL ENCOUNTERS',Number(stats.total || 0),'Saved target sessions',Activity)}
      {statCard('WINS',wins,'Completed countdowns',Check)}
      {statCard('LOSSES',losses,'Target returned before completion',AlertTriangle)}
      {statCard('UNIQUE TARGETS',Number(stats.unique_targets || 0),'Distinct Messenger IDs',Users)}
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10,marginTop:10}}>
      {statCard('WIN RATE',winRate + '%',total + ' recorded encounters',Activity)}
      {statCard('TOTAL DURATION',formatEncounterDuration(Number(stats.total_duration_seconds || 0)),'Combined encounter time',Clock3)}
      {statCard('AVERAGE DURATION',formatEncounterDuration(Number(stats.average_duration_seconds || 0)),'Per encounter',Clock3)}
      {statCard('LONGEST ENCOUNTER',formatEncounterDuration(Number(stats.longest_duration_seconds || 0)),'Personal record',Clock3)}
    </div>
    <div style={{marginTop:20}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:10,flexWrap:'wrap'}}><div><p className="ops-eyebrow">LATEST ACTIVITY</p><h3 style={{margin:0,font:'700 15px Manrope,sans-serif'}}>Encounter history</h3></div><div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><span className="ops-footnote">{filteredRecords.length} / {records.length} shown</span><button type="button" className="ops-button ops-button-muted" onClick={exportRecords} disabled={!filteredRecords.length}><Download size={13}/> Export CSV</button></div></div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8,marginBottom:12}}>
        <input aria-label="Search Jaiden encounters" value={targetSearch} onChange={event => setTargetSearch(event.target.value)} placeholder="Search target or group…" style={{minWidth:0,width:'100%',padding:'10px 11px',borderRadius:8,border:'1px solid rgba(255,255,255,.12)',background:'rgba(255,255,255,.035)',color:'#e8eaf0',fontSize:12}}/>
        <select aria-label="Filter encounter result" value={resultFilter} onChange={event => setResultFilter(event.target.value as typeof resultFilter)} style={{padding:'10px',borderRadius:8,border:'1px solid rgba(255,255,255,.12)',background:'#11141b',color:'#e8eaf0',fontSize:12}}><option value="ALL">All results</option><option value="WIN">Wins only</option><option value="LOSE">Losses only</option></select>
        <select aria-label="Filter encounter period" value={periodFilter} onChange={event => setPeriodFilter(event.target.value as typeof periodFilter)} style={{padding:'10px',borderRadius:8,border:'1px solid rgba(255,255,255,.12)',background:'#11141b',color:'#e8eaf0',fontSize:12}}><option value="ALL">All loaded dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
      </div>
      {filteredRecords.length ? <div style={{overflowX:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse',minWidth:560,fontSize:12}}>
          <thead><tr style={{color:'#858b98',textAlign:'left'}}>{['TARGET','RESULT','GROUP','DURATION','ENDED'].map(label=><th key={label} style={{padding:'10px 9px',borderBottom:'1px solid rgba(255,255,255,.09)',fontSize:9,letterSpacing:'.12em'}}>{label}</th>)}</tr></thead>
          <tbody>{filteredRecords.map(record=><tr key={record.id}>
            <td style={{padding:'12px 9px',borderBottom:'1px solid rgba(255,255,255,.055)'}}><strong>{record.target_name || 'Unknown target'}</strong><div style={{color:'#707784',fontSize:10,marginTop:3}}>ID · {record.target_user_id}</div></td>
            <td style={{padding:'12px 9px',borderBottom:'1px solid rgba(255,255,255,.055)'}}><span style={{color:record.result === 'WIN' ? '#8ccba6' : '#e49aa4',fontWeight:800,fontSize:10}}>{record.result}</span></td>
            <td style={{padding:'12px 9px',borderBottom:'1px solid rgba(255,255,255,.055)',color:'#aeb3be'}}>{record.thread_name || record.thread_id}</td>
            <td style={{padding:'12px 9px',borderBottom:'1px solid rgba(255,255,255,.055)',fontVariantNumeric:'tabular-nums'}}>{formatEncounterDuration(Number(record.duration_seconds || 0))}</td>
            <td style={{padding:'12px 9px',borderBottom:'1px solid rgba(255,255,255,.055)',color:'#8d94a1'}}>{new Date(Number(record.ended_at)).toLocaleString()}</td>
          </tr>)}</tbody>
        </table>
      </div> : <div style={{padding:22,border:'1px dashed rgba(255,255,255,.12)',borderRadius:10,color:'#858b98',fontSize:12,textAlign:'center'}}>No encounters match these filters. Clear the search or widen the date range.</div>}
    </div>
    <div style={{marginTop:18,display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:10}}>
      <div style={{padding:14,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.02)'}}>
        <p className="ops-eyebrow">TARGET INTELLIGENCE</p><h4 style={{margin:'4px 0 10px',font:'700 13px Manrope,sans-serif'}}>Most encountered targets</h4>
        {targetLeaderboard.length ? targetLeaderboard.map((target,index)=><div key={target.name + index} style={{display:'flex',justifyContent:'space-between',gap:8,padding:'7px 0',borderTop:'1px solid rgba(255,255,255,.055)',fontSize:11}}><span style={{color:'#c5c9d2'}}>{index + 1}. {target.name}<small style={{display:'block',color:'#737b89',marginTop:2}}>{target.wins} wins · {target.losses} losses</small></span><strong>{target.count} runs</strong></div>) : <p className="ops-footnote">Leaderboard appears after encounters are recorded.</p>}
      </div>
      <div style={{padding:14,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.02)'}}>
        <p className="ops-eyebrow">DATA COVERAGE</p><h4 style={{margin:'4px 0 10px',font:'700 13px Manrope,sans-serif'}}>History snapshot</h4>
        <div className="ops-status-row"><span>Loaded records</span><b>{records.length}</b></div>
        <div className="ops-status-row"><span>Targets in snapshot</span><b>{new Set(records.map(record => record.target_user_id)).size}</b></div>
        <div className="ops-status-row"><span>Oldest loaded encounter</span><b>{records.length ? new Date(Math.min(...records.map(record => Number(record.ended_at)))).toLocaleDateString() : '—'}</b></div>
        <p className="ops-footnote">The overview totals are lifetime database aggregates; filters apply to the latest 100 loaded records.</p>
      </div>
    </div>
    <p className="ops-footnote" role="status" style={{marginTop:12}}>{status}</p>
  </section>;
}


export default function OperationsHub({
  dashboardKey,
  authenticated = false,
  events = [],
  globalBanatBusy = false,
  onDisableAllBanat,
}: {
  dashboardKey: string;
  authenticated?: boolean;
  events?: LiveEvent[];
  globalBanatBusy?: boolean;
  onDisableAllBanat?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'status' | 'groups' | 'nicknames' | 'moderation' | 'activity' | 'jaiden' | 'system' | 'preferences' | 'database-ai' | 'auto-welcome' | 'burst-roast' | 'security' | 'spotify' | 'platforms'>('status');
  const [nickname, setNickname] = useState('akobudoy');
  const [interval, setInterval] = useState(10);
  const [removeNNInterval, setRemoveNNInterval] = useState(10);
  const [massSetNNCompletionMessage, setMassSetNNCompletionMessage] = useState('wagpaletnnmgataba');
  const [massSetNNCompletionStatus, setMassSetNNCompletionStatus] = useState('Loading saved finish message…');
  const [massSetNNCompletionBusy, setMassSetNNCompletionBusy] = useState(false);
  const [setNNMode, setSetNNMode] = useState<'mass' | 'single' | 'remove'>('mass');
  const [removeNNJob, setRemoveNNJob] = useState<Job | null>(null);
  const [removeNNStatus, setRemoveNNStatus] = useState('Choose a group, then start mass nickname removal.');
  const [singleNickname, setSingleNickname] = useState('');
  const [singleNicknameTargetId, setSingleNicknameTargetId] = useState('');
  const [singleNicknameMemberQuery, setSingleNicknameMemberQuery] = useState('');
  const [singleNicknameStatus, setSingleNicknameStatus] = useState('Choose a group and one member to change only that member’s nickname.');
  const [command, setCommand] = useState('!help');
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  const [appearanceReady, setAppearanceReady] = useState(false);
  const [reactionConfig, setReactionConfig] = useState({ owner_messages: true, eclipse_messages: true, reaction: '😆' });
  const [reactionSaved, setReactionSaved] = useState(false);
  const [reactionSyncStatus, setReactionSyncStatus] = useState('Loading reaction engine settings…');
  const [appearanceSyncStatus, setAppearanceSyncStatus] = useState('Appearance is saved in this browser.');
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [chatFor, setChatFor] = useState<Group | null>(null);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [groupMembersStatus, setGroupMembersStatus] = useState('Choose a group to load its members.');
  const [memberDiagnostics, setMemberDiagnostics] = useState<Record<string, unknown> | null>(null);
  const [memberDiagnosticsStatus, setMemberDiagnosticsStatus] = useState('');
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [selectedBangEnabled, setSelectedBangEnabled] = useState(false);
  const [jaidenIntervalSeconds, setJaidenIntervalSeconds] = useState(3);
  const [jaidenCooldownMode, setJaidenCooldownMode] = useState<'extend' | 'queue' | 'ignore'>('extend');
  const [jaidenReplyMode, setJaidenReplyMode] = useState<'always' | 'random'>('always');
  const [jaidenTypingEnabled, setJaidenTypingEnabled] = useState(true);
  const [targetStatus, setTargetStatus] = useState('Choose a group to manage its Banat target.');
  const [job, setJob] = useState<Job | null>(null);
  const [jobProgress, setJobProgress] = useState<{ total: number; next_index: number; blocked_until: number | null } | null>(null);
  const [groupStatus, setGroupStatus] = useState('Connecting to the bot…');
  const [groupCacheCleaning, setGroupCacheCleaning] = useState(false);
  const [groupCacheStatus, setGroupCacheStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [deployment, setDeployment] = useState<{ configured: boolean; restart_enabled: boolean; message: string; version?: string | null; uptime_seconds?: number } | null>(null);
  const [deploymentStatus, setDeploymentStatus] = useState('Checking bot status…');
  const [liveHealth, setLiveHealth] = useState<LiveHealth | null>(null);
  const [healthCheckedAt, setHealthCheckedAt] = useState<string | null>(null);
  const [healthError, setHealthError] = useState('');
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [liveChatStats, setLiveChatStats] = useState<LiveChatStats | null>(null);
  const [liveChatStatsError, setLiveChatStatsError] = useState('');
  const [deliveryAnalytics, setDeliveryAnalytics] = useState<DeliveryAnalytics | null>(null);
  const [deliveryAnalyticsError, setDeliveryAnalyticsError] = useState('');
  const [eventQuery, setEventQuery] = useState('');
  const [eventType, setEventType] = useState<'all' | 'errors' | 'send-failed' | 'login-failed'>('errors');
  const [diagnosticStatus, setDiagnosticStatus] = useState('');
  const [locationStatus, setLocationStatus] = useState('Location has not been shared.');
  const [locationBusy, setLocationBusy] = useState(false);
  const [sharedLocation, setSharedLocation] = useState<{latitude:number;longitude:number;accuracy:number;captured_at?:string;expires_at?:string}|null>(null);
  const [commandStatus, setCommandStatus] = useState('Choose a group and a supported command.');
  const [apiError, setApiError] = useState('');
  const [countdownTemplate, setCountdownTemplate] = useState('WIN: {{WIN}}\nLOSE: {{LOSE}}\nREASON: {{REASON}}\nSTART: {{START}}\nEND: {{END}}');
  const [countdownReason, setCountdownReason] = useState('DI TUMAGOS SA HEV CHALLENGE, NA-OUTPLAY SA COUNTDOWN 😭');
  const [countdownCustomNickname, setCountdownCustomNickname] = useState('');
  const [countdownTargetName, setCountdownTargetName] = useState('');
  const [personalityEnabled, setPersonalityEnabled] = useState(true);
  const [newBanatEnabled, setNewBanatEnabled] = useState(true);
  const [openingTauntEnabled, setOpeningTauntEnabled] = useState(true);
  const [interleavedTauntsEnabled, setInterleavedTauntsEnabled] = useState(true);
  const [countdownSettingsStatus, setCountdownSettingsStatus] = useState('Open this panel to load the saved message.');
  const [countdownSettingsBusy, setCountdownSettingsBusy] = useState(false);

  const request = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    if (!API_URL) throw new Error('Set VITE_ECLIPSE_API_URL to the deployed bot API URL.');
    const csrfCookie = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('eclipse_dashboard_csrf='));
    let csrf = '';
    try { csrf = csrfCookie ? decodeURIComponent(csrfCookie.slice('eclipse_dashboard_csrf='.length)) : ''; } catch { csrf = ''; }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (dashboardKey) headers['X-ECLIPSE-DASHBOARD-KEY'] = dashboardKey;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) && csrf) headers['X-ECLIPSE-CSRF-TOKEN'] = csrf;
    const requestBody = body === undefined ? undefined : JSON.stringify(body);
    const requestKey = API_URL + ':' + dashboardKey + ':' + method.toUpperCase() + ':' + path + ':' + (requestBody || '');
    const existingRequest = inFlightDashboardRequests.get(requestKey);
    if (existingRequest) return existingRequest;
    const requestPromise = (async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), DASHBOARD_REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(API_URL + path, {
          method,
          headers,
          credentials: 'include',
          cache: 'no-store',
          body: requestBody,
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401 && !dashboardKey) window.dispatchEvent(new Event('eclipse-access-expired'));
          if (response.status === 404) throw new Error('This route is missing on the deployed bot. Redeploy mess-bot main and check the dashboard API URL.');
          throw new Error(String(payload.error || 'Bot API returned ' + response.status));
        }
        return payload;
      } catch (error) {
        if (controller.signal.aborted) throw new Error(method.toUpperCase() === 'GET' ? 'Request timed out after 15 seconds. Check the bot connection and retry.' : 'Request timed out after 15 seconds. The server may have received this action; check its current state before retrying.');
        if (error instanceof TypeError) throw new Error('Network connection failed. Check the bot API URL or connection and retry.');
        throw error;
      } finally {
        window.clearTimeout(timeoutId);
      }
    })();
    inFlightDashboardRequests.set(requestKey, requestPromise);
    try {
      return await requestPromise;
    } finally {
      if (inFlightDashboardRequests.get(requestKey) === requestPromise) inFlightDashboardRequests.delete(requestKey);
    }
  }, [dashboardKey]);

  useEffect(() => {
    if (activeTab !== 'jaiden' || !API_URL) return;
    let cancelled = false;
    setCountdownSettingsStatus('Loading saved countdown message…');
    void request('/api/dashboard/jaiden-target-countdown/settings').then(payload => {
      if (cancelled) return;
      const settings = payload.settings || {};
      if (typeof settings.template === 'string') setCountdownTemplate(settings.template);
      if (typeof settings.reason === 'string') setCountdownReason(settings.reason);
      if (typeof settings.customNickname === 'string') setCountdownCustomNickname(settings.customNickname);
      if (typeof settings.targetName === 'string') setCountdownTargetName(settings.targetName);
      if (typeof settings.personalityEnabled === 'boolean') setPersonalityEnabled(settings.personalityEnabled);
      if (typeof settings.newBanatEnabled === 'boolean') setNewBanatEnabled(settings.newBanatEnabled);
      if (typeof settings.openingTauntEnabled === 'boolean') setOpeningTauntEnabled(settings.openingTauntEnabled);
      if (typeof settings.interleavedTauntsEnabled === 'boolean') setInterleavedTauntsEnabled(settings.interleavedTauntsEnabled);
      setCountdownSettingsStatus('Saved settings loaded from the bot database.');
    }).catch(error => {
      if (!cancelled) setCountdownSettingsStatus(error instanceof Error ? error.message : 'Could not load countdown settings.');
    });
    return () => { cancelled = true; };
  }, [activeTab, dashboardKey, request]);

  useEffect(() => {
    if (!authenticated || !API_URL) {
      setMassSetNNCompletionStatus('Connect the bot API to load or save this message.');
      return;
    }
    let cancelled = false;
    void request('/api/dashboard/setnn/completion-message').then(payload => {
      if (cancelled) return;
      const message = payload.settings?.message;
      if (typeof message === 'string') setMassSetNNCompletionMessage(message);
      setMassSetNNCompletionStatus('Loaded saved Mass SetNN finish message.');
    }).catch(error => {
      if (!cancelled) setMassSetNNCompletionStatus(error instanceof Error ? error.message : 'Could not load finish message.');
    });
    return () => { cancelled = true; };
  }, [dashboardKey, request]);

  const saveMassSetNNCompletionMessage = async () => {
    setMassSetNNCompletionBusy(true);
    setMassSetNNCompletionStatus('Saving finish message…');
    try {
      const payload = await request('/api/dashboard/setnn/completion-message', 'PUT', {
        message: massSetNNCompletionMessage,
      });
      const message = payload.settings?.message;
      if (typeof message === 'string') setMassSetNNCompletionMessage(message);
      setMassSetNNCompletionStatus('Saved. This message is sent after Mass SetNN completes successfully.');
      setApiError('');
      recordAudit('Mass SetNN completion message saved');
    } catch (error) {
      setMassSetNNCompletionStatus(error instanceof Error ? error.message : 'Could not save finish message.');
    } finally {
      setMassSetNNCompletionBusy(false);
    }
  };

  const saveCountdownSettings = async () => {
    setCountdownSettingsBusy(true);
    setCountdownSettingsStatus('Saving countdown message…');
    try {
      const payload = await request('/api/dashboard/jaiden-target-countdown/settings', 'PUT', {
        template: countdownTemplate,
        reason: countdownReason,
        customNickname: countdownCustomNickname,
        targetName: countdownTargetName,
        personalityEnabled,
        newBanatEnabled,
        openingTauntEnabled,
        interleavedTauntsEnabled,
      });
      if (typeof payload.settings?.template === 'string') setCountdownTemplate(payload.settings.template);
      if (typeof payload.settings?.reason === 'string') setCountdownReason(payload.settings.reason);
      if (typeof payload.settings?.customNickname === 'string') setCountdownCustomNickname(payload.settings.customNickname);
      if (typeof payload.settings?.targetName === 'string') setCountdownTargetName(payload.settings.targetName);
      if (typeof payload.settings?.personalityEnabled === 'boolean') setPersonalityEnabled(payload.settings.personalityEnabled);
      if (typeof payload.settings?.newBanatEnabled === 'boolean') setNewBanatEnabled(payload.settings.newBanatEnabled);
      if (typeof payload.settings?.openingTauntEnabled === 'boolean') setOpeningTauntEnabled(payload.settings.openingTauntEnabled);
      if (typeof payload.settings?.interleavedTauntsEnabled === 'boolean') setInterleavedTauntsEnabled(payload.settings.interleavedTauntsEnabled);
      setCountdownSettingsStatus('Saved to the bot database. The next completed countdown will use this message.');
      setApiError('');
    } catch (error) {
      setCountdownSettingsStatus(error instanceof Error ? error.message : 'Could not save countdown settings.');
    } finally {
      setCountdownSettingsBusy(false);
    }
  };

  const refreshGroups = useCallback(async () => {
    if (!authenticated || !API_URL) {
      setGroupStatus(API_URL ? 'Unlock the dashboard to load groups.' : 'Set the bot API URL in the dashboard deployment settings.');
      return false;
    }
    try {
      const payload = await request('/api/dashboard/groups');
      const next = Array.isArray(payload.groups) ? payload.groups as Group[] : [];
      setGroups(next);
      setSelectedGroup(current => current && next.some(group => group.thread_id === current) ? current : (next[0]?.thread_id || ''));
      setGroupStatus(payload.messenger_connected === false
        ? (next.length
          ? 'Messenger is offline. Showing saved group settings; names and member details will refresh after Facebook login.'
          : 'Messenger is offline and no saved group settings were found yet. Facebook login is needed to discover groups.')
        : (next.length ? 'Group list updated.' : 'No group conversations have been seen by the live listener yet.'));
      setApiError('');
      return true;
    } catch (error) {
      setGroupStatus(error instanceof Error ? error.message : 'Could not load groups.');
      return false;
    }
  }, [authenticated, dashboardKey, request]);

  const forceCleanGroupCache = async () => {
    if (!authenticated || !API_URL) {
      setGroupCacheStatus(API_URL ? 'Unlock the dashboard before cleaning the group cache.' : 'Set the bot API URL in the dashboard deployment settings.');
      return;
    }
    if (!window.confirm('Force clean the group directory and reload the connected Messenger inbox? Groups not seen for 7 days will expire and stop reappearing from saved database history. Customized settings remain safely stored but expired groups stay hidden until they are seen in the live inbox again. Messenger must return a valid inbox before cleanup is allowed.')) return;

    setGroupCacheCleaning(true);
    setGroupCacheStatus('Refreshing the live Messenger inbox and expiring stale group history…');
    try {
      const payload = await request('/api/groups/clean-cache', 'POST');
      const refreshed = await refreshGroups();
      const removed = Math.max(0, Math.floor(Number(payload.removedCount) || 0));
      const expired = Math.max(0, Math.floor(Number(payload.expiredCount) || 0));
      const preserved = Math.max(0, Math.floor(Number(payload.preservedCount) || 0));
      const loaded = Math.max(0, Math.floor(Number(payload.loadedCount) || 0));
      const summary = 'Removed ' + removed + ' stale default records · Expired ' + expired + ' old GC history entries · Preserved ' + preserved + ' customized settings · Loaded ' + loaded + ' live groups · 7-day expiry';
      setGroupCacheStatus(refreshed ? summary : summary + ' · Refresh failed; use Refresh groups.');
      recordAudit('Force-cleaned ' + removed + ' stale default records and expired ' + expired + ' old GC history entries; preserved ' + preserved + ' customized settings; loaded ' + loaded + ' live groups');
    } catch (error) {
      setGroupCacheStatus(error instanceof Error ? error.message : 'Could not clean the group cache.');
    } finally {
      setGroupCacheCleaning(false);
    }
  };

  const archiveGroup = async (group: Group, archived: boolean) => {
    setBusy(true);
    setApiError('');
    try {
      const payload = await request(
        '/api/dashboard/groups/' + encodeURIComponent(group.thread_id) + '/archive',
        'POST',
        { archived },
      );
      setGroups(current => current.map(item => item.thread_id === group.thread_id
        ? { ...item, archived: payload.archived === true }
        : item));
      recordAudit((archived ? 'Archived ' : 'Restored ') + group.name);
      setGroupStatus(archived
        ? group.name + ' is archived and will be ignored by ECLIPSE.'
        : group.name + ' restored to the active group list.');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not update archive state.');
    } finally { setBusy(false); }
  };

  const leaveGroup = async (group: Group) => {
    // GroupManager provides an explicit consequence preview before invoking this action.
    setBusy(true);
    setApiError('');
    try {
      const payload = await request(
        '/api/dashboard/groups/' + encodeURIComponent(group.thread_id) + '/leave',
        'POST',
        {},
      );
      setGroups(current => current.map(item => item.thread_id === group.thread_id
        ? { ...item, archived: payload.archived === true, left: payload.left === true }
        : item));
      recordAudit('ECLIPSE left and archived ' + group.name);
      setGroupStatus('ECLIPSE left ' + group.name + ' and archived it.');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not leave this group.');
    } finally { setBusy(false); }
  };

  const toggleGroupSetting = async (
    group: Group,
    key: 'bot_enabled' | 'roast_enabled' | 'slash_pool_enabled' | 'fun_enabled',
    label: string,
  ) => {
    // Match the exact state shown by the controls, including the legacy defaults.
    const currentlyEnabled = key === 'slash_pool_enabled'
      ? group.slash_pool_enabled === true
      : group[key] !== false;
    const enabled = !currentlyEnabled;
    const previousGroups = groups;
    // Update the UI immediately; roll back only if the API rejects the change.
    setGroups(current => current.map(item => item.thread_id === group.thread_id
      ? { ...item, [key]: enabled }
      : item));
    setBusy(true);
    setApiError('');
    try {
      const payload = await request(
        '/api/dashboard/groups/' + encodeURIComponent(group.thread_id) + '/settings',
        'PUT',
        { [key]: enabled },
      );
      setGroups(current => current.map(item => item.thread_id === group.thread_id
        ? {
            ...item,
            bot_enabled: payload.bot_enabled !== false,
            roast_enabled: payload.roast_enabled === true,
            slash_pool_enabled: payload.slash_pool_enabled === true,
            fun_enabled: payload.fun_enabled === true,
          }
        : item));
      recordAudit((enabled ? 'Enabled ' : 'Disabled ') + label + ' in ' + group.name);
      setGroupStatus('Saved settings for ' + group.name + '.');
    } catch (error) {
      setGroups(previousGroups);
      const message = error instanceof Error ? error.message : 'Could not update this group.';
      setApiError(message);
      setGroupStatus('Could not save ' + label + ' in ' + group.name + '.');
    } finally { setBusy(false); }
  };

  const saveBanatTarget = async (bangEnabled = selectedBangEnabled) => {
    if (!selectedGroup || !selectedTargetId) {
      setTargetStatus('Choose a group member first.');
      return;
    }
    const group = groups.find(item => item.thread_id === selectedGroup);
    setBusy(true);
    setApiError('');
    try {
      const payload = await request('/api/dashboard/groups/' + encodeURIComponent(selectedGroup) + '/target', 'PUT', {
        target_user_id: selectedTargetId,
        bang_enabled: bangEnabled,
        jaiden_interval_seconds: jaidenIntervalSeconds,
        jaiden_cooldown_mode: jaidenCooldownMode,
        jaiden_reply_mode: jaidenReplyMode,
        jaiden_typing_enabled: jaidenTypingEnabled,
      });
      setGroups(current => current.map(item => item.thread_id === selectedGroup
        ? {
            ...item,
            target_user_id: payload.target_user_id,
            bang_enabled: payload.bang_enabled === true,
            jaiden_interval_seconds: payload.jaiden_interval_seconds,
            jaiden_cooldown_mode: payload.jaiden_cooldown_mode,
            jaiden_reply_mode: payload.jaiden_reply_mode,
            jaiden_typing_enabled: payload.jaiden_typing_enabled,
            target_set_at: payload.target_set_at || null,
          }
        : item));
      setSelectedBangEnabled(payload.bang_enabled === true);
      setJaidenIntervalSeconds(payload.jaiden_interval_seconds || 3);
      setJaidenCooldownMode(payload.jaiden_cooldown_mode || 'extend');
      setJaidenReplyMode(payload.jaiden_reply_mode || 'always');
      setJaidenTypingEnabled(payload.jaiden_typing_enabled !== false);
      setTargetStatus('Target saved for ' + (group?.name || 'this group') + (payload.bang_enabled === true ? '. ! Jaiden mode is ON.' : '. ! Jaiden mode is OFF.'));
      recordAudit('Set Banat target in ' + (group?.name || selectedGroup));
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not save Banat target.');
    } finally { setBusy(false); }
  };

  const clearBanatTarget = async () => {
    if (!selectedGroup) return;
    const group = groups.find(item => item.thread_id === selectedGroup);
    setBusy(true);
    setApiError('');
    try {
      await request('/api/dashboard/groups/' + encodeURIComponent(selectedGroup) + '/target', 'DELETE');
      setGroups(current => current.map(item => item.thread_id === selectedGroup
        ? { ...item, target_user_id: null, bang_enabled: false, jaiden_interval_seconds: 3, jaiden_cooldown_mode: 'extend', jaiden_reply_mode: 'always', jaiden_typing_enabled: true, target_set_at: null }
        : item));
      setSelectedTargetId('');
      setSelectedBangEnabled(false);
      setJaidenIntervalSeconds(3);
      setJaidenCooldownMode('extend');
      setJaidenReplyMode('always');
      setJaidenTypingEnabled(true);
      setTargetStatus('Banat target and ! Jaiden mode cleared for ' + (group?.name || 'this group') + '.');
      recordAudit('Cleared Banat target in ' + (group?.name || selectedGroup));
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not clear Banat target.');
    } finally { setBusy(false); }
  };

  const refreshJob = useCallback(async () => {
    if (!selectedGroup || !authenticated || !API_URL) return;
    try {
      const payload = await request('/api/dashboard/setnn/status?thread_id=' + encodeURIComponent(selectedGroup));
      setJob(payload.job || null);
      setJobProgress(payload.checkpoint || null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not read SetNN status.');
    }
  }, [authenticated, dashboardKey, request, selectedGroup]);

  const refreshLiveHealth = useCallback(async () => {
    if (!authenticated || !API_URL) {
      setLiveHealth(null);
      setHealthError(API_URL ? 'Unlock the dashboard to inspect live process health.' : 'Bot API URL is not configured.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/health');
      const runtime = payload.runtime;
      if (typeof payload.ok !== 'boolean' || !runtime || !runtime.watchdog ||
          (typeof runtime.database !== 'boolean' && runtime.database !== null)) {
        throw new Error('Authenticated health endpoint returned an unreadable response.');
      }
      setLiveHealth({
        ok: payload.ok,
        database: runtime.database,
        uptime: runtime.uptime_seconds,
        watchdog: runtime.watchdog,
      } as LiveHealth);
      setHealthCheckedAt(new Date().toISOString());
      setHealthError('');
    } catch (error) {
      // Keep the last successful snapshot visible; healthError marks it as stale.
      setHealthError(error instanceof Error ? error.message : 'Live health check failed.');
    }
  }, [authenticated, request]);

  const refreshLiveChatStats = useCallback(async () => {
    if (!authenticated || !API_URL) {
      setLiveChatStats(null);
      setLiveChatStatsError(API_URL ? 'Unlock the dashboard to view LiveChat runtime stats.' : 'Bot API URL is not configured.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/livechat/stats');
      if (payload.ok !== true || typeof payload.active_threads !== 'number' || typeof payload.rss_mb !== 'number') {
        throw new Error('LiveChat stats returned an unreadable response.');
      }
      setLiveChatStats(payload as LiveChatStats);
      setLiveChatStatsError('');
    } catch (error) {
      setLiveChatStats(null);
      setLiveChatStatsError(error instanceof Error ? error.message : 'LiveChat runtime stats are unavailable.');
    }
  }, [authenticated, dashboardKey, request]);

  const refreshDeliveryAnalytics = useCallback(async () => {
    if (!authenticated || !API_URL) {
      setDeliveryAnalyticsError(API_URL ? 'Unlock the dashboard to load delivery metrics.' : 'Bot API URL is not configured.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/delivery-analytics?hours=24');
      if (!payload.analytics || !Array.isArray(payload.analytics.hourly)) {
        throw new Error('Delivery analytics returned an unreadable response.');
      }
      setDeliveryAnalytics(payload.analytics as DeliveryAnalytics);
      setDeliveryAnalyticsError('');
    } catch (error) {
      setDeliveryAnalyticsError(error instanceof Error ? error.message : 'Delivery analytics are unavailable.');
    }
  }, [authenticated, dashboardKey, request]);

  const refreshDeployment = useCallback(async () => {
    if (!authenticated || !API_URL) {
      setDeploymentStatus(API_URL ? 'Unlock the dashboard to inspect deployment settings.' : 'Bot API URL is not configured.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/deployment');
      setDeployment(payload);
      setDeploymentStatus(payload.configured ? 'Render controls connected.' : payload.message);
    } catch (error) {
      setDeploymentStatus(error instanceof Error ? error.message : 'Deployment status unavailable.');
    }
  }, [authenticated, dashboardKey, request]);

  useEffect(() => {
    document.documentElement.style.setProperty('--ops-overlay', String(appearance.overlay / 100));
    document.documentElement.style.setProperty('--ops-glass', String(appearance.glass / 100));
    document.documentElement.style.setProperty('--ops-accent', appearance.accent);
    document.documentElement.style.setProperty('--eclipse-canvas', appearance.background);
    document.documentElement.style.setProperty('--eclipse-lilac', appearance.accent);
    document.body.style.backgroundColor = appearance.background;
    document.documentElement.classList.toggle('ops-compact', appearance.compact);
  }, [appearance]);

  useEffect(() => {
    try {
      const rows = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]');
      if (Array.isArray(rows)) setAuditRows(rows);
    } catch { /* Ignore malformed local history. */ }
  }, []);

  useEffect(() => {
    void refreshGroups();
    void refreshDeployment();
    void refreshLiveHealth();
    void refreshLiveChatStats();
    void refreshDeliveryAnalytics();
    const refreshAll = () => {
      void refreshGroups();
      void refreshDeployment();
      void refreshLiveHealth();
      void refreshLiveChatStats();
      void refreshDeliveryAnalytics();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) refreshAll();
    };
    const handleOnline = () => {
      setBrowserOnline(true);
      refreshAll();
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setHealthError('Your device is offline. Dashboard checks will resume when connectivity returns.');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const timer = window.setInterval(() => {
      // Avoid background polling while the mobile app/tab is hidden or the device is offline.
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      refreshAll();
    }, 30000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshGroups, refreshDeployment, refreshLiveHealth, refreshLiveChatStats, refreshDeliveryAnalytics]);

  const diagnosticEvents = useMemo(() => {
    const query = eventQuery.trim().toLowerCase();
    return events.filter(event => {
      const isError = /error|failed|blocked|warning|degraded/i.test(event.type + ' ' + event.message);
      const typeMatches = eventType === 'all' || (eventType === 'errors' ? isError : event.type === eventType);
      const searchable = [event.type, event.message, JSON.stringify(event.meta || {})].join(' ').toLowerCase();
      return typeMatches && (!query || searchable.includes(query));
    }).slice(0, 30);
  }, [events, eventQuery, eventType]);

  const exportDiagnosticEvents = () => {
    const blob = new Blob([JSON.stringify(diagnosticEvents, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'eclipse-diagnostics-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setDiagnosticStatus('Exported ' + diagnosticEvents.length + ' diagnostic events.');
  };

  const diagnoseGroupMembers = useCallback(async () => {
    if (!selectedGroup) {
      setMemberDiagnosticsStatus('Choose a group first.');
      return;
    }
    setMemberDiagnostics(null);
    setMemberDiagnosticsStatus('Running member-name diagnostics…');
    try {
      const payload = await request('/api/dashboard/groups/' + encodeURIComponent(selectedGroup) + '/members/debug');
      const report = payload.diagnostics && typeof payload.diagnostics === 'object'
        ? payload.diagnostics
        : payload;
      setMemberDiagnostics(report as Record<string, unknown>);
      setMemberDiagnosticsStatus('Diagnostics complete. Review counts and lookup outcomes below.');
    } catch (error) {
      setMemberDiagnosticsStatus(error instanceof Error ? error.message : 'Member diagnostics failed.');
    }
  }, [selectedGroup, request]);

  const selectedGroupRecord = groups.find(group => group.thread_id === selectedGroup);
  const selectedTargetFromGroup = selectedGroupRecord?.target_user_id || '';
  const selectedBangFromGroup = selectedGroupRecord?.bang_enabled === true;
  const selectedJaidenInterval = selectedGroupRecord?.jaiden_interval_seconds || 3;
  const selectedJaidenCooldown = selectedGroupRecord?.jaiden_cooldown_mode || 'extend';
  const selectedJaidenReplyMode = selectedGroupRecord?.jaiden_reply_mode || 'always';
  const selectedJaidenTyping = selectedGroupRecord?.jaiden_typing_enabled !== false;

  useEffect(() => {
    if (!selectedGroup || !authenticated || !API_URL) {
      setGroupMembers([]);
      setGroupMembersStatus(!selectedGroup ? 'Choose a group to load its members.' : !authenticated ? 'Unlock the dashboard to load members.' : 'Set VITE_ECLIPSE_API_URL to the bot API URL.');
      setSelectedTargetId('');
      return;
    }
    let cancelled = false;
    setSelectedTargetId(selectedTargetFromGroup);
    setSelectedBangEnabled(selectedBangFromGroup);
    setJaidenIntervalSeconds(selectedJaidenInterval);
    setJaidenCooldownMode(selectedJaidenCooldown);
    setJaidenReplyMode(selectedJaidenReplyMode);
    setJaidenTypingEnabled(selectedJaidenTyping);
    setGroupMembers([]);
    setGroupMembersStatus('Loading members from Messenger…');
    void request('/api/dashboard/groups/' + encodeURIComponent(selectedGroup) + '/members')
      .then(payload => {
        if (cancelled) return;
        const members = Array.isArray(payload.members) ? payload.members as GroupMember[] : [];
        setGroupMembers(members);
        setGroupMembersStatus(members.length ? members.length + ' members loaded from Messenger.' : 'Messenger returned no member IDs for this group. Refresh the bot connection and try again.');
        setTargetStatus(selectedTargetFromGroup
          ? 'A target is active until you clear it.'
          : 'No permanent target is set for this group.');
      })
      .catch(error => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : 'Could not load group members.';
          setGroupMembersStatus(message);
          setTargetStatus(message);
          setSingleNicknameStatus(message);
        }
      });
    return () => { cancelled = true; };
  }, [selectedGroup, dashboardKey, request, selectedTargetFromGroup, selectedBangFromGroup, selectedJaidenInterval, selectedJaidenCooldown, selectedJaidenReplyMode, selectedJaidenTyping]);

  useEffect(() => {
    void refreshJob();
    const timer = window.setInterval(() => void refreshJob(), 3000);
    return () => window.clearInterval(timer);
  }, [refreshJob]);

  useEffect(() => {
    if (!authenticated || !API_URL) return;
    let cancelled = false;
    void request('/api/dashboard/location').then(payload => {
      if (cancelled || !payload.location) return;
      setSharedLocation(payload.location);
      setLocationStatus('Previously shared location is still in server memory.');
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [dashboardKey, request]);

  useEffect(() => {
    if (!authenticated || !API_URL) {
      setReactionSyncStatus('Connect the bot API to manage the persistent reaction engine.');
      return;
    }
    let cancelled = false;
    void request('/api/dashboard/preferences/reaction').then(payload => {
      if (cancelled) return;
      if (payload.reaction && typeof payload.reaction === 'object') {
        setReactionConfig({ owner_messages: payload.reaction.owner_messages !== false, eclipse_messages: payload.reaction.eclipse_messages !== false, reaction: String(payload.reaction.reaction || '😆') });
        setReactionSyncStatus('Loaded from the bot database.');
      } else setReactionSyncStatus('Using the default reaction engine settings.');
    }).catch(error => { if (!cancelled) setReactionSyncStatus('Could not load reaction settings: ' + (error instanceof Error ? error.message : 'unknown error')); });
    return () => { cancelled = true; };
  }, [dashboardKey, request]);

  const saveReactionConfig = async () => {
    if (!authenticated || !API_URL) { setApiError('Connect the bot API before saving reaction settings.'); return; }
    try {
      const payload = await request('/api/dashboard/preferences/reaction', 'PUT', { reaction: reactionConfig });
      if (payload.reaction) setReactionConfig({ owner_messages: payload.reaction.owner_messages !== false, eclipse_messages: payload.reaction.eclipse_messages !== false, reaction: String(payload.reaction.reaction || '😆') });
      setReactionSaved(true);
      setReactionSyncStatus('Saved to PostgreSQL and applied to the live bot.');
      recordAudit('Reaction engine preferences saved');
      window.setTimeout(() => setReactionSaved(false), 1800);
    } catch (error) {
      setReactionSyncStatus(error instanceof Error ? error.message : 'Could not save reaction settings.');
    }
  };

  useEffect(() => {
    if (!authenticated || !API_URL) {
      setAppearanceSyncStatus('Changes save automatically in this browser. Connect the bot API to sync across devices.');
      setAppearanceReady(true);
      return;
    }
    let cancelled = false;
    void request('/api/dashboard/preferences/appearance').then(payload => {
      if (cancelled) return;
      if (payload.appearance && typeof payload.appearance === 'object') {
        const next = { ...defaults, ...payload.appearance } as Appearance;
        setAppearance(next);
        try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next)); } catch { /* Server copy remains available. */ }
        setAppearanceSyncStatus('Loaded saved appearance preferences from the bot database.');
      } else {
        setAppearanceSyncStatus('No server preferences saved yet; browser preferences are active.');
      }
      setAppearanceReady(true);
    }).catch(error => {
      if (!cancelled) {
        setAppearanceSyncStatus(error instanceof Error ? 'Browser copy active; database sync unavailable: ' + error.message : 'Browser copy active; database sync unavailable.');
        setAppearanceReady(true);
      }
    });
    return () => { cancelled = true; };
  }, [dashboardKey, request]);

  useEffect(() => {
    if (!appearanceReady) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
      } catch {
        setAppearanceSyncStatus('Theme is active, but browser storage is unavailable.');
        return;
      }
      if (!authenticated || !API_URL) {
        setAppearanceSyncStatus('Theme saved in this browser. Connect the bot API to sync across devices.');
        return;
      }
      void request('/api/dashboard/preferences/appearance', 'PUT', { appearance }).then(() => {
        setAppearanceSyncStatus('Theme saved in this browser and synced to the bot database.');
      }).catch(error => {
        setAppearanceSyncStatus('Theme saved in this browser; database sync failed: ' + (error instanceof Error ? error.message : 'unknown error'));
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [appearance, appearanceReady, authenticated, request]);

  const preview = useMemo(() => '.setnn ' + interval + ' ' + nickname.trim(), [interval, nickname]);
  const selectedGroupName = groups.find(group => group.thread_id === selectedGroup)?.name || selectedGroup;

  const refreshAudit = () => {
    try {
      const rows = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]');
      setAuditRows(Array.isArray(rows) ? rows : []);
    } catch { setAuditRows([]); }
  };

  const recordAudit = (message: string) => {
    audit(message);
    refreshAudit();
  };



  const refreshRemoveNNJob = useCallback(async () => {
    if (!selectedGroup || !authenticated || !API_URL) {
      setRemoveNNJob(null);
      return;
    }
    try {
      const payload = await request('/api/dashboard/removenn/status?thread_id=' + encodeURIComponent(selectedGroup));
      setRemoveNNJob(payload.job || null);
      if (payload.job?.status === 'running') setRemoveNNStatus('Removing custom nicknames…');
      else if (payload.job?.status === 'completed') setRemoveNNStatus('Job finished. Check the bot reply for cleared, already blank, and failed counts.');
      else if (payload.job?.status === 'failed') setRemoveNNStatus(payload.job.error || 'Nickname removal failed.');
    } catch (error) {
      setRemoveNNStatus(error instanceof Error ? error.message : 'Could not read nickname-removal status.');
    }
  }, [authenticated, selectedGroup, dashboardKey, request]);

  useEffect(() => {
    void refreshRemoveNNJob();
    const timer = window.setInterval(() => void refreshRemoveNNJob(), 3000);
    return () => window.clearInterval(timer);
  }, [refreshRemoveNNJob]);

  const runSetNN = async () => {
    if (!selectedGroup) { setApiError('Choose a Messenger group first.'); return; }
    setBusy(true);
    setApiError('');
    try {
      const payload = await request('/api/dashboard/setnn/start', 'POST', {
        thread_id: selectedGroup, nickname: nickname.trim(), interval_seconds: interval,
      });
      setJob(payload.job || { status: 'running', nickname, interval_seconds: interval });
      recordAudit('Started SetNN in ' + selectedGroupName);
      setCommandStatus('SetNN job accepted by the bot. Progress will refresh automatically.');
      await refreshJob();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'SetNN could not start.');
    } finally { setBusy(false); }
  };

  const runRemoveNN = async () => {
    if (!selectedGroup) { setApiError('Choose a Messenger group first.'); return; }
    if (!window.confirm('Clear custom nicknames for members in ' + selectedGroupName + '? This cannot be automatically undone.')) return;
    setBusy(true);
    setApiError('');
    setRemoveNNStatus('Starting mass nickname removal…');
    try {
      const payload = await request('/api/dashboard/removenn/start', 'POST', {
        thread_id: selectedGroup,
        interval_seconds: removeNNInterval,
      });
      setRemoveNNJob(payload.job || { status: 'running', interval_seconds: removeNNInterval });
      setRemoveNNStatus('Job accepted. Progress updates automatically; the bot will report the final counts in the group.');
      recordAudit('Started mass nickname removal in ' + selectedGroupName);
      await refreshRemoveNNJob();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Mass nickname removal could not start.';
      setRemoveNNStatus(message);
      setApiError(message);
    } finally { setBusy(false); }
  };

  const runSingleSetNN = async () => {
    if (!selectedGroup) { setApiError('Choose a Messenger group first.'); return; }
    if (!singleNicknameTargetId) { setSingleNicknameStatus('Choose one member from the selected group.'); return; }
    if (!singleNickname.trim()) { setSingleNicknameStatus('Enter the nickname to apply to that member.'); return; }
    setBusy(true);
    setApiError('');
    setSingleNicknameStatus('Checking group membership and applying nickname…');
    try {
      const payload = await request('/api/dashboard/setnn/single', 'POST', {
        thread_id: selectedGroup,
        participant_id: singleNicknameTargetId,
        nickname: singleNickname.trim(),
      });
      setSingleNicknameStatus(payload.message || 'Single-member nickname updated.');
      recordAudit('Changed nickname for one member in ' + selectedGroupName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Single-member SetNN failed.';
      setSingleNicknameStatus(message);
      setApiError(message);
    } finally { setBusy(false); }
  };

  const stopSetNN = async () => {
    if (!selectedGroup) return;
    setBusy(true);
    setApiError('');
    try {
      await request('/api/dashboard/setnn/stop', 'POST', { thread_id: selectedGroup });
      setCommandStatus('Stop requested. The current nickname operation will finish before the checkpoint is preserved.');
      recordAudit('Requested SetNN stop in ' + selectedGroupName);
      await refreshJob();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not stop SetNN.');
    } finally { setBusy(false); }
  };

  const executeCommand = async () => {
    if (!selectedGroup) { setApiError('Choose a Messenger group first.'); return; }
    setBusy(true);
    setApiError('');
    try {
      const payload = await request('/api/dashboard/commands/execute', 'POST', { thread_id: selectedGroup, command });
      setCommandStatus(payload.message || 'Command dispatched.');
      recordAudit('Dispatched ' + command + ' to ' + selectedGroupName);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Command was not dispatched.');
    } finally { setBusy(false); }
  };

  const restartDeployment = async () => {
    if (!deployment?.restart_enabled) return;
    if (!window.confirm('Restart the configured Render service? Messenger will reconnect according to the bot’s existing session recovery logic.')) return;
    setBusy(true);
    setApiError('');
    try {
      const payload = await request('/api/dashboard/deployment/restart', 'POST');
      setDeploymentStatus(payload.message || 'Restart request accepted.');
      recordAudit('Requested Render service restart');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Restart request failed.');
    } finally { setBusy(false); }
  };

  const requestLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocationStatus('Location is not supported by this browser.');
      return;
    }
    setLocationBusy(true);
    setLocationStatus('Waiting for your permission…');
    navigator.geolocation.getCurrentPosition(
      async position => {
        const location = {
          latitude: Number(position.coords.latitude.toFixed(5)),
          longitude: Number(position.coords.longitude.toFixed(5)),
          accuracy: Math.round(position.coords.accuracy),
          captured_at: new Date(position.timestamp).toISOString(),
        };
        setSharedLocation(location);
        try {
          const payload = await request('/api/dashboard/location', 'POST', { ...location, consent: true });
          setSharedLocation(payload.location || location);
          setLocationStatus('Shared with the authenticated bot API for up to one hour.');
          recordAudit('Location shared with explicit browser permission');
        } catch (error) {
          setLocationStatus('Location is available in this page only; server sync failed.');
          setApiError(error instanceof Error ? error.message : 'Location sync failed.');
        } finally { setLocationBusy(false); }
      },
      error => {
        setLocationBusy(false);
        setLocationStatus(error.code === error.PERMISSION_DENIED
          ? 'Permission denied. No location was collected.'
          : error.code === error.POSITION_UNAVAILABLE
            ? 'Location is unavailable on this device.'
            : 'Location request timed out. Try again.');
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
    );
  };

  const clearLocation = async () => {
    setSharedLocation(null);
    setLocationStatus('Location cleared from this page.');
    try {
      await request('/api/dashboard/location', 'DELETE');
      setLocationStatus('Location cleared from this page and server memory.');
    } catch {
      setLocationStatus('Location cleared from this page; server memory could not be reached.');
    }
  };

  const exportPreferences = () => {
    const blob = new Blob([JSON.stringify(appearance, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'eclipse-dashboard-preferences.json'; a.click();
    URL.revokeObjectURL(url);
    recordAudit('Exported dashboard appearance preferences');
  };

  const operationGroups = [
    { id: 'overview', label: 'Overview', tabs: [['status', 'Status'], ['activity', 'Activity']] },
    { id: 'groups', label: 'Groups', tabs: [['groups', 'Group controls'], ['nicknames', 'Nicknames']] },
    { id: 'messaging', label: 'Messaging', tabs: [['auto-welcome', 'Auto Welcome'], ['burst-roast', 'Burst & Roast']] },
    { id: 'automation', label: 'Automation', tabs: [['jaiden', 'Jaiden Target'], ['spotify', 'Spotify']] },
    { id: 'safety', label: 'Safety', tabs: [['moderation', 'Moderation queue'], ['security', 'Security']] },
    { id: 'system', label: 'System', tabs: [['platforms', 'Platform runtimes'], ['system', 'System & diagnostics']] },
  ] as const;
  const activeOperationGroup = operationGroups.find(group => group.tabs.some(([id]) => id === activeTab)) || operationGroups[0];

  return <div className="ops-hub">
    <div className="ops-section-intro">
      <div><p className="ops-eyebrow">ECLIPSE / OPERATIONS</p><h2>{({status:'Status',groups:'Group controls',nicknames:'Nicknames',moderation:'Moderation queue',activity:'Activity',jaiden:'Jaiden Target',spotify:'Spotify',system:'System & diagnostics','auto-welcome':'Auto Welcome','burst-roast':'Burst & Roast',security:'Security',platforms:'Platform runtimes'} as Record<string,string>)[activeTab]}</h2><p>Related controls are grouped together. Your selected group stays in context as you move between sections.</p></div>
      <div className="ops-intro-badges">
        <span className="ops-local-badge"><Activity size={12}/> {dashboardKey && API_URL ? 'API controls enabled' : 'API connection required'}</span>
        <span className="ops-local-badge ops-group-context"><Users size={12}/> {selectedGroupName ? selectedGroupName : 'No group selected'}</span>
      </div>
    </div>

    {apiError && <div className="ops-status-row" role="alert"><span>Action error</span><b>{apiError}</b><button className="ops-button ops-button-muted" onClick={() => setApiError('')}>Dismiss</button></div>}

    <nav className="ops-category-nav" aria-label="Operations categories">
      {operationGroups.map(group => (
        <button key={group.id} type="button" className={activeOperationGroup.id === group.id ? 'is-active' : ''} aria-pressed={activeOperationGroup.id === group.id}
          onClick={() => setActiveTab(group.tabs[0][0])}>{group.label}</button>
      ))}
    </nav>
    <nav className="ops-tabs" aria-label={activeOperationGroup.label + ' sections'}>
      {activeOperationGroup.tabs.map(([id, label]) => (
        <button key={id} type="button" className={activeTab === id ? 'ops-tab is-active' : 'ops-tab'} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}>{label}</button>
      ))}
    </nav>

    <div className="ops-feature-grid">
      {activeTab === 'security' && <div style={{gridColumn:'1 / -1'}}><SecurityPanel /></div>}
      {activeTab === 'auto-welcome' && <AutoWelcomePanel selectedGroup={selectedGroup} groups={groups} onSelectGroup={setSelectedGroup} request={request} recordAudit={recordAudit} />}
      {activeTab === 'burst-roast' && <><TrollControlCatalog request={request} groups={groups} recordAudit={recordAudit} /><BurstRoastPanel request={request} recordAudit={recordAudit} /></>}
      {activeTab === 'moderation' && <>
        <Panel title="Moderation queue" eyebrow="REVIEW REQUIRED" icon={ShieldCheck}>
          <p className="ops-copy">Review Raid Shield removal requests for a group. Approving a removal requires a confirmation prompt; rejecting does not remove the member.</p>
          <label className="ops-label">Group to review
            <select value={selectedGroup} onChange={event => setSelectedGroup(event.target.value)}>
              <option value="">Select a group</option>
              {groups.filter(group => !group.archived && group.participant_count > 0).map(group => <option key={group.thread_id} value={group.thread_id}>{group.name}</option>)}
            </select>
          </label>
        </Panel>
        {selectedGroup && <RaidShieldCard key={selectedGroup} threadId={selectedGroup} disabled={busy || !authenticated} request={request} />}
        {!selectedGroup && <Panel title="Select a group" eyebrow="MODERATION" icon={ShieldCheck}><p className="ops-copy">Choose a group above to load its pending approvals and recent Raid Shield signals.</p></Panel>}
      </>}
      {activeTab === 'platforms' && <PlatformRuntimePanel request={request} authenticated={authenticated} />}
      {activeTab === 'system' && <><MessengerProxyMonitor request={request} authenticated={authenticated} /> <MessengerEngineControl request={request} authenticated={authenticated} /><MessengerProxySettings request={request} authenticated={authenticated} /><DatabaseAiCenter request={request} dashboardKey={dashboardKey} /></>}
      {activeTab === 'spotify' && <section className="ops-panel ops-spotify-launcher" style={{gridColumn:'1 / -1'}}><div className="ops-spotify-launcher-copy"><p className="ops-eyebrow">ECLIPSE AUDIO · SPOTIFY</p><h3>ECLIPSE</h3><p className="ops-copy">Your Spotify player, library and listening controls in one place. This opens the shared player already running across the dashboard.</p></div><button type="button" className="ops-button" onClick={() => window.dispatchEvent(new Event('eclipse:open-nocturne'))}><Play size={14}/> Open player</button></section>}
      {activeTab === 'jaiden' && <JaidenForceCountdownPanel request={request} enabled={activeTab === 'jaiden'} authenticated={authenticated} threadId={selectedGroup} groupName={selectedGroupName} />}
      {activeTab === 'jaiden' && <section className="ops-panel" style={{ gridColumn: '1 / -1' }}>
        <header className="ops-panel-head"><div><p>JAIDEN TARGET</p><h3>Countdown result message</h3></div><Save size={18}/></header>
        <div style={{margin:"14px 0",padding:14,border:"1px solid rgba(225,29,72,.35)",borderRadius:12,background:"rgba(225,29,72,.06)"}}>
          <header className="ops-panel-head" style={{marginBottom:8}}><div><p>AUTO TARGET BANAT</p><h3>Target name used in banats</h3></div><Users size={18}/></header>
          <p className="ops-copy">Set the name Auto Target should use in targeted Banat replies. This overrides Messenger name lookup for Banat only; countdown results and the bot nickname fallback stay separate. Leave blank to use the selected target’s resolved name.</p>
          <label style={{display:"grid",gap:6,marginTop:10,color:"rgba(255,255,255,.72)",fontSize:10,fontWeight:800}}>
            NAME FOR {"{{NAME}}"}
            <input value={countdownTargetName} onChange={event => setCountdownTargetName(event.target.value)} maxLength={80} placeholder="e.g. Kaiser" style={{width:"100%",boxSizing:"border-box",padding:12,border:"1px solid rgba(255,255,255,.15)",borderRadius:10,background:"rgba(0,0,0,.35)",color:"rgba(255,255,255,.9)"}} />
          </label>
          <p className="ops-footnote">Example: <code>{"{{NAME}} moka ka tanga"}</code> becomes <code>{(countdownTargetName.trim() || "Selected Target") + " moka ka tanga"}</code>.</p>
          <button type="button" className="ops-button" style={{marginTop:10}} onClick={() => void saveCountdownSettings()} disabled={countdownSettingsBusy || !authenticated}><Save size={14}/>{countdownSettingsBusy ? " Saving…" : " Save target name"}</button>
        </div>
        <div style={{margin:"14px 0",padding:14,border:"1px solid rgba(34,211,238,.24)",borderRadius:12,background:"rgba(34,211,238,.045)"}}>
          <header className="ops-panel-head" style={{marginBottom:8}}><div><p>PERSONALITY ENGINE</p><h3>Auto Target taunts</h3></div><Activity size={18}/></header>
          <p className="ops-copy">Controls only Jaiden Auto Target countdown messages. Ordinary Banat profiles and other commands are unaffected.</p>
          {([
            ["personality", "Use original Jaiden Banat lines", personalityEnabled, setPersonalityEnabled],
            ["newBanat", "Use New Banat Lines", newBanatEnabled, setNewBanatEnabled],
            ["opening", "Opening taunt when countdown starts", openingTauntEnabled, setOpeningTauntEnabled],
            ["interleaved", "Occasional taunts after 20, 40, 60 and 80", interleavedTauntsEnabled, setInterleavedTauntsEnabled],
          ] as const).map(([id,label,value,setter]) => (
            <label key={id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"10px 0",borderTop:"1px solid rgba(255,255,255,.07)",fontSize:12,color:"rgba(255,255,255,.82)"}}>
              <span>{label}</span>
              <input className="ec-pill-toggle" type="checkbox" role="switch" checked={value} disabled={!personalityEnabled && !newBanatEnabled && id !== "personality" && id !== "newBanat"} onChange={event => setter(event.target.checked)} />
            </label>
          ))}
          <p className="ops-footnote">New Banat Lines use the enabled categories in the editor below. Turn off original Jaiden Banat lines to use only your New Banat Lines. The 1–100 sequence timing is unchanged.</p>
          <button type="button" className="ops-button" style={{marginTop:8}} onClick={() => void saveCountdownSettings()} disabled={countdownSettingsBusy || !authenticated}><Save size={14}/> Save personality controls</button>
        </div>
        <p className="ops-copy">Customize the message sent after the 1–100 countdown finishes. Changes are stored on the bot and survive dashboard refreshes and bot restarts.</p>
        <p className="ops-copy">Use these placeholders exactly where you want dynamic values: <code>{'{{WIN}}'}</code>, <code>{'{{LOSE}}'}</code>, <code>{'{{REASON}}'}</code>, <code>{'{{START}}'}</code>, and <code>{'{{END}}'}</code>.</p>
        <label style={{display:'grid',gap:6,marginTop:14,color:'rgba(255,255,255,.72)',fontSize:10,fontWeight:800}}>
          MESSAGE TEMPLATE
          <textarea
            value={countdownTemplate}
            onChange={event => setCountdownTemplate(event.target.value)}
            rows={7}
            maxLength={4000}
            spellCheck={false}
            style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:12,border:'1px solid rgba(255,255,255,.15)',borderRadius:10,background:'rgba(0,0,0,.35)',color:'rgba(255,255,255,.9)',font:'12px/1.65 ui-monospace, SFMono-Regular, Menlo, monospace'}}
          />
        </label>
        <label style={{display:'grid',gap:6,marginTop:12,color:'rgba(255,255,255,.72)',fontSize:10,fontWeight:800}}>
          FALLBACK BOT NICKNAME
          <input value={countdownCustomNickname} onChange={event => setCountdownCustomNickname(event.target.value)} maxLength={80} placeholder="e.g. Cremī" style={{width:'100%',boxSizing:'border-box',padding:12,border:'1px solid rgba(255,255,255,.15)',borderRadius:10,background:'rgba(0,0,0,.35)',color:'rgba(255,255,255,.9)'}} />
        </label>
        <p className="ops-footnote">Used as the bot’s group nickname only when the selected target’s real name cannot be resolved or the saved name is the default placeholder Kei.</p>
        <label style={{display:'grid',gap:6,marginTop:12,color:'rgba(255,255,255,.72)',fontSize:10,fontWeight:800}}>
          REASON / ROAST LINE
          <textarea
            value={countdownReason}
            onChange={event => setCountdownReason(event.target.value)}
            rows={3}
            maxLength={2000}
            style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:12,border:'1px solid rgba(255,255,255,.15)',borderRadius:10,background:'rgba(0,0,0,.35)',color:'rgba(255,255,255,.9)',font:'12px/1.65 inherit'}}
          />
        </label>
        <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:6,marginTop:10}}>
          <span className="ops-footnote" style={{marginRight:4}}>Quick emojis (add to roast):</span>
          {['😭','💀','😂','🔥','🤣','🙏','😈','🤡','💯','🗿'].map(emoji => (
            <button key={emoji} type="button" className="ops-button ops-button-muted" style={{minWidth:34,padding:'5px 8px'}} aria-label={'Append '+emoji+' to roast'} onClick={() => setCountdownReason(current => current + emoji)}>{emoji}</button>
          ))}
        </div>
        <div style={{marginTop:14,padding:12,border:'1px solid rgba(255,255,255,.1)',borderRadius:10,background:'rgba(0,0,0,.24)'}}>
          <p className="ops-eyebrow" style={{marginBottom:8}}>LIVE PREVIEW</p>
          <pre style={{margin:0,whiteSpace:'pre-wrap',overflowWrap:'anywhere',font:'12px/1.65 ui-monospace, SFMono-Regular, Menlo, monospace',color:'rgba(255,255,255,.84)'}}>{countdownTemplate.replace(/\{\{\s*(WIN|LOSE|REASON|START|END)\s*\}\}/gi, (_match, key) => ({WIN:'HEV',LOSE:'TARGET NAME',REASON:countdownReason || 'Your reason here',START:'10:30:00 PM',END:'10:33:18 PM'} as Record<string,string>)[String(key).toUpperCase()] || _match)}</pre>
        </div>
        <div className="ops-button-row">
          <button type="button" className="ops-button" onClick={() => void saveCountdownSettings()} disabled={countdownSettingsBusy || !countdownTemplate.trim()}>{countdownSettingsBusy ? <Clock3 size={14}/> : <Save size={14}/>} {countdownSettingsBusy ? 'Saving…' : 'Save message'}</button>
          <button type="button" className="ops-button ops-button-muted" onClick={() => {setCountdownTemplate('WIN: {{WIN}}\nLOSE: {{LOSE}}\nREASON: {{REASON}}\nSTART: {{START}}\nEND: {{END}}');setCountdownReason('DI TUMAGOS SA HEV CHALLENGE, NA-OUTPLAY SA COUNTDOWN 😭');}}>Reset draft</button>
        </div>
        <p className="ops-footnote" role="status">{countdownSettingsStatus}</p>
        <p className="ops-footnote">WIN is always HEV. LOSE is filled with the selected target's name in uppercase. START and END use Philippines time. A cancelled countdown never posts this result.</p>
      </section>}
      {activeTab === 'jaiden' && <JaidenBanatEditor request={request} enabled={activeTab === 'jaiden'} />}
      {activeTab === 'jaiden' && <JaidenRecordsOverview request={request} enabled={activeTab === 'jaiden'} />}
      <div style={{ display: activeTab === 'nicknames' ? 'contents' : 'none' }}>
      <section className="ops-panel ops-setnn-shell">
        <header className="ops-panel-head"><div><p>NICKNAMES</p><h3>Nickname manager</h3><p className="ops-copy">Choose a mode to update one member or manage nicknames across this group.</p></div><Users size={18}/></header>
        <div className="ops-setnn-modes" role="group" aria-label="Nickname mode">
          <button type="button" className={setNNMode === 'mass' ? 'active' : ''} aria-pressed={setNNMode === 'mass'} onClick={() => setSetNNMode('mass')}>Mass SetNN</button>
          <button type="button" className={setNNMode === 'single' ? 'active' : ''} aria-pressed={setNNMode === 'single'} onClick={() => setSetNNMode('single')}>Single member</button>
          <button type="button" className={setNNMode === 'remove' ? 'active' : ''} aria-pressed={setNNMode === 'remove'} onClick={() => setSetNNMode('remove')}>Remove</button>
        </div>
      </section>

{setNNMode === 'mass' && <Panel title="Mass set" eyebrow="NICKNAMES" icon={Clock3}>
        <p className="ops-copy">Change the nickname for members of the selected Messenger group.</p>
        <label className="ops-label">Messenger group
          <select value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)}>
            <option value="">Select a recently observed group</option>
            {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name} · {group.participant_count} members</option>)}
          </select>
        </label>
        <p className="ops-footnote">{groupStatus}</p>
        <label className="ops-label">Nickname<input value={nickname} maxLength={80} onChange={e => setNickname(e.target.value)} placeholder="Nickname for members" /></label>
        <label className="ops-label">Interval <strong>{interval}s</strong><input type="range" min={2} max={60} value={interval} onChange={e => setInterval(Number(e.target.value))}/></label>
        <label className="ops-label">Completion message
          <textarea value={massSetNNCompletionMessage} maxLength={500} rows={2} onChange={e => setMassSetNNCompletionMessage(e.target.value)} placeholder="wagpaletnnmgataba" disabled={massSetNNCompletionBusy} />
        </label>
        <div className="ops-button-row">
          <button className="ops-button ops-button-muted" onClick={saveMassSetNNCompletionMessage} disabled={massSetNNCompletionBusy || !authenticated || !massSetNNCompletionMessage.trim()}><Save size={14}/> Save finish message</button>
        </div>
        <p className="ops-footnote" role="status">{massSetNNCompletionStatus}</p>
        <div className="ops-code-preview"><span>PREVIEW</span><code>{preview}</code></div>
        <div className="ops-button-row">
          <button className="ops-button" onClick={runSetNN} disabled={busy || !authenticated || !selectedGroup || !nickname.trim() || job?.status === 'running'}><Play size={14}/> Start job</button>
          <button className="ops-button ops-button-muted" onClick={stopSetNN} disabled={busy || job?.status !== 'running'}><Square size={13}/> Stop</button>
        </div>
        <div className="ops-status-row"><span>Job state</span><b>{job?.status || 'idle'}</b></div>
        {jobProgress && <div className="ops-status-row"><span>Checkpoint progress</span><b>{Math.min(jobProgress.next_index, jobProgress.total)} / {jobProgress.total}</b></div>}
        {jobProgress?.blocked_until && jobProgress.blocked_until > Date.now() && <p className="ops-footnote">Facebook cooldown until {new Date(jobProgress.blocked_until).toLocaleString()}.</p>}
        {job?.error && <p className="ops-footnote">{job.error}</p>}
      </Panel>}

      {setNNMode === 'remove' && <Panel title="Mass remove" eyebrow="NICKNAMES" icon={RotateCcw}>
        <p className="ops-copy">Clear custom nicknames across the selected Messenger group after a nickname raid.</p>
        <label className="ops-label">Messenger group
          <select value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)} disabled={busy}>
            <option value="">Select a recently observed group</option>
            {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name} · {group.participant_count} members</option>)}
          </select>
        </label>
        <label className="ops-label">Interval <strong>{removeNNInterval}s</strong>
          <input type="range" min={2} max={60} value={removeNNInterval} onChange={e => setRemoveNNInterval(Number(e.target.value))} disabled={busy || removeNNJob?.status === 'running'} />
        </label>
        <div className="ops-code-preview"><span>PREVIEW</span><code>{'.removenn ' + removeNNInterval}</code></div>
        <div className="ops-button-row">
          <button className="ops-button" onClick={runRemoveNN} disabled={busy || !authenticated || !selectedGroup || removeNNJob?.status === 'running'}><RotateCcw size={14}/> Remove nicknames</button>
        </div>
        <div className="ops-status-row"><span>Job state</span><b>{removeNNJob?.status || 'idle'}</b></div>
        {removeNNJob?.started_at && <p className="ops-footnote">Started {new Date(removeNNJob.started_at).toLocaleString()}{removeNNJob.finished_at ? ' · Finished ' + new Date(removeNNJob.finished_at).toLocaleString() : ''}</p>}
        {removeNNJob?.error && <p className="ops-footnote">{removeNNJob.error}</p>}
        <p className="ops-footnote" role="status">{removeNNStatus}</p>
      </Panel>}

      {setNNMode === 'single' && <Panel title="Single member" eyebrow="NICKNAMES" icon={Users}>
        <p className="ops-copy">Change one person's nickname without starting the group-wide SetNN job.</p>
        <label className="ops-label">Search members
          <input
            type="search"
            value={singleNicknameMemberQuery}
            onChange={e => setSingleNicknameMemberQuery(e.target.value)}
            disabled={!selectedGroup || busy}
            placeholder="Type a member name…"
            aria-label="Search members for single-member SetNN"
          />
        </label>
        <label className="ops-label">Target member
          <select value={singleNicknameTargetId} onChange={e => setSingleNicknameTargetId(e.target.value)} disabled={!selectedGroup || busy}>
            <option value="">Select one member</option>
            {groupMembers
              .filter(member => {
                const query = singleNicknameMemberQuery.trim().toLocaleLowerCase();
                return !query || member.name.toLocaleLowerCase().includes(query) || member.user_id.includes(query);
              })
              .map(member => {
                const name = String(member.name || '').trim();
                const id = String(member.user_id || '').trim();
                const isPlaceholder = /^(?:facebook(?:\s+user)?|messenger(?:\s+user)?|unknown|unnamed|user)(?:\s+\d+)?(?:\s*[·•-]+\s*\d{4,32})?(?:\s*[·•-]\s*\d{6,32})?$/i.test(name);
                const safeName = !name || /^\d{6,32}$/.test(name) || name === id || isPlaceholder
                  ? 'Name unavailable ····' + id.slice(-4)
                  : name;
                return <option key={member.user_id} value={member.user_id}>{safeName}</option>;
              })}
          </select>
        </label>
        <p className="ops-footnote">{groupMembersStatus}</p>
        <div className="ops-button-row">
          <button className="ops-button ops-button-muted" onClick={diagnoseGroupMembers} disabled={!authenticated || !selectedGroup || busy || memberDiagnosticsStatus === 'Running member-name diagnostics…'}>
            <Activity size={14}/> Diagnose member names
          </button>
        </div>
        {memberDiagnosticsStatus && <p className="ops-footnote" role="status">{memberDiagnosticsStatus}</p>}
        {memberDiagnostics && <pre className="ops-code-preview" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 320, overflow: 'auto' }}>{JSON.stringify(memberDiagnostics, null, 2)}</pre>}
        <label className="ops-label">Nickname for this member
          <input value={singleNickname} maxLength={80} onChange={e => setSingleNickname(e.target.value)} placeholder="Nickname for selected member" />
        </label>
        <div className="ops-button-row">
          <button className="ops-button" onClick={runSingleSetNN} disabled={busy || !authenticated || !selectedGroup || !singleNicknameTargetId || !singleNickname.trim()}><Check size={14}/> Set this member</button>
        </div>
        <p className="ops-footnote" role="status">{singleNicknameStatus}</p>
      </Panel>}

      </div>
      <div style={{ display: activeTab === 'groups' ? 'contents' : 'none' }}>
      <Panel title="Command playground" eyebrow="COMMANDS" icon={Command}>
        <p className="ops-copy">Run a supported command in the selected group.</p>
        <label className="ops-label">Messenger group
          <select value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)}>
            <option value="">Select a recently observed group</option>
            {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name}</option>)}
          </select>
        </label>
        <label className="ops-label">Supported command
          <select value={command} onChange={e => setCommand(e.target.value)}>
            <option value="!help">!help</option><option value="!ping">!ping</option><option value="!rpg help">!rpg help</option>
          </select>
        </label>
        <div className="ops-code-preview"><span>COMMAND</span><code>{command}</code></div>
        <button className="ops-button" onClick={executeCommand} disabled={busy || !authenticated || !selectedGroup}><Play size={14}/> Execute command</button>
        <p className="ops-footnote">{commandStatus}</p>
      </Panel>

      <div className="deadpool-panel mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="deadpool-eyebrow">GLOBAL BANAT CONTROL</p>
          <h2 className="mt-1 text-base font-medium text-white/85">/ + \\ across all GCs</h2>
          <p className="mt-1 text-xs text-white/40">Immediately disables both public Banat pools in every known group chat.</p>
        </div>
        <button
          type="button"
          className="deadpool-button w-full justify-center md:w-auto md:min-w-[240px]"
          disabled={globalBanatBusy || !authenticated || !onDisableAllBanat}
          onClick={onDisableAllBanat}
        >
          {globalBanatBusy ? 'TURNING OFF…' : 'TURN OFF ALL / + \\'}
        </button>
      </div>

      </div>
      <div style={{ display: activeTab === 'groups' ? 'contents' : 'none' }}>
      <Panel title="Group manager" eyebrow="MESSENGER" icon={Users}>
        <p className="ops-copy">Each group has independent controls. / Banat, backslash Banat, games, and the main bot can be managed separately.</p>
        <GroupManager
          groups={groups}
          selectedGroup={selectedGroup}
          onSelect={setSelectedGroup}
          busy={busy}
          locked={!authenticated}
          onToggle={toggleGroupSetting}
          members={groupMembers}
          selectedTargetId={selectedTargetId}
          onPickTarget={setSelectedTargetId}
          bangEnabled={selectedBangEnabled}
          jaidenIntervalSeconds={jaidenIntervalSeconds}
          onJaidenIntervalChange={setJaidenIntervalSeconds}
          jaidenCooldownMode={jaidenCooldownMode}
          onJaidenCooldownModeChange={setJaidenCooldownMode}
          jaidenReplyMode={jaidenReplyMode}
          onJaidenReplyModeChange={setJaidenReplyMode}
          jaidenTypingEnabled={jaidenTypingEnabled}
          onJaidenTypingChange={setJaidenTypingEnabled}
          onSaveTarget={bang => void saveBanatTarget(bang)}
          onClearTarget={() => void clearBanatTarget()}
          targetStatus={targetStatus}
          groupStatus={groupStatus}
          onRefresh={() => void refreshGroups()}
          onForceClean={() => void forceCleanGroupCache()}
          cleaningCache={groupCacheCleaning}
          cacheStatus={groupCacheStatus}
          onArchive={(group, archived) => void archiveGroup(group, archived)}
          onLeave={group => void leaveGroup(group)}
          onOpenChat={group => setChatFor(group)}
          renderProfile={(group, acc) => <>
            <DashboardModerationActions
              apiUrl={API_URL}
              dashboardKey={dashboardKey}
              threadId={group.thread_id}
              members={groupMembers}
              disabled={busy || !authenticated}
              onComplete={message => { recordAudit(message); setGroupStatus(message); }}
            />
            <AntiSpamCard
              threadId={group.thread_id}
              disabled={busy || !authenticated}
              request={request}
              acc={acc}
            />
            <GroupProfileCard
              threadId={group.thread_id}
              groupName={group.name}
              disabled={busy || !authenticated}
              request={request}
              acc={acc}
              onUpdated={result => {
                if (result.kind === 'title' && result.title) {
                  setGroups(current => current.map(item =>
                    item.thread_id === group.thread_id ? { ...item, name: result.title! } : item
                  ));
                }
                recordAudit((result.kind === 'title' ? 'Changed group name in ' : 'Changed group photo in ') + group.name);
              }}
            />
          </>}
        />
      </Panel>

      </div>
      <div style={{ display: activeTab === 'status' ? 'contents' : 'none' }}>
      <Panel title="Deployment health" eyebrow="HOSTING" icon={GitBranch}>
        <div className="ops-health-summary">
          <div><span className="ops-health-label">Live process check</span><strong>{!browserOnline ? 'Device offline' : healthError && liveHealth ? 'Stale data' : liveHealth ? (liveHealth.ok ? 'Healthy' : 'Degraded') : (healthError ? 'Unavailable' : 'Checking…')}</strong></div>
          <span className={'ops-health-pill ' + (!browserOnline ? 'is-bad' : healthError && liveHealth ? 'is-pending' : liveHealth ? (liveHealth.ok ? 'is-good' : 'is-bad') : (healthError ? 'is-bad' : 'is-pending'))}>{!browserOnline ? 'DEVICE OFFLINE' : healthError && liveHealth ? 'STALE' : liveHealth ? (liveHealth.ok ? 'HEALTHY' : 'DEGRADED') : (healthError ? 'OFFLINE' : 'CHECKING')}</span>
        </div>
        <div className="ops-status-row"><span>Messenger connection</span><b>{typeof liveHealth?.watchdog?.messengerConnected === 'boolean' ? (liveHealth.watchdog.messengerConnected ? 'Connected' : 'Disconnected') : 'Unknown'}</b></div>
        <div className="ops-status-row"><span>Database</span><b>{liveHealth?.database === true ? 'Reachable' : liveHealth?.database === false ? 'Unavailable' : 'Unknown'}</b></div>
        <div className="ops-status-row"><span>Watchdog mode</span><b>{liveHealth?.watchdog?.mode ? liveHealth.watchdog.mode.toUpperCase() : 'Unknown'}</b></div>
        <div className="ops-status-row"><span>Listener activity</span><b>{typeof liveHealth?.watchdog?.listenerActivityAgeMs === 'number' && liveHealth.watchdog.messengerConnected ? (Math.floor(liveHealth.watchdog.listenerActivityAgeMs / 1000) + 's ago') : 'No recent activity'}</b></div>
        <div className="ops-status-row"><span>LiveChat subscriptions</span><b>{liveChatStats ? liveChatStats.active_threads + ' / ' + liveChatStats.max_threads : 'Unavailable'}</b></div>
        <div className="ops-status-row"><span>Buffered chat messages</span><b>{liveChatStats ? liveChatStats.buffered_messages.toLocaleString() : 'Unavailable'}</b></div>
        <div className="ops-status-row"><span>Process RSS / heap</span><b>{liveChatStats ? liveChatStats.rss_mb.toFixed(1) + ' / ' + liveChatStats.heap_used_mb.toFixed(1) + ' MB' : 'Unavailable'}</b></div>
        {liveChatStatsError && <p className="ops-health-error" role="status">{liveChatStatsError}</p>}
        {healthError && <p className="ops-health-error" role="status">{healthError}</p>}
        <p className="ops-footnote">Last successful response: {healthCheckedAt ? new Date(healthCheckedAt).toLocaleTimeString() : 'none yet'} · refreshes every 30 seconds</p>
        <div className="ops-status-row"><span>Bot uptime</span><b>{deployment?.uptime_seconds == null ? '—' : Math.floor(deployment.uptime_seconds / 3600) + 'h ' + Math.floor((deployment.uptime_seconds % 3600) / 60) + 'm'}</b></div>
        <div className="ops-status-row"><span>Commit</span><b>{deployment?.version ? deployment.version.slice(0, 10) : 'Not exposed'}</b></div>
        <p className="ops-footnote">{deploymentStatus}</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'system' ? 'contents' : 'none' }}>
      <Panel title="Reaction engine" eyebrow="MESSENGER / BANAT" icon={Smile}>
        <p className="ops-copy">Choose which allowed ECLIPSE messages receive a reaction. The selection is stored on the bot and survives dashboard/browser changes and bot restarts.</p>
        <div className="grid gap-2 md:grid-cols-2">
          <label className="ops-check"><input className="ec-pill-toggle" type="checkbox" role="switch" checked={reactionConfig.owner_messages} onChange={e => setReactionConfig(p => ({...p, owner_messages:e.target.checked}))}/> Owner messages</label>
          <label className="ops-check"><input className="ec-pill-toggle" type="checkbox" role="switch" checked={reactionConfig.eclipse_messages} onChange={e => setReactionConfig(p => ({...p, eclipse_messages:e.target.checked}))}/> ECLIPSE messages</label>
        </div>
        <label className="ops-label">Reaction
          <select value={reactionConfig.reaction} onChange={e => setReactionConfig(p => ({...p, reaction:e.target.value}))}>
            {['😆','😂','🤣','😭','💀','❤️','🔥','👍','😮','😢','😡'].map(emoji => <option key={emoji} value={emoji}>{emoji}</option>)}
          </select>
        </label>
        <div className="ops-button-row"><button className="ops-button" onClick={saveReactionConfig} disabled={!authenticated || !API_URL}><Save size={14}/>{reactionSaved ? 'Saved' : 'Save reaction'}</button></div>
        <p className="ops-footnote">{reactionSyncStatus}</p>
      </Panel>

      <Panel title="Appearance" eyebrow="PERSONALIZATION" icon={Palette}>
        <p className="ops-copy">Choose a complete dashboard theme or build your own. Changes preview immediately and save automatically.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {THEME_PRESETS.map(theme => <button key={theme.id} type="button" aria-pressed={appearance.theme === theme.id}
            onClick={() => setAppearance(p => ({ ...p, theme: theme.id, background: theme.background, accent: theme.accent }))}
            className="rounded-xl border p-3 text-left transition"
            style={{ borderColor: appearance.theme === theme.id ? theme.accent : 'var(--eclipse-border-strong)', background: theme.background, color: '#f4eff8', boxShadow: appearance.theme === theme.id ? '0 0 0 1px ' + theme.accent : 'none' }}>
            <span className="mb-2 flex items-center justify-between gap-2"><strong className="text-sm">{theme.name}</strong>{appearance.theme === theme.id && <Check size={15}/>}</span>
            <span className="block text-xs opacity-70">{theme.description}</span>
            <span className="mt-3 flex gap-1"><i className="h-2 w-7 rounded-full" style={{background:theme.accent}}/><i className="h-2 w-7 rounded-full" style={{background:'#ffffff55'}}/><i className="h-2 w-7 rounded-full" style={{background:'#ffffff22'}}/></span>
          </button>)}
          <button type="button" aria-pressed={appearance.theme === 'custom'} onClick={() => setAppearance(p => ({ ...p, theme: 'custom' }))}
            className="rounded-xl border p-3 text-left transition"
            style={{ borderColor: appearance.theme === 'custom' ? appearance.accent : 'var(--eclipse-border-strong)', background: appearance.background, color: '#f4eff8', boxShadow: appearance.theme === 'custom' ? '0 0 0 1px ' + appearance.accent : 'none' }}>
            <span className="mb-2 flex items-center justify-between gap-2"><strong className="text-sm">Custom theme</strong>{appearance.theme === 'custom' && <Check size={15}/>}</span>
            <span className="block text-xs opacity-70">Pick your own background and accent colors.</span>
            <span className="mt-3 flex gap-1"><i className="h-2 w-7 rounded-full" style={{background:appearance.background}}/><i className="h-2 w-7 rounded-full" style={{background:appearance.accent}}/></span>
          </button>
        </div>
        {appearance.theme === 'custom' && <>
          <label className="ops-label">Background color<div className="ops-color-row"><input type="color" value={appearance.background} onChange={e => setAppearance(p => ({...p, background:e.target.value}))}/><code>{appearance.background}</code></div></label>
          <label className="ops-label">Accent color<div className="ops-color-row"><input type="color" value={appearance.accent} onChange={e => setAppearance(p => ({...p, accent:e.target.value}))}/><code>{appearance.accent}</code></div></label>
        </>}
        <label className="ops-label">Background shading <strong>{appearance.overlay}%</strong><input type="range" min={35} max={95} value={appearance.overlay} onChange={e => setAppearance(p => ({...p, overlay:Number(e.target.value)}))}/></label>
        <label className="ops-label">Panel transparency <strong>{100 - appearance.glass}%</strong><input type="range" min={45} max={95} value={appearance.glass} onChange={e => setAppearance(p => ({...p, glass:Number(e.target.value)}))}/></label>
        <label className="ops-check"><input className="ec-pill-toggle" type="checkbox" role="switch" checked={appearance.compact} onChange={e => setAppearance(p => ({...p, compact:e.target.checked}))}/> Compact panel spacing</label>
        <div className="ops-button-row"><button className="ops-button ops-button-muted" onClick={() => setAppearance(defaults)}><RotateCcw size={13}/> Reset to Eclipse Dark</button></div>
        <p className="ops-footnote" role="status">{appearanceSyncStatus}</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'activity' ? 'contents' : 'none' }}>
      <Panel title="Delivery summary" eyebrow="ACTIVITY" icon={Activity}>
        {deliveryAnalytics ? <>
          <div className="ops-delivery-kpis">
            <div><span>Successful</span><strong>{deliveryAnalytics.sent.toLocaleString()}</strong></div>
            <div><span>Failed</span><strong>{deliveryAnalytics.failed.toLocaleString()}</strong></div>
            <div><span>Success rate</span><strong>{deliveryAnalytics.success_rate == null ? '—' : deliveryAnalytics.success_rate + '%'}</strong></div>
            <div><span>Avg. queue-to-result</span><strong>{deliveryAnalytics.avg_latency_ms.toLocaleString()} ms</strong></div>
          </div>
          <div className="ops-delivery-chart-head"><strong>Hourly outcomes · last {deliveryAnalytics.hours}h</strong><span><i className="is-sent"/> Sent <i className="is-failed"/> Failed</span></div>
          {deliveryAnalytics.hourly.some(bucket => bucket.sent > 0 || bucket.failed > 0) ? <>
            <div className="ops-delivery-chart" role="img" aria-label="Hourly Messenger send outcomes, successful and failed">
              {deliveryAnalytics.hourly.map(bucket => {
                const peak = Math.max(1, ...deliveryAnalytics.hourly.map(item => item.sent + item.failed));
                const sentHeight = bucket.sent ? Math.max(4, Math.round(bucket.sent / peak * 76)) : 0;
                const failedHeight = bucket.failed ? Math.max(4, Math.round(bucket.failed / peak * 76)) : 0;
                return <div className="ops-delivery-column" key={bucket.hour} title={new Date(bucket.hour).toLocaleString() + ': ' + bucket.sent + ' sent, ' + bucket.failed + ' failed'}>
                  <div className="ops-delivery-bars"><span className="ops-delivery-sent-bar" style={{ height: sentHeight + 'px' }}/><span className="ops-delivery-failed-bar" style={{ height: failedHeight + 'px' }}/></div>
                </div>;
              })}
            </div>
            <div className="ops-delivery-axis"><span>{deliveryAnalytics.hourly.length ? new Date(deliveryAnalytics.hourly[0].hour).toLocaleTimeString([], { hour: '2-digit' }) : ''}</span><span>Now</span></div>
          </> : <div className="ops-delivery-empty" role="status">No deliveries in the last {deliveryAnalytics.hours} hours.</div>}
          <div className="ops-status-row"><span>Queue delays recorded (process lifetime)</span><b>{liveHealth && typeof (liveHealth as LiveHealth & { trafficGovernor?: { totalDelayed?: number } }).trafficGovernor?.totalDelayed === 'number' ? (liveHealth as LiveHealth & { trafficGovernor?: { totalDelayed?: number } }).trafficGovernor!.totalDelayed!.toLocaleString() : 'Not exposed'}</b></div>
          {Object.keys(deliveryAnalytics.failure_codes).length > 0 && <div className="ops-delivery-codes"><strong>Failure codes</strong>{Object.entries(deliveryAnalytics.failure_codes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([code, count]) => <div key={code}><code>{code}</code><b>{count}</b></div>)}</div>}
          {deliveryAnalytics.last_failure && <div className="ops-delivery-last-failure"><strong>Latest failure</strong><span>{deliveryAnalytics.last_failure.code} · {new Date(deliveryAnalytics.last_failure.at).toLocaleString()}</span><small>{deliveryAnalytics.last_failure.elapsed_ms.toLocaleString()} ms to failure{deliveryAnalytics.last_failure.attachment ? ' · attachment' : ''}</small></div>}
          <p className="ops-footnote">{deliveryAnalytics.note} Counts in the chart cover recorded outcomes, not incoming messages.</p>
        </> : <div className="ops-empty-state"><Activity size={23}/><strong>{deliveryAnalyticsError ? 'Delivery metrics unavailable' : 'Loading delivery metrics'}</strong><span>{deliveryAnalyticsError || 'Waiting for the authenticated delivery analytics endpoint.'}</span></div>}
        {deliveryAnalyticsError && deliveryAnalytics && <p className="ops-health-error" role="status">{deliveryAnalyticsError} Showing the last successful snapshot.</p>}
      </Panel>
      </div>

      <div style={{ display: activeTab === 'activity' ? 'contents' : 'none' }}>
      <Panel title="Activity timeline & audit" eyebrow="ACTIVITY" icon={ShieldCheck}>
        <p className="ops-copy">Recent bot events and dashboard actions in one timeline. Use Alerts & errors below for technical details.</p>
        {events.length ? <div className="ops-audit-list">{events.slice(0, 6).map(event => <div key={event.id}><span>{event.message}</span><time>{new Date(event.created_at).toLocaleString()}</time></div>)}</div> : null}
        {auditRows.slice(0, 4).map((row, i) => <div key={row.at + i} className="ops-audit-list"><div><span>{row.message}</span><time>{new Date(row.at).toLocaleString()}</time></div></div>)}
        {!events.length && !auditRows.length && <div className="ops-empty-state"><ShieldCheck size={23}/><strong>No actions recorded</strong><span>Live server events and local preference changes appear here.</span></div>}
        <p className="ops-footnote">Bot events come from the server. Dashboard-only changes are saved in this browser.</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'activity' ? 'contents' : 'none' }}>
      <Panel title="Alerts & errors" eyebrow="ACTIVITY / DETAILS" icon={AlertTriangle}>
        {apiError ? <div className="ops-empty-state" role="alert"><AlertTriangle size={23}/><strong>Latest dashboard error</strong><span>{apiError}</span></div> : null}
        <div className="ops-diagnostic-toolbar">
          <input aria-label="Search diagnostic events" value={eventQuery} onChange={e => setEventQuery(e.target.value)} placeholder="Search errors, codes, or thread IDs…" />
          <select aria-label="Filter diagnostic events" value={eventType} onChange={e => setEventType(e.target.value as typeof eventType)}>
            <option value="errors">Errors & warnings</option><option value="send-failed">Send failures</option><option value="login-failed">Login failures</option><option value="all">All events</option>
          </select>
          <button type="button" className="ops-button ops-button-muted" onClick={exportDiagnosticEvents} disabled={!diagnosticEvents.length}><Download size={13}/> Export</button>
        </div>
        {diagnosticStatus && <p className="ops-footnote" role="status">{diagnosticStatus}</p>}
        {diagnosticEvents.map(event => <article className="ops-diagnostic-event" key={event.id}>
          <div className="ops-diagnostic-event-head"><div><strong>{event.type.replace(/-/g, ' ')}</strong><time>{new Date(event.created_at).toLocaleString()}</time></div><button type="button" className="ops-button ops-button-muted" aria-label="Copy diagnostic event" title="Copy diagnostic event" onClick={() => { void navigator.clipboard.writeText(JSON.stringify(event, null, 2)).then(() => setDiagnosticStatus('Copied event details.')).catch(() => setDiagnosticStatus('Clipboard access is unavailable in this browser.')); }}><Copy size={13}/></button></div>
          <p>{event.message}</p>
          {event.meta && Object.keys(event.meta).length > 0 && <details><summary>Technical details</summary><pre>{JSON.stringify(event.meta, null, 2)}</pre></details>}
        </article>)}
        {!diagnosticEvents.length && <div className="ops-empty-state"><Check size={23}/><strong>No matching diagnostic events</strong><span>{events.length ? 'Try another filter or search term.' : 'Events appear here when the bot records a send, login, or system issue.'}</span></div>}
        <p className="ops-footnote">Event history is held in memory by the bot and resets when its process restarts. Export important incidents before restarting.</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'system' ? 'contents' : 'none' }}>
      <Panel title="Backup & recovery" eyebrow="CONFIGURATION" icon={Archive}>
        <p className="ops-copy">Export or import your dashboard appearance settings.</p>
        <div className="ops-button-row">
          <button className="ops-button" onClick={exportPreferences}><Database size={14}/> Export preferences</button>
          <label className="ops-button ops-button-muted">Import preferences<input className="hidden" type="file" accept="application/json,.json" onChange={async e => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!file) return;
            try {
              const parsed = JSON.parse(await file.text()) as Partial<Appearance>;
              const next = { ...defaults, ...parsed };
              if (!Number.isInteger(next.overlay) || next.overlay < 35 || next.overlay > 95 ||
                  !Number.isInteger(next.glass) || next.glass < 45 || next.glass > 95 ||
                  !/^#[0-9a-f]{6}$/i.test(next.accent) || typeof next.compact !== 'boolean') {
                throw new Error('The file does not contain valid dashboard appearance preferences.');
              }
              setAppearance(next);
              setApiError('');
              setAppearanceSyncStatus('Imported preferences into the editor. Press Save appearance to persist them.');
              recordAudit('Imported dashboard appearance preferences');
            } catch (error) {
              setApiError(error instanceof Error ? error.message : 'Could not import preferences.');
            }
          }}/></label>
        </div>
        <p className="ops-footnote">These files contain appearance settings only.</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'system' ? 'contents' : 'none' }}>
      <Panel title="Location-aware activity" eyebrow="ANALYTICS" icon={MapPin}>
        <p className="ops-copy">Share this device's location only after approving the browser prompt. If connected, the authenticated server keeps it in memory for up to one hour; it is never written to the Messenger session store.</p>
        {sharedLocation ? <>
          <div className="ops-status-row"><span>Latitude</span><b>{sharedLocation.latitude}</b></div>
          <div className="ops-status-row"><span>Longitude</span><b>{sharedLocation.longitude}</b></div>
          <div className="ops-status-row"><span>Accuracy</span><b>About {sharedLocation.accuracy} m</b></div>
          <p className="ops-footnote">Shared location expires {sharedLocation.expires_at ? new Date(sharedLocation.expires_at).toLocaleString() : 'when this page is closed'}.</p>
          <button className="ops-button ops-button-muted" onClick={() => void clearLocation()}><RotateCcw size={13}/> Clear location</button>
        </> : <div className="ops-empty-state"><MapPin size={23}/><strong>Location not shared</strong><span>{locationStatus}</span></div>}
        <button className="ops-button" onClick={requestLocation} disabled={locationBusy}>{locationBusy ? <Clock3 size={14}/> : <MapPin size={14}/>} {locationBusy ? 'Requesting permission…' : 'Share my location'}</button>
        <p className="ops-footnote">Requires HTTPS (or localhost) and your explicit browser permission.</p>
      </Panel>
      </div>
    </div>
    {chatFor && <LiveChat
      key={chatFor.thread_id}
      threadId={chatFor.thread_id}
      groupName={chatFor.name}
      memberCount={chatFor.participant_count}
      disabled={!authenticated}
      request={request}
      onClose={() => setChatFor(null)}
    />}

  </div>;
}
