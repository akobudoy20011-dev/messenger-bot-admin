import { useCallback, useEffect, useState } from 'react';

type Settings = {
  enabled: boolean;
  follow_up_interval_minutes: number;
  max_consecutive_banters: number;
  reply_style: 'jaiden' | 'off';
  silence_behavior: 'once' | 'pause';
  trigger_phrases: string[];
};
type Session = {
  recipient_id: string;
  thread_id: string;
  recipient_name?: string | null;
  status: string;
  consented_at?: number | null;
  opted_out_at?: number | null;
  last_inbound_at?: number | null;
  last_outbound_at?: number | null;
  consecutive_replies?: number;
};

const defaults: Settings = {
  enabled: true,
  follow_up_interval_minutes: 2,
  max_consecutive_banters: 3,
  reply_style: 'jaiden',
  silence_behavior: 'once',
  trigger_phrases: ['hi', 'hello', 'hey'],
};

export default function JaidenDmPanel({ apiUrl, dashboardKey }: { apiUrl: string; dashboardKey: string }) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [phraseText, setPhraseText] = useState(defaults.trigger_phrases.join(', '));
  const [sessions, setSessions] = useState<Session[]>([]);
  const [status, setStatus] = useState('Load saved Jaiden DM settings to begin.');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

  const refresh = useCallback(async () => {
    if (!apiUrl || !dashboardKey) {
      setStatus(apiUrl ? 'Unlock the dashboard to load DM settings.' : 'Set the bot API URL in the dashboard deployment settings.');
      return;
    }
    try {
      const [config, list] = await Promise.all([
        request('/api/dashboard/jaiden-dm/settings'),
        request('/api/dashboard/jaiden-dm/sessions'),
      ]);
      const next = config.settings && typeof config.settings === 'object' ? { ...defaults, ...config.settings } as Settings : defaults;
      setSettings(next);
      setPhraseText(Array.isArray(next.trigger_phrases) ? next.trigger_phrases.join(', ') : '');
      setSessions(Array.isArray(list.sessions) ? list.sessions as Session[] : []);
      setStatus('Settings and recipient sessions loaded from the bot.');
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
      const next = { ...defaults, ...payload.settings } as Settings;
      setSettings(next);
      setPhraseText(next.trigger_phrases.join(', '));
      setStatus('Jaiden DM settings saved on the bot.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save Jaiden DM settings.');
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
    <header className="ops-panel-head"><div><p>DIRECT MESSAGES</p><h3 id="jaiden-dm-title">Jaiden DM Banat</h3></div><span aria-hidden="true">↗</span></header>
    <p className="ops-copy">Only recipients who explicitly opt in can receive automated DM banter. They can opt in by sending <code>jaiden dm on</code> in their direct chat and opt out at any time with <code>stop</code>. Saving these settings never starts a conversation.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 14, marginTop: 14 }}>
      <label style={{ ...fieldStyle, gridTemplateColumns: '1fr auto', alignItems: 'center' }}>
        <span>Feature enabled</span>
        <input type="checkbox" checked={settings.enabled} onChange={e => setSettings(s => ({ ...s, enabled: e.target.checked }))} />
      </label>
      <label style={fieldStyle}>
        <span>Follow-up interval (minutes)</span>
        <input style={inputStyle} type="number" min={1} max={1440} step={1} value={settings.follow_up_interval_minutes} onChange={e => setSettings(s => ({ ...s, follow_up_interval_minutes: Number(e.target.value) }))} />
        <small>Allowed: 1–1440 minutes.</small>
      </label>
      <label style={fieldStyle}>
        <span>Maximum consecutive banters</span>
        <input style={inputStyle} type="number" min={1} max={10} step={1} value={settings.max_consecutive_banters} onChange={e => setSettings(s => ({ ...s, max_consecutive_banters: Number(e.target.value) }))} />
        <small>Allowed: 1–10 replies per engagement window.</small>
      </label>
      <label style={fieldStyle}>
        <span>Reply style</span>
        <select style={inputStyle} value={settings.reply_style} onChange={e => setSettings(s => ({ ...s, reply_style: e.target.value as Settings['reply_style'] }))}>
          <option value="jaiden">Jaiden — existing pool</option>
          <option value="off">Off — no automatic replies</option>
        </select>
      </label>
      <label style={fieldStyle}>
        <span>Silence behavior</span>
        <select style={inputStyle} value={settings.silence_behavior} onChange={e => setSettings(s => ({ ...s, silence_behavior: e.target.value as Settings['silence_behavior'] }))}>
          <option value="once">One follow-up, then pause</option>
          <option value="pause">Pause after interval, no follow-up</option>
        </select>
      </label>
      <label style={fieldStyle}>
        <span>Custom trigger phrases</span>
        <input style={inputStyle} value={phraseText} onChange={e => setPhraseText(e.target.value)} placeholder="hi, hello, hey" />
        <small>Comma-separated; starts or resumes banter after the recipient opts in.</small>
      </label>
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
      <button type="button" className="ops-button" onClick={() => void save()} disabled={busy || !dashboardKey}>Save settings</button>
      <button type="button" className="ops-button" onClick={() => void refresh()} disabled={busy || !dashboardKey}>Refresh sessions</button>
    </div>
    <p className="ops-footnote" role="status">{status}</p>
    {error && <p role="alert" style={{ color: 'var(--danger, #ef7777)' }}>{error}</p>}
    <div style={{ marginTop: 18 }}>
      <h4 style={{ marginBottom: 8 }}>Opted-in recipients</h4>
      {!sessions.length && <p className="ops-copy">No DM opt-ins recorded yet. Recipients must opt in from their own direct conversation.</p>}
      <div style={{ display: 'grid', gap: 8 }}>
        {sessions.map(session => {
          const optedOut = Boolean(session.opted_out_at) || session.status === 'opted_out';
          const label = session.recipient_name || 'Recipient ••••' + session.recipient_id.slice(-4);
          return <article key={session.recipient_id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center', gap: 10, border: '1px solid var(--border, #444)', borderRadius: 10, padding: 12 }}>
            <div style={{ minWidth: 0 }}>
              <strong>{label}</strong>
              <p className="ops-footnote" style={{ margin: '4px 0 0' }}>Status: {session.status} · Banters this window: {session.consecutive_replies || 0}</p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}>
              {session.status === 'active' && <button type="button" className="ops-button" disabled={busy || optedOut} onClick={() => void act(session, 'pause')}>Pause</button>}
              {['paused', 'waiting', 'stopped'].includes(session.status) && !optedOut && <button type="button" className="ops-button" disabled={busy || !settings.enabled || settings.reply_style === 'off'} onClick={() => void act(session, session.status === 'stopped' ? 'start' : 'resume')}>Resume</button>}
              {!['stopped', 'opted_out'].includes(session.status) && <button type="button" className="ops-button" disabled={busy || optedOut} onClick={() => void act(session, 'stop')}>Stop</button>}
            </div>
          </article>;
        })}
      </div>
    </div>
  </section>;
}
