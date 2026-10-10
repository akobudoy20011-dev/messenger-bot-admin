import { useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, Archive, Check, Clock3, Command,
  Database, GitBranch, MapPin, Palette, Play, RotateCcw, Save, ShieldCheck, Users
} from 'lucide-react';

type Appearance = {
  overlay: number;
  accent: string;
  glass: number;
  compact: boolean;
};

const APPEARANCE_KEY = 'eclipse-dashboard-appearance-v1';
const AUDIT_KEY = 'eclipse-dashboard-local-audit-v1';
const defaults: Appearance = { overlay: 76, accent: '#e8e8e8', glass: 78, compact: false };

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

export default function OperationsHub() {
  const [nickname, setNickname] = useState('akobudoy');
  const [interval, setInterval] = useState(10);
  const [command, setCommand] = useState('.help');
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  const [saved, setSaved] = useState(false);
  const [auditRows, setAuditRows] = useState<Array<{message:string;at:string}>>([]);
  const [locationStatus, setLocationStatus] = useState('Location has not been shared.');
  const [locationBusy, setLocationBusy] = useState(false);
  const [sharedLocation, setSharedLocation] = useState<{latitude:number;longitude:number;accuracy:number;capturedAt:string}|null>(null);

  useEffect(() => {
    document.documentElement.style.setProperty('--ops-overlay', String(appearance.overlay / 100));
    document.documentElement.style.setProperty('--ops-glass', String(appearance.glass / 100));
    document.documentElement.style.setProperty('--ops-accent', appearance.accent);
    document.documentElement.classList.toggle('ops-compact', appearance.compact);
  }, [appearance]);

  useEffect(() => {
    try {
      const rows = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]');
      if (Array.isArray(rows)) setAuditRows(rows);
    } catch { /* Ignore malformed local history. */ }
  }, []);

  const preview = useMemo(() => '.setnn ' + interval + ' ' + nickname.trim(), [interval, nickname]);

  const saveAppearance = () => {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
    document.documentElement.style.setProperty('--ops-overlay', String(appearance.overlay / 100));
    document.documentElement.style.setProperty('--ops-glass', String(appearance.glass / 100));
    document.documentElement.style.setProperty('--ops-accent', appearance.accent);
    audit('Dashboard appearance preferences saved');
    setAuditRows(JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]'));
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  const requestLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocationStatus('Location is not supported by this browser.');
      return;
    }
    setLocationBusy(true);
    setLocationStatus('Waiting for your permission…');
    navigator.geolocation.getCurrentPosition(
      position => {
        const location = {
          latitude: Number(position.coords.latitude.toFixed(5)),
          longitude: Number(position.coords.longitude.toFixed(5)),
          accuracy: Math.round(position.coords.accuracy),
          capturedAt: new Date(position.timestamp).toISOString(),
        };
        setSharedLocation(location);
        setLocationStatus('Location shared with this dashboard session only.');
        setLocationBusy(false);
        audit('Location shared by explicit browser permission');
        setAuditRows(JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]'));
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

  const clearLocation = () => {
    setSharedLocation(null);
    setLocationStatus('Location cleared from this dashboard session.');
  };

  const recordPreview = () => {
    audit('Previewed command: ' + command.trim());
    setAuditRows(JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]'));
  };

  return <div className="ops-hub">
    <div className="ops-section-intro">
      <div><p className="ops-eyebrow">OPERATIONS / CONTROL</p><h2>Control modules</h2><p>Manage bot controls, review system status, and adjust your dashboard preferences.</p></div>
      <span className="ops-local-badge"><Activity size={12}/> Dashboard ready</span>
    </div>

    <div className="ops-feature-grid">
      <Panel title="SetNN visual controller" eyebrow="BOT CONTROL" icon={Clock3}>
        <p className="ops-copy">Configure the nickname and interval before sending a SetNN job.</p>
        <label className="ops-label">Nickname<input value={nickname} maxLength={80} onChange={e => setNickname(e.target.value)} placeholder="Nickname for members" /></label>
        <label className="ops-label">Interval <strong>{interval}s</strong><input type="range" min={2} max={60} value={interval} onChange={e => setInterval(Number(e.target.value))}/></label>
        <div className="ops-code-preview"><span>COMMAND PREVIEW</span><code>{preview}</code></div>
        <button className="ops-button" disabled={!nickname.trim()} title="The current dashboard API does not expose a verified SetNN job endpoint"><Play size={14}/> Run job <span className="ops-button-note">API required</span></button>
        <p className="ops-footnote">Execution is not enabled until the bot API exposes an authenticated start/progress/stop endpoint.</p>
      </Panel>

      <Panel title="Command playground" eyebrow="COMMANDS" icon={Command}>
        <p className="ops-copy">Check a command before running it. Preview records stay in this browser.</p>
        <label className="ops-label">Command<input value={command} onChange={e => setCommand(e.target.value)} placeholder=".help" /></label>
        <div className="ops-code-preview"><span>INPUT</span><code>{command.trim() || 'Enter a command'}</code></div>
        <button className="ops-button" onClick={recordPreview} disabled={!command.trim()}><Check size={14}/> Record preview</button>
        <p className="ops-footnote">Live execution requires a server-side command allowlist and permission checks.</p>
      </Panel>

      <Panel title="Group manager" eyebrow="MESSENGER" icon={Users}>
        <div className="ops-empty-state"><Users size={23}/><strong>Waiting for group data</strong><span>The current dashboard snapshot does not expose a verified group directory yet.</span></div>
        <div className="ops-status-row"><span>Group directory</span><b>Not connected</b></div>
      </Panel>

      <Panel title="Deployment health" eyebrow="HOSTING" icon={GitBranch}>
        <div className="ops-status-row"><span>Dashboard build</span><b>Frontend loaded</b></div>
        <div className="ops-status-row"><span>Live deploy / commit</span><b>API integration needed</b></div>
        <div className="ops-status-row"><span>Restart / redeploy</span><b>Not exposed</b></div>
        <p className="ops-footnote">No restart action is shown as available without an authenticated hosting integration.</p>
      </Panel>

      <Panel title="Appearance" eyebrow="PERSONALIZATION" icon={Palette}>
        <p className="ops-copy">Adjust background shading, panel transparency, and accent color for this browser.</p>
        <label className="ops-label">Background darkness <strong>{appearance.overlay}%</strong><input type="range" min={35} max={95} value={appearance.overlay} onChange={e => setAppearance(p => ({...p, overlay:Number(e.target.value)}))}/></label>
        <label className="ops-label">Panel transparency <strong>{100 - appearance.glass}%</strong><input type="range" min={45} max={95} value={appearance.glass} onChange={e => setAppearance(p => ({...p, glass:Number(e.target.value)}))}/></label>
        <label className="ops-label">Accent color<div className="ops-color-row"><input type="color" value={appearance.accent} onChange={e => setAppearance(p => ({...p, accent:e.target.value}))}/><code>{appearance.accent}</code></div></label>
        <label className="ops-check"><input type="checkbox" checked={appearance.compact} onChange={e => setAppearance(p => ({...p, compact:e.target.checked}))}/> Compact panel spacing</label>
        <div className="ops-button-row"><button className="ops-button" onClick={saveAppearance}><Save size={14}/>{saved ? 'Saved' : 'Save appearance'}</button><button className="ops-button ops-button-muted" onClick={() => {setAppearance(defaults); document.documentElement.style.setProperty('--ops-overlay', String(defaults.overlay / 100)); document.documentElement.style.setProperty('--ops-glass', String(defaults.glass / 100)); document.documentElement.style.setProperty('--ops-accent', defaults.accent); document.documentElement.classList.remove('ops-compact');}}><RotateCcw size={13}/> Reset</button></div>
      </Panel>

      <Panel title="Admin action history" eyebrow="AUDIT" icon={ShieldCheck}>
        <p className="ops-copy">Local dashboard preferences and preview actions on this device.</p>
        {auditRows.length ? <div className="ops-audit-list">{auditRows.slice(0,5).map((row,i)=><div key={row.at + i}><span>{row.message}</span><time>{new Date(row.at).toLocaleString()}</time></div>)}</div> : <div className="ops-empty-state"><ShieldCheck size={23}/><strong>No local actions yet</strong><span>Dashboard-side previews and preference changes will appear here.</span></div>}
        <p className="ops-footnote">This is browser-local history, not a server-verified security audit log.</p>
      </Panel>

      <Panel title="Alerts & errors" eyebrow="DIAGNOSTICS" icon={AlertTriangle}>
        <div className="ops-empty-state"><Check size={23}/><strong>No additional alert source</strong><span>Existing runtime errors remain visible in the main dashboard. A dedicated alert feed needs a backend event source.</span></div>
      </Panel>

      <Panel title="Backup & recovery" eyebrow="CONFIGURATION" icon={Archive}>
        <p className="ops-copy">Export only dashboard appearance preferences. This does not include Facebook session data, tokens, or bot secrets.</p>
        <button className="ops-button" onClick={() => { const blob = new Blob([JSON.stringify(appearance,null,2)], {type:'application/json'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download='eclipse-dashboard-preferences.json'; a.click(); URL.revokeObjectURL(url); audit('Exported dashboard appearance preferences'); setAuditRows(JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]')); }}><Database size={14}/> Export preferences</button>
        <p className="ops-footnote">Full backup/restore requires a backend configuration endpoint.</p>
      </Panel>

      <Panel title="Location-aware activity" eyebrow="ANALYTICS" icon={MapPin}>
        <p className="ops-copy">Share this device's location only if you choose to. Your browser will ask for permission; nothing is collected automatically or sent to the bot server.</p>
        {sharedLocation ? <>
          <div className="ops-status-row"><span>Latitude</span><b>{sharedLocation.latitude}</b></div>
          <div className="ops-status-row"><span>Longitude</span><b>{sharedLocation.longitude}</b></div>
          <div className="ops-status-row"><span>Accuracy</span><b>About {sharedLocation.accuracy} m</b></div>
          <p className="ops-footnote">Captured {new Date(sharedLocation.capturedAt).toLocaleString()}. This location remains in this page's memory only.</p>
          <button className="ops-button ops-button-muted" onClick={clearLocation}><RotateCcw size={13}/> Clear location</button>
        </> : <div className="ops-empty-state"><MapPin size={23}/><strong>Location not shared</strong><span>{locationStatus}</span></div>}
        <button className="ops-button" onClick={requestLocation} disabled={locationBusy}>{locationBusy ? <Clock3 size={14}/> : <MapPin size={14}/>} {locationBusy ? 'Requesting permission…' : 'Share my location'}</button>
        <p className="ops-footnote">Browser geolocation requires HTTPS (or localhost) and your permission. Server-side location records need a separate authenticated endpoint and explicit sharing flow.</p>
      </Panel>
    </div>
  </div>;
}
