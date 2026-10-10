import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, Archive, Check, Clock3, Command,
  Database, GitBranch, MapPin, Palette, Play, RotateCcw, Save, ShieldCheck, Square, Users
} from 'lucide-react';

type Appearance = { overlay: number; accent: string; glass: number; compact: boolean };
type Group = { thread_id: string; name: string; participant_count: number; last_seen_at: string | null; bot_enabled?: boolean; roast_enabled?: boolean; slash_pool_enabled?: boolean; fun_enabled?: boolean; target_user_id?: string | null; bang_enabled?: boolean; target_set_at?: string | null };
type GroupMember = { user_id: string; name: string };
type Job = { status: string; nickname?: string; interval_seconds?: number; started_at?: string; finished_at?: string; error?: string | null };
type AuditRow = { message: string; at: string };
type LiveEvent = { id: string; type: string; message: string; created_at: string };

const API_URL = String(import.meta.env.VITE_ECLIPSE_API_URL || '').replace(/\/$/, '');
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

export default function OperationsHub({ dashboardKey, events = [] }: { dashboardKey: string; events?: LiveEvent[] }) {
  const [activeTab, setActiveTab] = useState<'overview' | 'bot' | 'system' | 'preferences'>('overview');
  const [nickname, setNickname] = useState('akobudoy');
  const [interval, setInterval] = useState(10);
  const [command, setCommand] = useState('!help');
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  const [saved, setSaved] = useState(false);
  const [appearanceSyncStatus, setAppearanceSyncStatus] = useState('Appearance is saved in this browser.');
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [selectedBangEnabled, setSelectedBangEnabled] = useState(false);
  const [targetStatus, setTargetStatus] = useState('Choose a group to manage its Banat target.');
  const [job, setJob] = useState<Job | null>(null);
  const [jobProgress, setJobProgress] = useState<{ total: number; next_index: number; blocked_until: number | null } | null>(null);
  const [groupStatus, setGroupStatus] = useState('Connecting to the bot…');
  const [busy, setBusy] = useState(false);
  const [deployment, setDeployment] = useState<{ configured: boolean; restart_enabled: boolean; message: string; version?: string | null; uptime_seconds?: number } | null>(null);
  const [deploymentStatus, setDeploymentStatus] = useState('Checking bot status…');
  const [locationStatus, setLocationStatus] = useState('Location has not been shared.');
  const [locationBusy, setLocationBusy] = useState(false);
  const [sharedLocation, setSharedLocation] = useState<{latitude:number;longitude:number;accuracy:number;captured_at?:string;expires_at?:string}|null>(null);
  const [commandStatus, setCommandStatus] = useState('Choose a group and a supported command.');
  const [apiError, setApiError] = useState('');

  const request = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    if (!API_URL) throw new Error('Set VITE_ECLIPSE_API_URL to the deployed bot API URL.');
    if (!dashboardKey) throw new Error('Unlock the dashboard with its API key before using live controls.');
    const response = await fetch(API_URL + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-ECLIPSE-DASHBOARD-KEY': dashboardKey },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 404) throw new Error('This route is missing on the deployed bot. Redeploy mess-bot main and check the dashboard API URL.');
      throw new Error(String(payload.error || 'Bot API returned ' + response.status));
    }
    return payload;
  }, [dashboardKey]);

  const refreshGroups = useCallback(async () => {
    if (!dashboardKey || !API_URL) {
      setGroupStatus(API_URL ? 'Unlock the dashboard to load groups.' : 'Set the bot API URL in the dashboard deployment settings.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/groups');
      const next = Array.isArray(payload.groups) ? payload.groups as Group[] : [];
      setGroups(next);
      setSelectedGroup(current => current && next.some(group => group.thread_id === current) ? current : (next[0]?.thread_id || ''));
      setGroupStatus(next.length ? 'Group list updated.' : 'No group conversations have been seen by the live listener yet.');
      setApiError('');
    } catch (error) {
      setGroupStatus(error instanceof Error ? error.message : 'Could not load groups.');
    }
  }, [dashboardKey, request]);

  const toggleGroupSetting = async (
    group: Group,
    key: 'bot_enabled' | 'roast_enabled' | 'slash_pool_enabled' | 'fun_enabled',
    label: string,
  ) => {
    const enabled = group[key] !== true;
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
      setApiError(error instanceof Error ? error.message : 'Could not update this group.');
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
      const payload = await request('/api/dashboard/groups/' + encodeURIComponent(selectedGroup) + '/target', 'PUT', { target_user_id: selectedTargetId, bang_enabled: bangEnabled });
      setGroups(current => current.map(item => item.thread_id === selectedGroup
        ? { ...item, target_user_id: payload.target_user_id, bang_enabled: payload.bang_enabled === true, target_set_at: payload.target_set_at || null }
        : item));
      setSelectedBangEnabled(payload.bang_enabled === true);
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
        ? { ...item, target_user_id: null, bang_enabled: false, target_set_at: null }
        : item));
      setSelectedBangEnabled(false);
      setTargetStatus('Banat target and ! Jaiden mode cleared for ' + (group?.name || 'this group') + '.');
      recordAudit('Cleared Banat target in ' + (group?.name || selectedGroup));
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not clear Banat target.');
    } finally { setBusy(false); }
  };

  const refreshJob = useCallback(async () => {
    if (!selectedGroup || !dashboardKey || !API_URL) return;
    try {
      const payload = await request('/api/dashboard/setnn/status?thread_id=' + encodeURIComponent(selectedGroup));
      setJob(payload.job || null);
      setJobProgress(payload.checkpoint || null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Could not read SetNN status.');
    }
  }, [dashboardKey, request, selectedGroup]);

  const refreshDeployment = useCallback(async () => {
    if (!dashboardKey || !API_URL) {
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
  }, [dashboardKey, request]);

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

  useEffect(() => {
    void refreshGroups();
    void refreshDeployment();
    const timer = window.setInterval(() => {
      void refreshGroups();
      void refreshDeployment();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [refreshGroups, refreshDeployment]);

  const selectedGroupRecord = groups.find(group => group.thread_id === selectedGroup);
  const selectedTargetFromGroup = selectedGroupRecord?.target_user_id || '';
  const selectedBangFromGroup = selectedGroupRecord?.bang_enabled === true;

  useEffect(() => {
    if (!selectedGroup || !dashboardKey || !API_URL) {
      setGroupMembers([]);
      setSelectedTargetId('');
      return;
    }
    let cancelled = false;
    setSelectedTargetId(selectedTargetFromGroup);
    setSelectedBangEnabled(selectedBangFromGroup);
    setGroupMembers([]);
    void request('/api/dashboard/groups/' + encodeURIComponent(selectedGroup) + '/members')
      .then(payload => {
        if (cancelled) return;
        setGroupMembers(Array.isArray(payload.members) ? payload.members as GroupMember[] : []);
        setTargetStatus(selectedTargetFromGroup
          ? 'A target is active until you clear it.'
          : 'No permanent target is set for this group.');
      })
      .catch(error => {
        if (!cancelled) setTargetStatus(error instanceof Error ? error.message : 'Could not load group members.');
      });
    return () => { cancelled = true; };
  }, [selectedGroup, dashboardKey, request, selectedTargetFromGroup, selectedBangFromGroup]);

  useEffect(() => {
    void refreshJob();
    const timer = window.setInterval(() => void refreshJob(), 3000);
    return () => window.clearInterval(timer);
  }, [refreshJob]);

  useEffect(() => {
    if (!dashboardKey || !API_URL) return;
    let cancelled = false;
    void request('/api/dashboard/location').then(payload => {
      if (cancelled || !payload.location) return;
      setSharedLocation(payload.location);
      setLocationStatus('Previously shared location is still in server memory.');
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [dashboardKey, request]);

  useEffect(() => {
    if (!dashboardKey || !API_URL) {
      setAppearanceSyncStatus('Saved in this browser. Connect the bot API to sync across devices.');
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
    }).catch(error => {
      if (!cancelled) setAppearanceSyncStatus(error instanceof Error ? 'Saved in this browser; sync failed: ' + error.message : 'Saved in this browser; sync failed.');
    });
    return () => { cancelled = true; };
  }, [dashboardKey, request]);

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

  const saveAppearance = async () => {
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
      recordAudit('Dashboard appearance preferences saved');
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
      if (!dashboardKey || !API_URL) {
        setAppearanceSyncStatus('Saved in this browser only; connect the bot API for cross-device sync.');
        return;
      }
      try {
        await request('/api/dashboard/preferences/appearance', 'PUT', { appearance });
        setAppearanceSyncStatus('Saved to this browser and the bot database.');
      } catch (error) {
        setAppearanceSyncStatus(error instanceof Error ? 'Saved here, but sync failed: ' + error.message : 'Saved here, but sync failed.');
      }
    } catch {
      setApiError('Browser storage is unavailable; appearance preferences could not be saved.');
    }
  };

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

  return <div className="ops-hub">
    <div className="ops-section-intro">
      <div><p className="ops-eyebrow">OPERATIONS / CONTROL</p><h2>Control center</h2><p>Bot controls, system status, and preferences in one place.</p></div>
      <span className="ops-local-badge"><Activity size={12}/> {dashboardKey && API_URL ? 'API controls enabled' : 'API connection required'}</span>
    </div>

    {apiError && <div className="ops-status-row" role="alert"><span>Action error</span><b>{apiError}</b><button className="ops-button ops-button-muted" onClick={() => setApiError('')}>Dismiss</button></div>}

    <nav className="ops-tabs" aria-label="Control center sections">
      {([
        ['overview', 'Overview'], ['bot', 'Bot controls'], ['system', 'System'], ['preferences', 'Preferences'],
      ] as const).map(([id, label]) => (
        <button key={id} type="button" className={activeTab === id ? 'ops-tab is-active' : 'ops-tab'} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}>{label}</button>
      ))}
    </nav>

    <div className="ops-feature-grid">
      <div style={{ display: activeTab === 'overview' || activeTab === 'bot' ? 'contents' : 'none' }}>
      <Panel title="Set nickname" eyebrow="BOT CONTROL" icon={Clock3}>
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
        <div className="ops-code-preview"><span>PREVIEW</span><code>{preview}</code></div>
        <div className="ops-button-row">
          <button className="ops-button" onClick={runSetNN} disabled={busy || !dashboardKey || !selectedGroup || !nickname.trim() || job?.status === 'running'}><Play size={14}/> Start job</button>
          <button className="ops-button ops-button-muted" onClick={stopSetNN} disabled={busy || job?.status !== 'running'}><Square size={13}/> Stop</button>
        </div>
        <div className="ops-status-row"><span>Job state</span><b>{job?.status || 'idle'}</b></div>
        {jobProgress && <div className="ops-status-row"><span>Checkpoint progress</span><b>{Math.min(jobProgress.next_index, jobProgress.total)} / {jobProgress.total}</b></div>}
        {jobProgress?.blocked_until && jobProgress.blocked_until > Date.now() && <p className="ops-footnote">Facebook cooldown until {new Date(jobProgress.blocked_until).toLocaleString()}.</p>}
        {job?.error && <p className="ops-footnote">{job.error}</p>}
      </Panel>

      </div>
      <div style={{ display: activeTab === 'bot' ? 'contents' : 'none' }}>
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
        <button className="ops-button" onClick={executeCommand} disabled={busy || !dashboardKey || !selectedGroup}><Play size={14}/> Execute command</button>
        <p className="ops-footnote">{commandStatus}</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'overview' || activeTab === 'bot' ? 'contents' : 'none' }}>
      <Panel title="Group manager" eyebrow="MESSENGER" icon={Users}>
        <p className="ops-copy">Each group has independent controls. <code>/</code> Banat, <code>\\</code> Banat, and games can be switched separately; the main bot switch is separate too.</p>
        {groups.length ? <div style={{display:'grid',gap:10}}>
          {groups.map(group => <div key={group.thread_id} className="ops-status-row" style={{display:'block',padding:12}}>
            <div style={{display:'flex',alignItems:'center',gap:8,justifyContent:'space-between'}}>
              <button type="button" onClick={() => setSelectedGroup(group.thread_id)} style={{flex:1,minWidth:0,textAlign:'left',background:'transparent',border:0,color:'inherit',padding:'4px 0',cursor:'pointer'}}>
                <span style={{display:'block',overflowWrap:'anywhere',fontWeight:600}}>{group.name}</span>
                <small style={{display:'block',opacity:.65,marginTop:4}}>{group.participant_count} members · {group.last_seen_at ? 'seen ' + new Date(group.last_seen_at).toLocaleString() : 'in inbox'}</small>
                <small style={{display:'block',marginTop:3}}>{selectedGroup === group.thread_id ? 'Selected for SetNN and commands' : 'Tap name to select'}</small>
              </button>
              <button type="button" className={'ops-button ' + (group.bot_enabled === false ? 'ops-button-muted' : '')} onClick={() => void toggleGroupSetting(group, 'bot_enabled', 'main bot')} disabled={busy || !dashboardKey} aria-label={(group.bot_enabled === false ? 'Turn main bot on in ' : 'Turn main bot off in ') + group.name} style={{flexShrink:0}}>
                Bot {group.bot_enabled === false ? 'OFF' : 'ON'}
              </button>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:6,marginTop:10}}>
              <button type="button" className={'ops-button ' + (group.roast_enabled === false ? 'ops-button-muted' : '')} onClick={() => void toggleGroupSetting(group, 'roast_enabled', '/ Banat')} disabled={busy || !dashboardKey} aria-pressed={group.roast_enabled !== false} title={'Toggle / Banat in ' + group.name} style={{minWidth:0,padding:'8px 5px',fontSize:12}}>/ Banat {group.roast_enabled === false ? 'OFF' : 'ON'}</button>
              <button type="button" className={'ops-button ' + (group.slash_pool_enabled === true ? '' : 'ops-button-muted')} onClick={() => void toggleGroupSetting(group, 'slash_pool_enabled', '\\ Banat')} disabled={busy || !dashboardKey} aria-pressed={group.slash_pool_enabled === true} title={'Toggle backslash Banat in ' + group.name} style={{minWidth:0,padding:'8px 5px',fontSize:12}}>{'\\'} Banat {group.slash_pool_enabled === true ? 'ON' : 'OFF'}</button>
              <button type="button" className={'ops-button ' + (group.fun_enabled === false ? 'ops-button-muted' : '')} onClick={() => void toggleGroupSetting(group, 'fun_enabled', 'games')} disabled={busy || !dashboardKey} aria-pressed={group.fun_enabled !== false} title={'Toggle games in ' + group.name} style={{minWidth:0,padding:'8px 5px',fontSize:12}}>Games {group.fun_enabled === false ? 'OFF' : 'ON'}</button>
            </div>
            {selectedGroup === group.thread_id && <div style={{marginTop:12,paddingTop:12,borderTop:'1px solid var(--ops-border, rgba(255,255,255,.12))'}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:8}}>
                <strong style={{fontSize:13}}>Banat target</strong>
                <small style={{opacity:.7}}>{group.target_user_id ? 'ACTIVE · until cleared' : 'No target'}</small>
              </div>
              <p className="ops-copy">Choose a member for Banat to focus on in this GC. This is saved across restarts and only dashboard admins can change it.</p>
              <select value={selectedTargetId} onChange={event => setSelectedTargetId(event.target.value)} disabled={busy || !dashboardKey || !groupMembers.length} style={{width:'100%',marginBottom:8}}>
                <option value="">Select a GC member…</option>
                {groupMembers.map(member => <option key={member.user_id} value={member.user_id}>{member.name}</option>)}
              </select>
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                <button type="button" className="ops-button" onClick={() => void saveBanatTarget()} disabled={busy || !dashboardKey || !selectedTargetId}>Set target</button>
                <button type="button" className={'ops-button ' + (selectedBangEnabled ? '' : 'ops-button-muted')} onClick={() => void saveBanatTarget(!selectedBangEnabled)} disabled={busy || !dashboardKey || !selectedTargetId} aria-pressed={selectedBangEnabled} title="When enabled, messages starting with ! trigger the Jaiden pool for this target">{selectedBangEnabled ? '! Jaiden ON' : '! Jaiden OFF'}</button>
                <button type="button" className="ops-button ops-button-muted" onClick={() => void clearBanatTarget()} disabled={busy || !dashboardKey || !group.target_user_id}>Clear target</button>
              </div>
              <p className="ops-footnote">When ! Jaiden is ON, any message beginning with ! triggers the Jaiden reply pool for the selected member. The trigger setting is saved with the target.</p>
              <p className="ops-footnote">{targetStatus}</p>
            </div>}
          </div>)}
        </div> : <div className="ops-empty-state"><Users size={23}/><strong>No groups yet</strong><span>{groupStatus}</span></div>}
        <button className="ops-button ops-button-muted" onClick={() => void refreshGroups()} disabled={busy}><RotateCcw size={13}/> Refresh groups</button>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'overview' || activeTab === 'system' ? 'contents' : 'none' }}>
      <Panel title="Deployment health" eyebrow="HOSTING" icon={GitBranch}>
        <div className="ops-status-row"><span>Bot uptime</span><b>{deployment?.uptime_seconds == null ? '—' : Math.floor(deployment.uptime_seconds / 3600) + 'h ' + Math.floor((deployment.uptime_seconds % 3600) / 60) + 'm'}</b></div>
        <div className="ops-status-row"><span>Commit</span><b>{deployment?.version ? deployment.version.slice(0, 10) : 'Not exposed'}</b></div>
        <p className="ops-footnote">{deploymentStatus}</p>
        <button className="ops-button" onClick={restartDeployment} disabled={busy || !deployment?.restart_enabled}><RotateCcw size={14}/> Restart Render service</button>
        <p className="ops-footnote">To enable restarts, add the Render API key and service ID to the bot's environment.</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'preferences' ? 'contents' : 'none' }}>
      <Panel title="Appearance" eyebrow="PERSONALIZATION" icon={Palette}>
        <p className="ops-copy">Adjust background shading, panel transparency, and accent color for this browser.</p>
        <label className="ops-label">Background darkness <strong>{appearance.overlay}%</strong><input type="range" min={35} max={95} value={appearance.overlay} onChange={e => setAppearance(p => ({...p, overlay:Number(e.target.value)}))}/></label>
        <label className="ops-label">Panel transparency <strong>{100 - appearance.glass}%</strong><input type="range" min={45} max={95} value={appearance.glass} onChange={e => setAppearance(p => ({...p, glass:Number(e.target.value)}))}/></label>
        <label className="ops-label">Accent color<div className="ops-color-row"><input type="color" value={appearance.accent} onChange={e => setAppearance(p => ({...p, accent:e.target.value}))}/><code>{appearance.accent}</code></div></label>
        <label className="ops-check"><input type="checkbox" checked={appearance.compact} onChange={e => setAppearance(p => ({...p, compact:e.target.checked}))}/> Compact panel spacing</label>
        <div className="ops-button-row"><button className="ops-button" onClick={saveAppearance}><Save size={14}/>{saved ? 'Saved' : 'Save appearance'}</button><button className="ops-button ops-button-muted" onClick={() => setAppearance(defaults)}><RotateCcw size={13}/> Reset</button></div>
        <p className="ops-footnote">{appearanceSyncStatus}</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'overview' || activeTab === 'system' ? 'contents' : 'none' }}>
      <Panel title="Admin action history" eyebrow="AUDIT" icon={ShieldCheck}>
        <p className="ops-copy">Recent bot events and dashboard actions.</p>
        {events.length ? <div className="ops-audit-list">{events.slice(0, 6).map(event => <div key={event.id}><span>{event.message}</span><time>{new Date(event.created_at).toLocaleString()}</time></div>)}</div> : null}
        {auditRows.slice(0, 4).map((row, i) => <div key={row.at + i} className="ops-audit-list"><div><span>{row.message}</span><time>{new Date(row.at).toLocaleString()}</time></div></div>)}
        {!events.length && !auditRows.length && <div className="ops-empty-state"><ShieldCheck size={23}/><strong>No actions recorded</strong><span>Live server events and local preference changes appear here.</span></div>}
        <p className="ops-footnote">Bot events come from the server. Dashboard-only changes are saved in this browser.</p>
      </Panel>

      </div>
      <div style={{ display: activeTab === 'system' ? 'contents' : 'none' }}>
      <Panel title="Alerts & errors" eyebrow="DIAGNOSTICS" icon={AlertTriangle}>
        {apiError ? <div className="ops-empty-state"><AlertTriangle size={23}/><strong>Latest dashboard error</strong><span>{apiError}</span></div> : null}
        {events.filter(event => /error|failed|blocked|warning|degraded/i.test(event.type + ' ' + event.message)).slice(0, 6).map(event => <div className="ops-status-row" key={event.id}><span>{event.message}</span><b>{new Date(event.created_at).toLocaleTimeString()}</b></div>)}
        {!apiError && !events.some(event => /error|failed|blocked|warning|degraded/i.test(event.type + ' ' + event.message)) && <div className="ops-empty-state"><Check size={23}/><strong>No current alert events</strong><span>Alerts update from the authenticated bot event stream.</span></div>}
      </Panel>

      </div>
      <div style={{ display: activeTab === 'preferences' ? 'contents' : 'none' }}>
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
      <div style={{ display: activeTab === 'preferences' ? 'contents' : 'none' }}>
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
  </div>;
}
