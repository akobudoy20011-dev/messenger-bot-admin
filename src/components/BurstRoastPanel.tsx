import { useCallback, useEffect, useState } from 'react';
import { Clock3, Save, Zap, Laugh, RefreshCw, Play, Square, Trash2 } from 'lucide-react';

type Settings = { messages_per_burst: number; delay_seconds: number; cooldown_seconds: number; content_mode: 'normal' | 'dogmode' | 'custom'; custom_message: string; emoji: string; suffix_names: string[] };
type Group = { thread_id: string; name: string; archived?: boolean; left?: boolean };
type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  recordAudit: (message: string) => void;
};
const defaults: Settings = { messages_per_burst: 5, delay_seconds: 3, cooldown_seconds: 60, content_mode: 'normal', custom_message: 'moka ka aso', emoji: '😂', suffix_names: ['rishan', 'jam', 'aselm'] };

export default function BurstRoastPanel({ request, recordAudit }: Props) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [groups, setGroups] = useState<Group[]>([]);
  const [messengerConnected, setMessengerConnected] = useState(false);
  const [groupCacheBusy, setGroupCacheBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState('Loading saved Burst & Roast settings…');
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [scheduleGroupId, setScheduleGroupId] = useState('');
  const [scheduleMaxMessages, setScheduleMaxMessages] = useState(700);
  const [scheduleMaxMinutes, setScheduleMaxMinutes] = useState(5);
  const [enableTimeCheck, setEnableTimeCheck] = useState(false);
  const [scheduleMessages, setScheduleMessages] = useState('');
  const [scheduleStatus, setScheduleStatus] = useState<any>(null);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleMessage, setScheduleMessage] = useState('Choose a group and enter one message per line.');

  const refresh = async () => {
    try {
      const payload = await request('/api/dashboard/groups');
      setMessengerConnected(payload.messenger_connected === true);
      const list = Array.isArray(payload.groups) ? payload.groups : [];
      const available = list.filter((group: Group) => group.thread_id && !group.archived && !group.left);
      setGroups(available);
      setScheduleGroupId(current => current && available.some((group: Group) => group.thread_id === current) ? current : (available[0]?.thread_id || ''));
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
    if (groupCacheBusy || busy || running || scheduleBusy) return;
    const confirmed = window.confirm(
      "Clear the temporary group cache and remove offline saved-group placeholders? Saved group settings, targets, archived-group records, and scheduler data will be kept. If Messenger is offline, reconnect it to load current group chats."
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
      setScheduleGroupId('');
      setScheduleStatus(null);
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

  const refreshScheduleStatus = useCallback(async () => {
    if (!scheduleGroupId) { setScheduleStatus(null); return; }
    try {
      const payload = await request('/api/dashboard/schedule/status?thread_id=' + encodeURIComponent(scheduleGroupId));
      setScheduleStatus(payload.status || null);
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : 'Could not load scheduler status.');
    }
  }, [scheduleGroupId, request]);

  useEffect(() => {
    if (!scheduleGroupId) { setScheduleStatus(null); return; }
    void refreshScheduleStatus();
    const timer = window.setInterval(() => void refreshScheduleStatus(), 2000);
    return () => window.clearInterval(timer);
  }, [scheduleGroupId, refreshScheduleStatus]);

  const startSchedule = async () => {
    if (!scheduleGroupId || scheduleBusy) return;
    const messages = scheduleMessages.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (messages.length > scheduleMaxMessages) { setScheduleMessage('Maximum ' + scheduleMaxMessages + ' items for this queue.'); return; }
    if (messages.some(message => message.length > 2000)) { setScheduleMessage('Each message must be 2,000 characters or fewer.'); return; }
    if (!Number.isInteger(scheduleMaxMessages) || scheduleMaxMessages < 1 || scheduleMaxMessages > 700) {
      setScheduleMessage('Queue limit must be between 1 and 700 items.');
      return;
    }
    if (!Number.isFinite(scheduleMaxMinutes) || scheduleMaxMinutes < 1 || scheduleMaxMinutes > 10) {
      setScheduleMessage('Maximum interval must be between 1 and 10 minutes.');
      return;
    }
    setScheduleBusy(true);
    setScheduleMessage('Starting scheduler…');
    try {
      const payload = await request('/api/dashboard/schedule/start', 'POST', {
        thread_id: scheduleGroupId,
        max_messages: scheduleMaxMessages,
        max_minutes: scheduleMaxMinutes,
        enable_time_check: enableTimeCheck,
        messages,
      });
      if (!payload?.ok || payload.started !== true) throw new Error(payload?.error || 'Bot did not confirm the schedule start.');
      if (messages.length) setScheduleMessages('');
      setScheduleMessage('Schedule started. Up to 20 announcements per run; remaining items stay queued.');
      recordAudit('Started message scheduler in group ' + scheduleGroupId);
      await refreshScheduleStatus();
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : 'Could not start scheduler.');
    } finally { setScheduleBusy(false); }
  };

  const stopSchedule = async () => {
    if (!scheduleGroupId || scheduleBusy) return;
    setScheduleBusy(true);
    setScheduleMessage('Stopping scheduler…');
    try {
      const payload = await request('/api/dashboard/schedule/stop', 'POST', { thread_id: scheduleGroupId });
      setScheduleMessage(payload.message || 'Stop request sent.');
      await refreshScheduleStatus();
    } catch (error) {
      setScheduleMessage(error instanceof Error ? error.message : 'Could not stop scheduler.');
    } finally { setScheduleBusy(false); }
  };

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

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }}>
    <header className="ops-panel-head"><div><p>BURST & ROAST</p><h3>Burst settings</h3></div><Zap size={18}/></header>
    <p className="ops-copy">Choose the message style, then send it as a burst or once. Normal Spam randomly chooses from your 100 banat lines; Dogmode Spam randomly chooses from the earlier 200 lines and adds a randomized -name. Custom Text sends your exact text without adding an emoji or suffix. Typing indicator and auto-laugh stay enabled.</p>
    <div className="ops-button-row">
      <button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={busy || running || groupCacheBusy}><RefreshCw size={14}/> Refresh groups</button>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void clearGroupCache()} disabled={busy || running || scheduleBusy || groupCacheBusy}><Trash2 size={14}/>{groupCacheBusy ? 'Clearing…' : 'Clear group cache'}</button>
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
      <button type="button" className="ops-button" onClick={() => void run('burst')} disabled={busy || running || !selected.length}><Zap size={14}/>{running ? 'Starting…' : 'Start Burst'}</button>
      <button type="button" className="ops-button" onClick={() => void run('roast')} disabled={busy || running || !selected.length}><Laugh size={14}/>{running ? 'Starting…' : 'Roast once'}</button>
    </div>
    <label className="ops-label">Messages per burst <strong>{settings.messages_per_burst}</strong>
      <input type="range" min={1} max={20} step={1} value={settings.messages_per_burst} onChange={e => setSettings(s => ({...s, messages_per_burst: Number(e.target.value)}))}/>
      <span className="ops-footnote">Choose 1–20 messages. Default: 5.</span>
    </label>
    <label className="ops-label">Delay between messages <strong>{settings.delay_seconds} second{settings.delay_seconds === 1 ? '' : 's'}</strong>
      <input type="range" min={1} max={30} step={1} value={settings.delay_seconds} onChange={e => setSettings(s => ({...s, delay_seconds: Number(e.target.value)}))}/>
      <span className="ops-footnote">Choose 1–30 seconds. Default: 3 seconds.</span>
    </label>
    <label className="ops-label">Cooldown <strong>{settings.cooldown_seconds} second{settings.cooldown_seconds === 1 ? '' : 's'}</strong>
      <input type="range" min={5} max={3600} step={5} value={settings.cooldown_seconds} onChange={e => setSettings(s => ({...s, cooldown_seconds: Number(e.target.value)}))}/>
      <span className="ops-footnote">Choose 5–3,600 seconds. Default: 60 seconds.</span>
    </label>
    <div className="ops-button-row"><button type="button" className="ops-button" onClick={() => void save()} disabled={busy || running}><Save size={14}/>{busy ? 'Saving…' : 'Save Burst settings'}</button><button type="button" className="ops-button ops-button-muted" onClick={() => setSettings(defaults)} disabled={busy || running}><Clock3 size={14}/> Reset editor to defaults</button></div>
    <p className="ops-footnote" role="status">{status}</p>

    <div style={{marginTop:22,paddingTop:18,borderTop:'1px solid rgba(255,255,255,.08)'}}>
      <header className="ops-panel-head"><div><p>MESSAGE SCHEDULER</p><h3>Sequential group queue</h3></div><Clock3 size={18}/></header>
      <p className="ops-copy">Queue up to 700 operator-authored announcements for one selected group. Each run is capped at 20 sends; remaining items stay queued for a later start. The bot uses its existing live group directory and authenticated dashboard session.</p>
      <label className="ops-label">Group Chat
        <select value={scheduleGroupId} onChange={event => setScheduleGroupId(event.target.value)}>
          <option value="">Select a group chat</option>
          {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name || group.thread_id}</option>)}
        </select>
      </label>
      <label className="ops-label">Queue limit (items)
        <input type="number" min={1} max={700} step={1} value={scheduleMaxMessages} onChange={event => setScheduleMaxMessages(Number(event.target.value))}/>
        <span className="ops-footnote">Choose how many items may be added to this queue, up to 700. Each run still sends no more than 20.</span>
      </label>
      <label className="ops-label">Maximum interval (minutes)
        <input type="range" min={1} max={10} step={1} value={scheduleMaxMinutes} onChange={event => setScheduleMaxMinutes(Number(event.target.value))}/>
        <span className="ops-footnote">{scheduleMaxMinutes} minute maximum · randomized wait is 30 seconds to this limit.</span>
      </label>
      <label className="ops-label" style={{display:'flex',alignItems:'center',gap:10,cursor:'pointer'}}>
        <input type="checkbox" checked={enableTimeCheck} onChange={event => setEnableTimeCheck(event.target.checked)} />
        <span>Time Check (Philippine time)</span>
      </label>
      <p className="ops-footnote">When enabled, at most one optional Time Check may be posted per run.</p>
      <label className="ops-label">Message list
        <textarea rows={7} maxLength={1400000} value={scheduleMessages} onChange={event => setScheduleMessages(event.target.value)} placeholder={'One message per line…\nFirst message\nSecond message\nThird message'} />
        <span className="ops-footnote">{scheduleMessages.split(/\r?\n/).filter(line => line.trim()).length} messages entered · maximum 700 · 2,000 characters each</span>
      </label>
      <div className="ops-button-row">
        <button type="button" className="ops-button" onClick={() => void startSchedule()} disabled={scheduleBusy || !scheduleGroupId}><Play size={14}/>{scheduleBusy ? 'Working…' : scheduleStatus?.remaining > 0 ? 'Start / Resume batch' : 'Start schedule'}</button>
        <button type="button" className="ops-button ops-button-muted" onClick={() => void stopSchedule()} disabled={scheduleBusy || !scheduleStatus?.active}><Square size={13}/> Stop</button>
        <button type="button" className="ops-button ops-button-muted" onClick={() => void refreshScheduleStatus()} disabled={scheduleBusy || !scheduleGroupId}><RefreshCw size={13}/> Refresh</button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:8,marginTop:12}}>
        {[
          ['STATE', scheduleStatus?.active ? 'RUNNING' : 'IDLE'],
          ['SENT', String(scheduleStatus?.sent || 0)],
          ['REMAINING', String(scheduleStatus?.remaining ?? scheduleStatus?.pending ?? 0)],
          ['FAILED', String(scheduleStatus?.failed || 0)],
          ['BATCH', String(scheduleStatus?.sentThisBatch || 0) + ' / 20'],
          ['TIME CHECK', scheduleStatus?.timeCheckActive ? 'ACTIVE' : String(scheduleStatus?.timeChecksThisBatch || 0) + ' sent'],
        ].map(([label,value]) => <div key={label} style={{padding:11,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.025)'}}>
          <p className="ops-eyebrow">{label}</p><strong style={{display:'block',marginTop:5,fontSize:14,fontVariantNumeric:'tabular-nums'}}>{value}</strong>
        </div>)}
      </div>
      <p className="ops-footnote" role="status">{scheduleStatus?.lastError || scheduleMessage}</p>
    </div>
  </section>;
}
