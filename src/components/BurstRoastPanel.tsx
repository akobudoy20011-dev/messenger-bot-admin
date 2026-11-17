import { useEffect, useState } from 'react';
import { Clock3, Save, Zap, Laugh, RefreshCw, Trash2 } from 'lucide-react';
import './BurstRoastPanel.css';

type Settings = { messages_per_burst: number; delay_seconds: number; cooldown_seconds: number; time_check_enabled: boolean; content_mode: 'normal' | 'dogmode' | 'custom'; custom_message: string; emoji: string; suffix_names: string[] };
type Group = { thread_id: string; name: string; archived?: boolean; left?: boolean };
type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  recordAudit: (message: string) => void;
};
const defaults: Settings = { messages_per_burst: 700, delay_seconds: 30, cooldown_seconds: 120, time_check_enabled: false, content_mode: 'normal', custom_message: 'moka ka aso', emoji: '😂', suffix_names: ['rishan', 'jam', 'aselm'] };

export default function BurstRoastPanel({ request, recordAudit }: Props) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [groups, setGroups] = useState<Group[]>([]);
  const [messengerConnected, setMessengerConnected] = useState(false);
  const [groupCacheBusy, setGroupCacheBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState('Loading saved Burst & Roast settings…');
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);

  const refresh = async () => {
    try {
      const payload = await request('/api/dashboard/groups');
      setMessengerConnected(payload.messenger_connected === true);
      const list = Array.isArray(payload.groups) ? payload.groups : [];
      const available = list.filter((group: Group) => group.thread_id && !group.archived && !group.left);
      setGroups(available);
      setSelected(current => current.filter(id => available.some((group: Group) => group.thread_id === id)));
      setStatus(payload.messenger_connected === true
        ? 'Live Messenger group list refreshed.'
        : available.length
          ? 'Messenger is offline. Showing saved group IDs; connect Messenger to load live groups.'
          : 'Messenger is offline. Saved group placeholders are cleared; reconnect to load live groups.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load groups.');
    }
  };

  const clearGroupCache = async () => {
    if (groupCacheBusy || busy || running) return;
    const confirmed = window.confirm(
      "Clear the temporary group cache and remove offline saved-group placeholders? Saved group settings, targets, and archived-group records will be kept. If Messenger is offline, reconnect it to load current group chats."
    );
    if (!confirmed) return;

    setGroupCacheBusy(true);
    setStatus('Clearing temporary group cache…');
    try {
      const payload = await request('/api/dashboard/groups/cache/clear', 'POST', {});
      if (!payload?.ok || payload.cleared !== true) {
        throw new Error(payload?.error || 'The bot did not confirm the group-cache reset.');
      }
      setGroups([]);
      setSelected([]);
      recordAudit('Cleared temporary Messenger group cache');
      setStatus('Group cache cleared. Loading fresh Messenger groups…');
      await refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not clear the group cache.');
    } finally {
      setGroupCacheBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      request('/api/dashboard/burst-roast/settings'),
      request('/api/dashboard/groups'),
    ]).then(([settingsPayload, groupPayload]) => {
      if (cancelled) return;
      const value = settingsPayload.settings || {};
      setSettings({
        messages_per_burst: Number(value.messages_per_burst) || defaults.messages_per_burst,
        delay_seconds: Number(value.delay_seconds) || defaults.delay_seconds,
        cooldown_seconds: Number(value.cooldown_seconds) || defaults.cooldown_seconds,
        content_mode: ['normal', 'dogmode', 'custom'].includes(value.content_mode) ? value.content_mode : 'normal',
        custom_message: typeof value.custom_message === 'string' && value.custom_message.trim() ? value.custom_message : defaults.custom_message,
        emoji: typeof value.emoji === 'string' && value.emoji ? value.emoji : defaults.emoji,
        suffix_names: Array.isArray(value.suffix_names) && value.suffix_names.length
          ? value.suffix_names.map((name: unknown) => String(name))
          : defaults.suffix_names,
        time_check_enabled: value.time_check_enabled === true,
      });
      setMessengerConnected(groupPayload.messenger_connected === true);
      const list = Array.isArray(groupPayload.groups) ? groupPayload.groups : [];
      const available = list.filter((group: Group) => group.thread_id && !group.archived && !group.left);
      setGroups(available);
      setScheduleGroupId(current => current && available.some((group: Group) => group.thread_id === current) ? current : (available[0]?.thread_id || ''));
      setStatus(groupPayload.messenger_connected === true
        ? 'Settings loaded. Choose a spam mode, then select groups.'
        : available.length
          ? 'Messenger is offline. Saved group IDs are shown; connect Messenger to load live groups.'
          : 'Messenger is offline. Saved group placeholders are cleared; reconnect to load live groups.');
    }).catch(error => {
      if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load Burst & Roast.');
    });
    return () => { cancelled = true; };
  }, [request]);

  const save = async () => {
    setBusy(true);
    setStatus('Saving settings…');
    try {
      const payload = await request('/api/dashboard/burst-roast/settings', 'PUT', settings);
      setSettings(payload.settings || settings);
      setStatus('Saved to the bot database.');
      recordAudit('Burst & Roast settings saved');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save settings.');
    } finally { setBusy(false); }
  };

  const stop = async () => {
    if (!selected.length) { setStatus('Select the groups whose active runs you want to stop.'); return; }
    setBusy(true);
    setStatus('Sending stop request…');
    try {
      const targetGroups = [...selected];
      const payload = await request('/api/dashboard/burst-roast/stop', 'POST', { thread_ids: targetGroups });
      if (!payload?.ok) throw new Error(payload?.error || 'The bot did not confirm the stop request.');
      setStatus('Stop requested for ' + payload.stopped + ' active group run(s).');
      recordAudit('Stopped Burst & Roast in ' + targetGroups.length + ' selected group(s)');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not stop Burst & Roast.');
    } finally { setBusy(false); }
  };

  const run = async (mode: 'burst' | 'roast') => {
    if (!selected.length) { setStatus('Select at least one group first.'); return; }
    setRunning(true);
    setStatus('Starting with the current editor settings…');
    try {
      // Send an execution-only snapshot. The backend validates it and does not save it
      // to the user's persistent preferences; only the explicit Save button persists settings.
      const runSettings: Settings = {
        messages_per_burst: settings.messages_per_burst,
        delay_seconds: settings.delay_seconds,
        cooldown_seconds: settings.cooldown_seconds,
        content_mode: settings.content_mode,
        custom_message: settings.custom_message,
        emoji: settings.emoji,
        suffix_names: [...settings.suffix_names],
        time_check_enabled: settings.time_check_enabled,
      };
      const targetGroups = [...selected];
      const payload = await request('/api/dashboard/burst-roast/run', 'POST', {
        mode,
        thread_ids: targetGroups,
        settings: runSettings,
      });
      if (!payload?.ok || payload.started !== true) {
        throw new Error(payload?.error || 'The bot did not confirm that the run started.');
      }
      const appliedMode = payload.content_mode === 'dogmode' ? 'Dogmode Spam' : payload.content_mode === 'custom' ? 'Custom Text' : 'Normal Spam';
      const appliedCount = mode === 'burst' ? Number(payload.messages_per_burst) : 1;
      setStatus((mode === 'burst' ? 'Burst accepted' : 'Roast accepted') + ' in ' + payload.groups + ' group(s). ' + appliedMode + '; ' + appliedCount + ' message(s) per group' + (mode === 'burst' ? ', ' + payload.delay_seconds + 's delay' : '') + '. Cooldown: ' + payload.cooldown_seconds + 's per group.');
      recordAudit((mode === 'burst' ? 'Started Burst' : 'Started Roast') + ' in ' + targetGroups.length + ' group(s)');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not start Burst & Roast.');
    } finally { setRunning(false); }
  };

  return <section className="ops-panel burst-roast-panel" style={{ gridColumn: '1 / -1' }}>
    <header className="ops-panel-head"><div><p>BURST & ROAST</p><h3>Burst settings</h3></div><Zap size={18}/></header>
    <p className="ops-copy">Choose the message style, then send it as a burst or once. Normal Spam randomly chooses from your 100 banat lines; Dogmode Spam randomly chooses from 200 lines and adds a randomized -name. Custom Text sends your exact text without adding an emoji or suffix. Typing indicator and auto-laugh stay enabled.</p>
    <div className="ops-button-row">
      <button type="button" className="ops-button ops-button-muted br-pill-button" onClick={() => void refresh()} disabled={busy || running || groupCacheBusy}><RefreshCw size={14}/> Refresh groups</button>
      <button type="button" className="ops-button ops-button-muted br-pill-button" onClick={() => void clearGroupCache()} disabled={busy || running || groupCacheBusy}><Trash2 size={14}/>{groupCacheBusy ? 'Clearing…' : 'Clear group cache'}</button>
      <span className="ops-footnote">{selected.length} selected · {groups.length} available</span>
    </div>
    {!messengerConnected && <p className="ops-footnote">Messenger is offline. You can clear stale saved-group placeholders now; reconnect the bot's Messenger account to load its current group chats. Saved group settings and scheduler data are not deleted.</p>}
    <div className="ops-group-select" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px', margin: '12px 0' }}>
      {groups.map(group => <label className="ops-check" key={group.thread_id}>
        <input type="checkbox" checked={selected.includes(group.thread_id)} onChange={e => setSelected(current => e.target.checked ? [...current, group.thread_id] : current.filter(id => id !== group.thread_id))}/>
        {group.name || group.thread_id}
      </label>)}
      {!groups.length && <p className="ops-footnote">No groups loaded. Check the bot connection, then refresh.</p>}
    </div>
    <label className="ops-label">Spam mode
      <select value={settings.content_mode} onChange={e => setSettings(current => ({ ...current, content_mode: e.target.value === 'dogmode' || e.target.value === 'custom' ? e.target.value : 'normal' }))}>
        <option value="normal">Normal Spam — random 100 banat lines</option>
        <option value="dogmode">Dogmode Spam — random 200 banat lines</option>
        <option value="custom">Custom Text — exact message</option>
      </select>
      <span className="ops-footnote">This selects the content used by both Start Burst and Roast once.</span>
    </label>
    {settings.content_mode === 'custom' && <label className="ops-label">Custom message
      <textarea rows={4} maxLength={2000} value={settings.custom_message} onChange={e => setSettings(current => ({ ...current, custom_message: e.target.value }))} placeholder="Enter the exact message to send" />
      <span className="ops-footnote">Sent exactly as entered (up to 2,000 characters). No automatic emoji or suffix is added.</span>
    </label>}
    <label className="ops-label">Message emoji
      <input type="text" maxLength={16} value={settings.emoji} onChange={e => setSettings(current => ({ ...current, emoji: e.target.value }))} placeholder="😂" />
      <span className="ops-footnote">Used by both Normal Spam and Dogmode Spam.</span>
    </label>
    <label className="ops-label">Dogmode suffix names
      <input type="text" value={settings.suffix_names.join(', ')} onChange={e => setSettings(current => ({ ...current, suffix_names: e.target.value.split(',').map(name => name.trim()).filter(Boolean) }))} placeholder="rishan, jam, aselm" />
      <span className="ops-footnote">Comma-separated. Each Dogmode message randomly appends a blank line and then -name. Example: rishan, jam, aselm.</span>
    </label>
    <div className="ops-button-row">
      <button type="button" className="ops-button br-pill-button" onClick={() => void run('burst')} disabled={busy || running || !selected.length}><Zap size={14}/>{running ? 'Starting…' : 'Start Burst'}</button>
      <button type="button" className="ops-button br-pill-button" onClick={() => void run('roast')} disabled={busy || running || !selected.length}><Laugh size={14}/>{running ? 'Starting…' : 'Roast once'}</button>
      <button type="button" className="ops-button ops-button-muted br-pill-button" onClick={() => void stop()} disabled={busy || !selected.length}>Stop selected runs</button>
    </div>
    <label className="ops-label">Messages per burst <strong>{settings.messages_per_burst}</strong>
      <input className="br-range" type="range" min={1} max={700} step={1} value={settings.messages_per_burst} onChange={e => setSettings(s => ({...s, messages_per_burst: Number(e.target.value)}))}/>
      <span className="ops-footnote">Choose 1–700 messages. Default: 700.</span>
    </label>
    <label className="ops-label">Delay between messages <strong>{settings.delay_seconds} second{settings.delay_seconds === 1 ? '' : 's'}</strong>
      <input className="br-range" type="range" min={1} max={600} step={1} value={settings.delay_seconds} onChange={e => setSettings(s => ({...s, delay_seconds: Number(e.target.value)}))}/>
      <span className="ops-footnote">Choose a maximum of 1–600 seconds. Each wait is randomized between 15 seconds and your selected maximum (or the selected maximum when below 15 seconds).</span>
    </label>
    <div className="br-time-check-row">
      <div><strong>Time Check (Philippine time)</strong><span className="ops-footnote">Random 20% chance per burst message cycle. Uses Asia/Manila time.</span></div>
      <button type="button" role="switch" aria-checked={settings.time_check_enabled}
        aria-label="Time Check (Philippine time)"
        className={'br-time-check-toggle' + (settings.time_check_enabled ? ' is-on' : '')}
        onClick={() => setSettings(current => ({ ...current, time_check_enabled: !current.time_check_enabled }))}
        disabled={busy || running}><span /></button>
    </div>
    <label className="ops-label">Cooldown <strong>{settings.cooldown_seconds} second{settings.cooldown_seconds === 1 ? '' : 's'}</strong>
      <input type="range" min={5} max={3600} step={5} value={settings.cooldown_seconds} onChange={e => setSettings(s => ({...s, cooldown_seconds: Number(e.target.value)}))}/>
      <span className="ops-footnote">Choose 5–3,600 seconds. Default: 60 seconds.</span>
    </label>
    <div className="ops-button-row"><button type="button" className="ops-button br-pill-button" onClick={() => void save()} disabled={busy || running}><Save size={14}/>{busy ? 'Saving…' : 'Save Burst settings'}</button><button type="button" className="ops-button ops-button-muted br-pill-button" onClick={() => setSettings(defaults)} disabled={busy || running}><Clock3 size={14}/> Reset editor to defaults</button></div>
    <p className="ops-footnote" role="status">{status}</p>

  </section>;
}
