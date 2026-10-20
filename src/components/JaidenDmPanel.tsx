import { useCallback, useEffect, useState } from 'react';

type Settings = {
  enabled: boolean;
  follow_up_interval_minutes: number;
  max_consecutive_banters: number;
  reply_style: 'jaiden' | 'off';
  silence_behavior: 'once' | 'pause';
  trigger_phrases: string[];
};
type Group = { thread_id: string; name: string; participant_count: number };
type Member = { user_id: string; name: string };
type Session = {
  recipient_id: string;
  thread_id: string;
  recipient_name?: string | null;
  source_group_id?: string | null;
  source_group_name?: string | null;
  status: string;
  opted_out_at?: number | null;
  last_inbound_at?: number | null;
  last_outbound_at?: number | null;
  consecutive_replies?: number;
};

const defaults: Settings = {
  enabled: true,
  follow_up_interval_minutes: 2,
  max_consecutive_banters: 4,
  reply_style: 'jaiden',
  silence_behavior: 'once',
  trigger_phrases: ['hi', 'hello', 'hey'],
};

export default function JaidenDmPanel({ apiUrl, dashboardKey }: { apiUrl: string; dashboardKey: string }) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [phraseText, setPhraseText] = useState(defaults.trigger_phrases.join(', '));
  const [sessions, setSessions] = useState<Session[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [memberQuery, setMemberQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState('');
  const [memberStatus, setMemberStatus] = useState('Choose a group to load its members.');
  const [status, setStatus] = useState('Load saved Jaiden DM settings to begin.');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const request = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    if (!apiUrl) throw new Error('Set VITE_ECLIPSE_API_URL to the deployed bot API URL.');
    if (!dashboardKey) throw new Error('Unlock the dashboard before using Jaiden DM controls.');
    const response = await fetch(apiUrl.replace(/\/$/, '') + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-ECLIPSE-DASHBOARD-KEY': dashboardKey },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.error || 'Bot API returned ' + response.status));
    return payload;
  }, [apiUrl, dashboardKey]);

  const loadMembers = useCallback(async (groupId: string) => {
    setSelectedGroup(groupId);
    setSelectedMember('');
    setMemberQuery('');
    setMembers([]);
    if (!groupId) {
      setMemberStatus('Choose a group to load its members.');
      return;
    }
    setMemberStatus('Loading actual Messenger group members…');
    try {
      const payload = await request('/api/dashboard/jaiden-dm/groups/' + encodeURIComponent(groupId) + '/members');
      const rows = Array.isArray(payload.members) ? payload.members as Member[] : [];
      setMembers(rows);
      setMemberStatus(rows.length ? rows.length + ' members loaded from Messenger.' : 'No member list was returned for this group.');
    } catch (reason) {
      setMemberStatus(reason instanceof Error ? reason.message : 'Could not load group members.');
    }
  }, [request]);

  const refresh = useCallback(async () => {
    if (!apiUrl || !dashboardKey) {
      setStatus(apiUrl ? 'Unlock the dashboard to load DM settings.' : 'Set the bot API URL in the dashboard deployment settings.');
      return;
    }
    try {
      const [config, list, groupList] = await Promise.all([
        request('/api/dashboard/jaiden-dm/settings'),
        request('/api/dashboard/jaiden-dm/sessions'),
        request('/api/dashboard/jaiden-dm/groups'),
      ]);
      const next = config.settings && typeof config.settings === 'object' ? { ...defaults, ...config.settings, max_consecutive_banters: Math.max(4, Math.min(10, Number(config.settings.max_consecutive_banters) || 4)), silence_behavior: 'pause' } as Settings : defaults;
      setSettings(next);
      setPhraseText(Array.isArray(next.trigger_phrases) ? next.trigger_phrases.join(', ') : '');
      setSessions(Array.isArray(list.sessions) ? list.sessions as Session[] : []);
      const nextGroups = Array.isArray(groupList.groups) ? groupList.groups as Group[] : [];
      setGroups(nextGroups);
      setStatus('Settings, Messenger groups, and recipient sessions loaded from the bot.');
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load Jaiden DM settings.');
    }
  }, [apiUrl, dashboardKey, request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const payload = await request('/api/dashboard/jaiden-dm/settings', 'PUT', {
        ...settings,
        trigger_phrases: phraseText.split(',').map(item => item.trim()).filter(Boolean),
      });
      const next = { ...defaults, ...payload.settings, max_consecutive_banters: Math.max(4, Math.min(10, Number(payload.settings.max_consecutive_banters) || 4)), silence_behavior: 'pause' } as Settings;
      setSettings(next);
      setPhraseText(next.trigger_phrases.join(', '));
      setStatus('Jaiden DM settings saved on the bot.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save Jaiden DM settings.');
    } finally { setBusy(false); }
  };

  const selectRecipient = async () => {
    if (!selectedGroup || !selectedMember) return;
    setBusy(true);
    setError('');
    try {
      const payload = await request('/api/dashboard/jaiden-dm/recipients/select', 'POST', {
        thread_id: selectedGroup,
        recipient_id: selectedMember,
      });
      const recipient = payload.recipient || {};
      await refresh();
      setStatus((recipient.recipient_name || 'Selected member') + ' selected.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not select the recipient.');
    } finally { setBusy(false); }
  };

  const removeRecipient = async (session: Session) => {
    const confirmed = window.confirm('Remove ' + (session.recipient_name || 'this recipient') + ' from Jaiden DM targets? This does not erase any opt-out record.');
    if (!confirmed) return;
    setBusy(true);
    setError('');
    try {
      await request('/api/dashboard/jaiden-dm/recipients/' + encodeURIComponent(session.recipient_id), 'DELETE');
      setStatus((session.recipient_name || 'Recipient') + ' removed from Jaiden DM targets.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove the recipient.');
    } finally { setBusy(false); }
  };

  const act = async (session: Session, action: 'start' | 'pause' | 'resume' | 'stop') => {
    setBusy(true);
    setError('');
    try {
      await request('/api/dashboard/jaiden-dm/sessions/' + encodeURIComponent(session.recipient_id) + '/' + action, 'POST', {});
      setStatus('Session updated: ' + (session.recipient_name || 'recipient ••••' + session.recipient_id.slice(-4)) + ' → ' + action + '.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the recipient session.');
    } finally { setBusy(false); }
  };

  const fieldStyle = { display: 'grid', gap: 6, minWidth: 0, fontSize: 12 } as const;
  const inputStyle = { width: '100%', boxSizing: 'border-box' as const, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border, #444)', background: 'var(--panel, transparent)', color: 'inherit' };

  return <section className="ops-panel" aria-labelledby="jaiden-dm-title">
    <header className="ops-panel-head"><div><p>DIRECT MESSAGES</p><h3 id="jaiden-dm-title">Jaiden DM Banat</h3></div><button type="button" className="ops-button" aria-expanded={!collapsed} aria-controls="jaiden-dm-content" onClick={() => setCollapsed(value => !value)}>{collapsed ? 'Open' : 'Close'} <span aria-hidden="true">{collapsed ? '⌄' : '⌃'}</span></button></header>
    {!collapsed && <div id="jaiden-dm-content">
    <p className="ops-copy">One control panel for Jaiden DM Banat. Choose a group member and configure the reply cap. The bot ends the session after 10 minutes without a reply and does not send silence follow-ups. A recipient can stop messages at any time by sending <code>stop</code>.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 14, marginTop: 14 }}>
      <label style={{ ...fieldStyle, gridTemplateColumns: '1fr auto', alignItems: 'center' }}>
        <span>Feature enabled</span>
        <input type="checkbox" checked={settings.enabled} onChange={e => setSettings(s => ({ ...s, enabled: e.target.checked }))} />
      </label>
      <label style={fieldStyle}>
        <span>Maximum replies per engagement (4–10)</span>
        <input style={inputStyle} type="number" min={4} max={10} step={1} value={settings.max_consecutive_banters} onChange={e => setSettings(s => ({ ...s, max_consecutive_banters: Number(e.target.value) }))} />
        <small>Choose 4–10 replies total per engagement. The session expires after 10 minutes without a reply.</small>
      </label>
      <label style={fieldStyle}>
        <span>Reply style</span>
        <select style={inputStyle} value={settings.reply_style} onChange={e => setSettings(s => ({ ...s, reply_style: e.target.value as Settings['reply_style'] }))}>
          <option value="jaiden">Jaiden — existing pool</option>
          <option value="off">Off — no automatic replies</option>
        </select>
      </label>
      <label style={fieldStyle}>
        <span>Inactivity behavior</span>
        <select style={inputStyle} value={settings.silence_behavior} onChange={e => setSettings(s => ({ ...s, silence_behavior: e.target.value as Settings['silence_behavior'] }))}>
          <option value="once">Expire silently after 10 minutes</option>
          <option value="pause">Expire silently after 10 minutes</option>
        </select>
      </label>
      <label style={fieldStyle}>
        <span>Custom trigger phrases</span>
        <input style={inputStyle} value={phraseText} onChange={e => setPhraseText(e.target.value)} placeholder="hi, hello, hey" />
        <small>Comma-separated; starts or resumes banter when a configured trigger phrase is received.</small>
      </label>
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
      <button type="button" className="ops-button" onClick={() => void save()} disabled={busy || !dashboardKey}>Save settings</button>
      <button type="button" className="ops-button" onClick={() => void refresh()} disabled={busy || !dashboardKey}>Refresh sessions</button>
    </div>
    <p className="ops-footnote" role="status">{status}</p>
    {error && <p role="alert" style={{ color: 'var(--danger, #ef7777)' }}>{error}</p>}
    <div style={{ marginTop: 18, borderTop: '1px solid var(--border, #444)', paddingTop: 16 }}>
      <h4 style={{ marginBottom: 6 }}>Choose a recipient from a group chat</h4>
      <p className="ops-copy">Pick a real group and member, then set the target. Setting a target selects the recipient; use the session controls below to start or resume a session.</p>
      <div style={{ display: 'grid', gap: 10 }}>
        <label style={fieldStyle}>
          <span>Group chat</span>
          <select style={inputStyle} value={selectedGroup} onChange={e => void loadMembers(e.target.value)} disabled={busy || !dashboardKey}>
            <option value="">Select a group chat…</option>
            {groups.map(group => <option key={group.thread_id} value={group.thread_id}>{group.name} ({group.participant_count || '?'} members)</option>)}
          </select>
        </label>
        <label style={fieldStyle}>
          <span>Search members</span>
          <input style={inputStyle} value={memberQuery} onChange={e => setMemberQuery(e.target.value)} placeholder="Search actual member names…" disabled={!selectedGroup || !members.length} />
        </label>
        <div style={{ display: 'grid', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
          {members.filter(member => (member.name + ' ' + member.user_id).toLocaleLowerCase().includes(memberQuery.trim().toLocaleLowerCase())).map(member => (
            <label key={member.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--border, #444)', borderRadius: 9, padding: '10px 12px', cursor: 'pointer' }}>
              <input type="radio" name="jaiden-dm-recipient" checked={selectedMember === member.user_id} onChange={() => setSelectedMember(member.user_id)} />
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{member.name}</span>
              <small style={{ marginLeft: 'auto', opacity: 0.65 }}>{member.user_id.slice(-5)}</small>
            </label>
          ))}
          {selectedGroup && !members.length && <p className="ops-footnote">{memberStatus}</p>}
          {members.length > 0 && !members.some(member => (member.name + ' ' + member.user_id).toLocaleLowerCase().includes(memberQuery.trim().toLocaleLowerCase())) && <p className="ops-footnote">No matching members.</p>}
        </div>
        <p className="ops-footnote" role="status">{memberStatus}</p>
        <button type="button" className="ops-button" onClick={() => void selectRecipient()} disabled={busy || !dashboardKey || !selectedGroup || !selectedMember}>Set target</button>
      </div>
    </div>
    <div style={{ marginTop: 18 }}>
      <h4 style={{ marginBottom: 8 }}>Recipients &amp; session status</h4>
      {!sessions.length && <p className="ops-copy">No recipients selected yet.</p>}
      <div style={{ display: 'grid', gap: 8 }}>
        {sessions.map(session => {
          const optedOut = Boolean(session.opted_out_at) || session.status === 'opted_out';
          const label = session.recipient_name || 'Recipient ••••' + session.recipient_id.slice(-4);
          return <article key={session.recipient_id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center', gap: 10, border: '1px solid var(--border, #444)', borderRadius: 10, padding: 12 }}>
            <div style={{ minWidth: 0 }}>
              <strong>{label}</strong>
              <p className="ops-footnote" style={{ margin: '4px 0 0' }}>Status: {session.status} · {session.source_group_name ? 'Selected from ' + session.source_group_name + ' · ' : ''}Banters this window: {session.consecutive_replies || 0}</p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}>
              {session.status === 'active' && <button type="button" className="ops-button" disabled={busy || optedOut} onClick={() => void act(session, 'pause')}>Pause</button>}
              {['paused', 'waiting', 'stopped'].includes(session.status) && !optedOut && <button type="button" className="ops-button" disabled={busy || !settings.enabled || settings.reply_style === 'off'} onClick={() => void act(session, session.status === 'stopped' ? 'start' : 'resume')}>Resume</button>}
              {!['stopped', 'opted_out'].includes(session.status) && <button type="button" className="ops-button" disabled={busy || optedOut} onClick={() => void act(session, 'stop')}>Stop</button>}
              {!optedOut && <button type="button" className="ops-button" disabled={busy} onClick={() => void removeRecipient(session)}>Remove target</button>}
            </div>
          </article>;
        })}
      </div>
    </div>
    </div>}
  </section>;
}
