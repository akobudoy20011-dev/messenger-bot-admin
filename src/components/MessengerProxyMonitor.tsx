import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Gauge, RefreshCw, ShieldAlert } from 'lucide-react';

type Usage = {
  ready?: boolean;
  blocked?: boolean;
  cycle?: string | null;
  allowance_bytes?: number;
  allowance_gb?: number;
  used_bytes?: number;
  used_gb?: number;
  uploaded_bytes?: number;
  downloaded_bytes?: number;
  remaining_bytes?: number;
  hard_stop_bytes?: number;
  hard_stop_gb?: number;
  warning_threshold_bytes?: number;
  critical_threshold_bytes?: number;
  last_alert?: string;
  accounting?: string;
  note?: string;
};

type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  authenticated: boolean;
};

function bytes(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return '—';
  if (amount >= 1_000_000_000) return (amount / 1_000_000_000).toFixed(2) + ' GB';
  if (amount >= 1_000_000) return (amount / 1_000_000).toFixed(1) + ' MB';
  if (amount >= 1_000) return (amount / 1_000).toFixed(1) + ' KB';
  return Math.round(amount) + ' B';
}

function dateLabel(value: string | null | undefined) {
  if (!value || !/^\\d{4}-\\d{2}$/.test(value)) return 'Unavailable';
  const [year, month] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export default function MessengerProxyMonitor({ request, authenticated }: Props) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [network, setNetwork] = useState<any>(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (quiet = false) => {
    if (!authenticated) {
      setError('Owner dashboard authentication is required to view proxy usage.');
      return;
    }
    if (!quiet) setLoading(true);
    try {
      const [usagePayload, settingsPayload] = await Promise.all([
        request('/api/dashboard/messenger-proxy/usage'),
        request('/api/dashboard/messenger-proxy/settings'),
      ]);
      if (!usagePayload?.ok || !usagePayload.usage) throw new Error('Proxy usage endpoint returned an incomplete response.');
      setUsage(usagePayload.usage);
      setNetwork(settingsPayload);
      setUpdatedAt(Date.now());
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load proxy monitor data.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [authenticated, request]);

  useEffect(() => {
    void refresh();
    if (!authenticated) return;
    const timer = window.setInterval(() => void refresh(true), 10_000);
    return () => window.clearInterval(timer);
  }, [authenticated, refresh]);

  const allowance = Number(usage?.allowance_bytes || 2_000_000_000);
  const used = Math.max(0, Number(usage?.used_bytes || 0));
  const percent = allowance > 0 ? Math.min(100, (used / allowance) * 100) : 0;
  const warning = Number(usage?.warning_threshold_bytes || 1_400_000_000);
  const critical = Number(usage?.critical_threshold_bytes || 1_700_000_000);
  const hardStop = Number(usage?.hard_stop_bytes || 1_800_000_000);
  const blocked = usage?.blocked === true;
  const meterReady = usage?.ready === true;
  const proxyActive = network?.active_enabled !== false;
  const thresholdLabel = blocked || used >= hardStop ? 'HARD STOP' : used >= critical ? 'CRITICAL' : used >= warning ? 'WARNING' : 'NORMAL';
  const thresholdTone = blocked || used >= hardStop ? '#f08a98' : used >= critical ? '#efb16d' : used >= warning ? '#e8cc78' : '#83d5a9';

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }} aria-label="Messenger proxy bandwidth monitor">
    <header className="ops-panel-head">
      <div><p>NETWORK / BANDWIDTH TELEMETRY</p><h3>Proxy monitor</h3></div>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={loading} aria-label="Refresh proxy monitor">
        <RefreshCw size={13} className={loading ? 'animate-spin' : ''}/>{loading ? ' Updating…' : ' Refresh'}
      </button>
    </header>
    <p className="ops-copy">Live estimate from instrumented Messenger HTTP and MQTT/WebSocket proxy sockets. Automatically refreshes every 10 seconds.</p>
    {error && <p role="alert" className="ops-health-error">{error}</p>}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:9,marginTop:14}}>
      <div className="ops-health-summary" style={{background:'#17191f',border:'1px solid #30333d',color:'#f3f4f6',borderRadius:14,boxShadow:'none'}}><div><span className="ops-health-label" style={{color:'#aeb4c2'}}>MONTHLY USAGE</span><strong style={{color:'#f5f6fa'}}>{usage ? bytes(used) : '—'}</strong></div><Gauge size={17} color="#aeb7ca"/></div>
      <div className="ops-health-summary" style={{background:'#17191f',border:'1px solid #30333d',color:'#f3f4f6',borderRadius:14,boxShadow:'none'}}><div><span className="ops-health-label" style={{color:'#aeb4c2'}}>ALLOWANCE REMAINING</span><strong style={{color:'#f5f6fa'}}>{usage ? bytes(Math.max(0, allowance - used)) : '—'}</strong></div><Activity size={17} color="#aeb7ca"/></div>
      <div className="ops-health-summary" style={{background:'#17191f',border:'1px solid #30333d',color:'#f3f4f6',borderRadius:14,boxShadow:'none'}}><div><span className="ops-health-label" style={{color:'#aeb4c2'}}>SAFETY HEADROOM</span><strong style={{color:'#f5f6fa'}}>{usage ? bytes(Math.max(0, hardStop - used)) : '—'}</strong></div><ShieldAlert size={17} color="#aeb7ca"/></div>
    </div>
    <div style={{marginTop:14,padding:13,border:'1px solid rgba(255,255,255,.08)',borderRadius:11,background:'rgba(0,0,0,.16)'}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'center',flexWrap:'wrap'}}>
        <strong style={{fontSize:11,color:'rgba(255,255,255,.8)'}}>Monthly allowance · {usage?.allowance_gb ?? 2} GB</strong>
        <span style={{fontSize:10,fontWeight:800,color:thresholdTone}}>{thresholdLabel} · {percent.toFixed(1)}%</span>
      </div>
      <div role="progressbar" aria-label="Monthly proxy bandwidth used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(percent.toFixed(1))} style={{height:9,marginTop:10,borderRadius:99,overflow:'hidden',background:'rgba(255,255,255,.09)'}}>
        <div style={{height:'100%',width:percent+'%',borderRadius:99,background:thresholdTone,transition:'width .3s ease'}}/>
      </div>
      <div style={{display:'flex',justifyContent:'space-between',gap:8,marginTop:8,color:'rgba(255,255,255,.42)',fontSize:9}}>
        <span>Warning {bytes(warning)}</span><span>Critical {bytes(critical)}</span><span>Hard stop {bytes(hardStop)}</span>
      </div>
    </div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10,marginTop:12}}>
      <div style={{padding:13,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.02)'}}>
        <p className="ops-eyebrow">CONNECTION ENFORCEMENT</p>
        <div className="ops-status-row"><span>Proxy mode</span><b>{proxyActive ? 'PROXY' : 'DIRECT'}</b></div>
        <div className="ops-status-row"><span>Usage meter</span><b style={{color:meterReady?'#83d5a9':'#efb16d'}}>{meterReady?'READY':'NOT READY'}</b></div>
        <div className="ops-status-row"><span>Login guard</span><b style={{color:blocked?'#f08a98':'#83d5a9'}}>{blocked?'BLOCKED':'PERMITTED'}</b></div>
        <div className="ops-status-row"><span>Saved / active mismatch</span><b>{network?.restart_required ? 'RESTART NEEDED' : 'NO'}</b></div>
      </div>
      <div style={{padding:13,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.02)'}}>
        <p className="ops-eyebrow">TRAFFIC BREAKDOWN</p>
        <div className="ops-status-row"><span>Uploaded</span><b>{usage ? bytes(usage.uploaded_bytes) : '—'}</b></div>
        <div className="ops-status-row"><span>Downloaded</span><b>{usage ? bytes(usage.downloaded_bytes) : '—'}</b></div>
        <div className="ops-status-row"><span>Last threshold alert</span><b>{String(usage?.last_alert || '—').replace(/_/g,' ').toUpperCase()}</b></div>
        <div className="ops-status-row"><span>Usage cycle</span><b>{dateLabel(usage?.cycle)}</b></div>
      </div>
    </div>
    <div style={{display:'flex',alignItems:'center',gap:7,marginTop:12,color:meterReady?'#83d5a9':'#efb16d',fontSize:10}}>
      {meterReady ? <CheckCircle2 size={14}/> : <AlertTriangle size={14}/>}
      <span>{meterReady ? (blocked ? 'Bandwidth safety cutoff is active; proxy logins are blocked.' : 'Usage meter initialized and persisting to Neon.') : 'Meter unavailable or not initialized. Proxy login protection remains fail-closed.'}</span>
    </div>
    <p className="ops-footnote" style={{marginTop:8}}>{usage?.note || 'Usage is an estimate from instrumented proxy sockets, not provider-certified billing data.'}</p>
    <p className="ops-footnote">Daily history, individual proxy-pool members, and live socket counts are not exposed by the current bot API, so this panel does not invent those values.</p>
    <p className="ops-footnote" role="status">{updatedAt ? 'Last updated ' + new Date(updatedAt).toLocaleTimeString() + ' · polling every 10 seconds' : 'Waiting for first successful reading.'}</p>
  </section>;
}
