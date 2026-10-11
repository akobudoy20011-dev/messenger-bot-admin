import { useCallback, useEffect, useState } from 'react';

type Config = {
  enabled: boolean;
  max_messages: number;
  window_seconds: number;
  warn_first: boolean;
} | null;

type Props = {
  threadId: string;
  disabled: boolean;
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
};

export default function AntiSpamCard({ threadId, disabled, request }: Props) {
  const [cfg, setCfg] = useState<Config>(null);
  const [enabled, setEnabled] = useState(false);
  const [max, setMax] = useState(6);
  const [secs, setSecs] = useState(8);
  const [warn, setWarn] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Loading persistent automod settings…');
  const url = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/antispam';

  const load = useCallback(async (quiet = false) => {
    try {
      const payload = await request(url);
      const next = payload.antispam;
      if (!next) throw new Error('The bot returned no automod settings.');
      setCfg(next);
      setEnabled(next.enabled === true);
      if (!quiet || !dirty) {
        setMax(Number(next.max_messages) || 6);
        setSecs(Number(next.window_seconds) || 8);
        setWarn(next.warn_first !== false);
      }
      setLoaded(true);
      if (!quiet) setStatus(next.enabled ? 'Watching every member in this group.' : 'Automod is off. It can be enabled while you are away.');
    } catch (error) {
      if (!quiet) setStatus(error instanceof Error ? error.message : 'Could not load automod settings.');
    }
  }, [dirty, request, url]);

  useEffect(() => {
    setCfg(null);
    setLoaded(false);
    setDirty(false);
    setStatus('Loading persistent automod settings…');
    void load();
    const timer = window.setInterval(() => { void load(true); }, 20000);
    return () => window.clearInterval(timer);
  }, [load, threadId]);

  const save = async (nextEnabled = enabled) => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const payload = await request(url, 'PUT', {
        enabled: nextEnabled,
        max_messages: max,
        window_seconds: secs,
        warn_first: warn,
      });
      const next = payload.antispam;
      setCfg(next);
      setEnabled(next.enabled === true);
      setMax(Number(next.max_messages) || max);
      setSecs(Number(next.window_seconds) || secs);
      setWarn(next.warn_first !== false);
      setDirty(false);
      setStatus(next.enabled
        ? 'Automod is ON: all members are monitored even when you are away.'
        : 'Automod is OFF. No automatic spam warnings or removals will run.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save automod settings.');
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await request(url, 'DELETE');
      setCfg(null);
      setEnabled(false);
      setMax(6);
      setSecs(8);
      setWarn(true);
      setDirty(false);
      setStatus('Automod is OFF and this group’s custom spam settings were cleared.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not clear automod settings.');
    } finally {
      setBusy(false);
    }
  };

  const off = disabled || busy || !loaded;
  return <section className="gm-target gm-automod" aria-label="All-member spam automod">
    <div className="gm-target-head">
      <strong>!automod · Spam protection</strong>
      <span className={enabled ? 'is-on' : ''}>{enabled ? 'ON · all members' : 'OFF'}</span>
    </div>
    <p className="gm-note">Runs whether you are online or away. Settings persist across bot restarts; the bot must remain connected to Messenger.</p>

    <div className="gm-row">
      <div><strong>Spam threshold: {max} messages in {secs}s</strong><small>Repeating identical text 4 times also counts.</small></div>
    </div>
    <label className="gm-automod-range">
      <span>Messages</span>
      <input type="range" min={3} max={15} value={max} disabled={off}
        onChange={event => { setMax(Number(event.target.value)); setDirty(true); }} aria-label="Spam message threshold" />
      <output>{max}</output>
    </label>
    <label className="gm-automod-range">
      <span>Time window</span>
      <input type="range" min={3} max={30} value={secs} disabled={off}
        onChange={event => { setSecs(Number(event.target.value)); setDirty(true); }} aria-label="Spam time window in seconds" />
      <output>{secs}s</output>
    </label>

    <div className="gm-row">
      <div><strong>Warn first</strong><small>Warn once, then kick if the same member continues within 2 minutes.</small></div>
      <button type="button" role="switch" aria-checked={warn} className="gm-switch" disabled={off}
        onClick={() => { setWarn(value => !value); setDirty(true); }} aria-label="Warn before removal"><span /></button>
    </div>

    <div className="gm-actions">
      <button type="button" className="gm-btn is-primary" disabled={off} onClick={() => void save(enabled)}>Save settings</button>
      <button type="button" className="gm-btn" disabled={off || enabled} onClick={() => void save(true)}>Turn on</button>
      <button type="button" className="gm-btn" disabled={off || !enabled} onClick={() => void save(false)}>Turn off</button>
      <button type="button" className="gm-btn" disabled={off || !cfg} onClick={() => void clear()}>Clear</button>
    </div>
    {status && <p className="gm-note" role="status">{status}</p>}
  </section>;
}
