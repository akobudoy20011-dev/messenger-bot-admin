import { useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, Clock3, Layers3, Save, ShieldCheck, Square } from 'lucide-react';
import './TrollControlCatalog.css';

type TrollMode = {
  id: string; name: string; category: string; status: 'available' | 'planned';
  surface: string | null; description: string; controls: string[];
};
type CatalogResponse = {
  ok: boolean;
  catalog?: { version: number; generated_at: string; selection_changes_runtime: boolean; modes: TrollMode[]; group_presets: { id: string; name: string; description: string; settings: Record<string, boolean> }[] };
  error?: string;
};
type Group = { thread_id: string; name: string; archived?: boolean; left?: boolean };
type DashboardEvent = { id: string; type: string; message: string; created_at: string };
type Profile = { thread_id: string; mode_id: string; applied_mode_id?: string | null; rollback_available?: boolean; updated_at: string };
type ActiveRun = { thread_id: string; mode: string; content_mode: string; started_at: string; requested_messages: number };
type StatusResponse = { ok: boolean; status?: { active_count: number; active_runs: ActiveRun[]; updated_at: string } };

export default function TrollControlCatalog({ request, groups, recordAudit }: {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  groups: Group[];
  recordAudit: (message: string) => void;
}) {
  const [catalog, setCatalog] = useState<CatalogResponse['catalog'] | null>(null);
  const [status, setStatus] = useState('Loading verified mode catalogue…');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [selectedMode, setSelectedMode] = useState('');
  const [profileStatus, setProfileStatus] = useState('Group profiles are owner-managed.');
  const [activeRuns, setActiveRuns] = useState<ActiveRun[]>([]);
  const [activityStatus, setActivityStatus] = useState('Loading live activity…');
  const [recentEvents, setRecentEvents] = useState<DashboardEvent[]>([]);
  const [stoppingRuns, setStoppingRuns] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [applyingProfile, setApplyingProfile] = useState(false);
  const availableGroups = useMemo(() => groups.filter(group => group.thread_id && !group.archived && !group.left), [groups]);
  const selectedProfile = profiles.find(profile => profile.thread_id === selectedGroup);
  const selectedGroupName = availableGroups.find(group => group.thread_id === selectedGroup)?.name || selectedGroup;

  useEffect(() => {
    let cancelled = false;
    const loadActivity = () => {
      void request('/api/dashboard/troll-control/status')
        .then((payload: StatusResponse) => {
          if (cancelled) return;
          if (!payload?.ok || !Array.isArray(payload.status?.active_runs)) throw new Error('Live activity response is invalid.');
          setActiveRuns(payload.status.active_runs);
          setActivityStatus('Live status refreshed.');
        })
        .catch((error: unknown) => {
          if (!cancelled) setActivityStatus(error instanceof Error ? error.message : 'Live activity is unavailable.');
        });
      void request('/api/dashboard/events?limit=8')
        .then((payload: { ok: boolean; events?: DashboardEvent[] }) => {
          if (!cancelled && payload?.ok && Array.isArray(payload.events)) setRecentEvents(payload.events);
        })
        .catch(() => { if (!cancelled) setActivityStatus('Activity feed is temporarily unavailable.'); });
    };
    request('/api/dashboard/troll-control/catalog')
      .then((payload: CatalogResponse) => {
        if (cancelled) return;
        if (!payload?.ok || !Array.isArray(payload.catalog?.modes)) throw new Error(payload?.error || 'The mode catalogue is unavailable.');
        setCatalog(payload.catalog);
        setStatus('Verified against the current bot feature registry.');
      })
      .catch((error: unknown) => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load mode catalogue.');
      });
    request('/api/dashboard/troll-control/profiles')
      .then((payload: { ok: boolean; profiles?: Profile[]; error?: string }) => {
        if (cancelled) return;
        if (!payload?.ok || !Array.isArray(payload.profiles)) throw new Error(payload?.error || 'Owner access is required to manage group profiles.');
        setProfiles(payload.profiles);
        setProfileStatus('Saved group presets loaded. Apply is a separate, confirmed action.');
      })
      .catch((error: unknown) => {
        if (!cancelled) setProfileStatus(error instanceof Error ? error.message : 'Group profiles are unavailable.');
      });
    void loadActivity();
    const timer = window.setInterval(() => { void loadActivity(); }, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [request]);

  const available = catalog?.modes.filter(mode => mode.status === 'available') || [];
  const planned = catalog?.modes.filter(mode => mode.status === 'planned') || [];
  const groupPresets = catalog?.group_presets || [];
  const saveProfile = async () => {
    if (!selectedGroup || !selectedMode || savingProfile) return;
    setSavingProfile(true);
    setProfileStatus('Saving group preference…');
    try {
      const payload = await request('/api/dashboard/troll-control/profiles/' + encodeURIComponent(selectedGroup), 'PUT', { mode_id: selectedMode });
      if (!payload?.ok || !payload.profile) throw new Error(payload?.error || 'Could not save group profile.');
      setProfiles(current => [payload.profile, ...current.filter(profile => profile.thread_id !== selectedGroup)]);
      setProfileStatus('Saved preference for ' + selectedGroupName + '. Runtime behavior was not changed.');
      recordAudit('Saved Troll Control profile for ' + selectedGroupName);
    } catch (error) {
      setProfileStatus(error instanceof Error ? error.message : 'Could not save group profile.');
    } finally {
      setSavingProfile(false);
    }
  };
  const applyProfile = async () => {
    if (!selectedGroup || !selectedProfile || selectedProfile.mode_id !== selectedMode || applyingProfile) return;
    const preset = groupPresets.find(item => item.id === selectedMode);
    if (!preset || !window.confirm('Apply ' + preset.name + ' to ' + selectedGroupName + '? This changes this group’s bot, Banat, and games settings.')) return;
    setApplyingProfile(true);
    setProfileStatus('Applying ' + preset.name + '…');
    try {
      const payload = await request('/api/dashboard/troll-control/profiles/' + encodeURIComponent(selectedGroup) + '/apply', 'POST', {});
      if (!payload?.ok) throw new Error(payload?.error || 'Could not apply group preset.');
      setProfiles(current => current.map(profile => profile.thread_id === selectedGroup ? { ...profile, applied_mode_id: selectedMode, rollback_available: true } : profile));
      setProfileStatus(preset.name + ' is now active for ' + selectedGroupName + '.');
      recordAudit('Applied ' + preset.name + ' Troll Control preset to ' + selectedGroupName);
    } catch (error) {
      setProfileStatus(error instanceof Error ? error.message : 'Could not apply group preset.');
    } finally {
      setApplyingProfile(false);
    }
  };
  const stopAllRuns = async () => {
    const threadIds = activeRuns.map(run => run.thread_id).filter(Boolean);
    if (!threadIds.length || stoppingRuns) return;
    if (!window.confirm('Stop all currently active Burst & Roast runs?')) return;
    setStoppingRuns(true);
    setActivityStatus('Stopping active runs…');
    try {
      for (let offset = 0; offset < threadIds.length; offset += 20) {
        const batch = threadIds.slice(offset, offset + 20);
        const payload = await request('/api/dashboard/burst-roast/stop', 'POST', { thread_ids: batch });
        if (!payload?.ok) throw new Error(payload?.error || 'Could not stop all active runs.');
      }
      setActiveRuns([]);
      setActivityStatus('Stop request completed for all active runs.');
      recordAudit('Emergency-stopped all active Burst & Roast runs');
    } catch (error) {
      setActivityStatus(error instanceof Error ? error.message : 'Could not stop active runs.');
    } finally {
      setStoppingRuns(false);
    }
  };
  const rollbackProfile = async () => {
    if (!selectedGroup || !selectedProfile?.rollback_available || applyingProfile) return;
    if (!window.confirm('Restore the group settings that were in place before the last Troll Control preset?')) return;
    setApplyingProfile(true);
    setProfileStatus('Restoring previous group settings…');
    try {
      const payload = await request('/api/dashboard/troll-control/profiles/' + encodeURIComponent(selectedGroup) + '/rollback', 'POST', {});
      if (!payload?.ok) throw new Error(payload?.error || 'Could not restore previous group settings.');
      setProfiles(current => current.map(profile => profile.thread_id === selectedGroup ? { ...profile, applied_mode_id: null, rollback_available: false } : profile));
      setProfileStatus('Previous settings restored for ' + selectedGroupName + '.');
      recordAudit('Restored previous Troll Control settings for ' + selectedGroupName);
    } catch (error) {
      setProfileStatus(error instanceof Error ? error.message : 'Could not restore previous settings.');
    } finally {
      setApplyingProfile(false);
    }
  };

  return <>
  <section className="ops-panel troll-control-panel troll-control-activity" aria-labelledby="troll-control-activity-title">
    <header className="ops-panel-head">
      <div><p>LIVE OPERATIONS</p><h3 id="troll-control-activity-title">Activity center</h3></div>
      <Activity size={18} />
    </header>
    <div className="ops-status-row"><span><Activity size={14} /> Active Burst & Roast runs</span><b>{activeRuns.length}</b></div>
    {activeRuns.length > 0 && <button type="button" className="troll-control-stop" onClick={() => void stopAllRuns()} disabled={stoppingRuns}>
      <Square size={13} /> {stoppingRuns ? 'Stopping…' : 'Emergency stop all runs'}
    </button>}
    {activeRuns.length ? <div className="ops-mode-catalog">
      {activeRuns.map(run => <article className="ops-mode-catalog-item" key={run.thread_id}>
        <div className="ops-mode-catalog-title"><strong>{availableGroups.find(group => group.thread_id === run.thread_id)?.name || 'Group ' + run.thread_id}</strong><span>Running</span></div>
        <p>{run.mode === 'burst' ? 'Burst' : 'Roast'} · {run.content_mode} content · {run.requested_messages} requested messages</p>
        <small>Started {new Date(run.started_at).toLocaleString()}</small>
      </article>)}
    </div> : <p className="ops-copy">No active Burst & Roast runs are currently reported.</p>}
    {recentEvents.length > 0 && <div className="troll-control-events">
      <div className="ops-status-row"><span>Recent dashboard activity</span><b>{recentEvents.length}</b></div>
      {recentEvents.slice(0, 6).map(event => <div className="troll-control-event" key={event.id}>
        <span>{event.message}</span><small>{new Date(event.created_at).toLocaleTimeString()}</small>
      </div>)}
    </div>}
    <p className="ops-footnote" role="status">{activityStatus} · Refreshes every 15 seconds.</p>
  </section>
  <section className="ops-panel troll-control-panel troll-control-profiles" aria-labelledby="troll-control-profiles-title">
    <header className="ops-panel-head">
      <div><p>GROUP CONFIGURATION</p><h3 id="troll-control-profiles-title">Saved group profiles</h3></div>
      <Save size={18} />
    </header>
    <p className="ops-copy">Save a per-group preset, then apply it with a separate confirmation. Applying changes only the existing bot, Banat, and games switches; it never sends messages. Owner access is required.</p>
    <label className="ops-copy" htmlFor="troll-profile-group">Group</label>
    <select id="troll-profile-group" value={selectedGroup} onChange={event => {
      const nextGroup = event.target.value;
      setSelectedGroup(nextGroup);
      setSelectedMode(profiles.find(profile => profile.thread_id === nextGroup)?.mode_id || '');
    }}>
      <option value="">Select a known group</option>
      {availableGroups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name}</option>)}
    </select>
    <label className="ops-copy" htmlFor="troll-profile-mode">Group preset</label>
    <select id="troll-profile-mode" value={selectedMode} onChange={event => setSelectedMode(event.target.value)} disabled={!selectedGroup}>
      <option value="">Select an implemented feature</option>
      {available.map(mode => <option key={mode.id} value={mode.id}>{mode.name}</option>)}
    </select>
    <div className="troll-control-actions">
      <button type="button" onClick={() => void saveProfile()} disabled={!selectedGroup || !selectedMode || savingProfile || applyingProfile}>
        <Save size={14} /> {savingProfile ? 'Saving…' : 'Save preset'}
      </button>
      <button type="button" onClick={() => void applyProfile()} disabled={!selectedGroup || !selectedProfile || selectedProfile.mode_id !== selectedMode || applyingProfile || savingProfile}>
        <ShieldCheck size={14} /> {applyingProfile ? 'Applying…' : 'Apply saved preset'}
      </button>
      <button type="button" className="troll-control-secondary" onClick={() => void rollbackProfile()} disabled={!selectedGroup || !selectedProfile?.rollback_available || applyingProfile || savingProfile}>
        Restore previous settings
      </button>
    </div>
    <p className="ops-footnote" role="status">{profileStatus}{selectedProfile ? ' · Saved: ' + (groupPresets.find(preset => preset.id === selectedProfile.mode_id)?.name || selectedProfile.mode_id) + (selectedProfile.applied_mode_id ? ' · Applied: ' + selectedProfile.applied_mode_id : '') : ''}</p>
  </section>
  <section className="ops-panel troll-control-panel troll-control-catalog" aria-labelledby="troll-control-catalog-title">
    <details className="troll-control-catalog-disclosure">
      <summary className="ops-panel-head">
        <div><p>TROLL CONTROL</p><h3 id="troll-control-catalog-title">Mode catalogue</h3></div>
        <Layers3 size={18} aria-hidden="true" />
      </summary>
      <div className="troll-control-catalog-content">
    <p className="ops-copy">A verified inventory of existing ECLIPSE features. This catalogue does not start messaging or change a group’s runtime settings.</p>
    <div className="ops-status-row"><span><CheckCircle2 size={14} /> Available modes</span><b>{catalog ? available.length : '—'}</b></div>
    <div className="ops-mode-catalog">
      {available.map(mode => <article className="ops-mode-catalog-item" key={mode.id}>
        <div className="ops-mode-catalog-title"><strong>{mode.name}</strong><span>{mode.category}</span></div>
        <p>{mode.description}</p>
        <small>{mode.surface || 'Existing bot handler'}{mode.controls.length ? ' · ' + mode.controls.join(' · ') : ''}</small>
      </article>)}
    </div>
    <div className="ops-status-row"><span><Clock3 size={14} /> Proposed global presets</span><b>{catalog ? planned.length : '—'}</b></div>
    {planned.length > 0 && <div className="ops-mode-catalog ops-mode-catalog-planned">
      {planned.map(mode => <article className="ops-mode-catalog-item" key={mode.id}>
        <div className="ops-mode-catalog-title"><strong>{mode.name}</strong><span>Planned</span></div>
        <p>{mode.description}</p>
      </article>)}
    </div>}
    <p className="ops-footnote" role="status"><ShieldCheck size={13} /> {status}</p>
      </div>
    </details>
  </section>
  </>;
}
