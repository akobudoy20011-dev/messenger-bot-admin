import { useCallback, useEffect, useRef, useState } from 'react';
import { Section, Row, Stepper, type AccordionController } from './Compact';

type Config = {
  enabled: boolean;
  max_messages: number;
  window_seconds: number;
  warn_first: boolean;
  sensitive_admin_enabled: boolean;
  profile_abuse_enabled: boolean;
} | null;

type Props = {
  threadId: string;
  disabled: boolean;
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  acc: AccordionController;
};

export default function AntiSpamCard({ threadId, disabled, request, acc }: Props) {
  const [cfg, setCfg] = useState<Config>(null);
  const [enabled, setEnabled] = useState(false);
  const [max, setMax] = useState(6);
  const [secs, setSecs] = useState(8);
  const [warn, setWarn] = useState(true);
  const [sensitiveAdmin, setSensitiveAdmin] = useState(true);
  const [profileAbuse, setProfileAbuse] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const busyRef = useRef(false);
  const url = '/api/dashboard/groups/' + encodeURIComponent(threadId) + '/antispam';

  const load = useCallback(async () => {
    try {
      const payload = await request(url);
      const next = payload.antispam;
      if (!next) throw new Error('The bot returned no automod settings.');
      setCfg(next);
      setEnabled(next.enabled === true);
      setMax(Number(next.max_messages) || 6);
      setSecs(Number(next.window_seconds) || 8);
      setWarn(next.warn_first !== false);
      setSensitiveAdmin(next.sensitive_admin_enabled !== false);
      setProfileAbuse(next.profile_abuse_enabled !== false);
      setLoaded(true);
      setDirty(false);
      setStatus('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load automod settings.');
    }
  }, [request, url]);

  useEffect(() => {
    setCfg(null);
    setLoaded(false);
    setDirty(false);
    setStatus('');
    void load();
  }, [load, threadId]);

  const persist = useCallback(async (values: { enabled: boolean; max: number; secs: number; warn: boolean; sensitiveAdmin: boolean; profileAbuse: boolean }) => {
    if (busyRef.current || disabled || !loaded) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await request(url, 'PUT', {
        enabled: values.enabled,
        max_messages: values.max,
        window_seconds: values.secs,
        warn_first: values.warn,
        sensitive_admin_enabled: values.sensitiveAdmin,
        profile_abuse_enabled: values.profileAbuse,
      });
      const next = payload.antispam;
      if (!next) throw new Error('The bot returned no saved automod settings.');
      setCfg(next);
      setEnabled(next.enabled === true);
      setMax(Number(next.max_messages) || values.max);
      setSecs(Number(next.window_seconds) || values.secs);
      setWarn(next.warn_first !== false);
      setSensitiveAdmin(next.sensitive_admin_enabled !== false);
      setProfileAbuse(next.profile_abuse_enabled !== false);
      setDirty(false);
      setStatus('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save automod settings.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [disabled, loaded, request, url]);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  // Thresholds and switches save automatically after the user pauses for 400ms.
  useEffect(() => {
    if (!dirty || !loaded) return;
    const timer = window.setTimeout(() => {
      void persist({ enabled, max, secs, warn, sensitiveAdmin, profileAbuse });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [dirty, loaded, enabled, max, secs, warn, sensitiveAdmin, profileAbuse, persist]);

  const clear = async () => {
    if (busyRef.current || disabled || !loaded) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await request(url, 'DELETE');
      setCfg(null);
      setEnabled(false);
      setMax(6);
      setSecs(8);
      setWarn(true);
      setSensitiveAdmin(true);
      setProfileAbuse(true);
      setDirty(false);
      setStatus('Custom settings cleared.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not clear automod settings.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const off = disabled || busy || !loaded;
  return <Section
    id={'automod-' + threadId}
    title="Automod"
    status={enabled ? max + ' msgs / ' + secs + 's' : 'OFF'}
    on={enabled}
    acc={acc}
    hint="Monitors every member while the bot is connected to Messenger. Warn-first mode warns once, then removes a member if spam continues."
    headerSwitch={{
      checked: enabled,
      onChange: () => { if (!off) { setEnabled(value => !value); setDirty(true); } },
      label: 'Automod',
      disabled: off,
    }}
  >
    <Row label="Messages">
      <Stepper value={max} min={3} max={15} onChange={value => { setMax(value); setDirty(true); }} />
    </Row>
    <Row label="Window">
      <Stepper value={secs} min={3} max={30} unit="s" onChange={value => { setSecs(value); setDirty(true); }} />
    </Row>
    <Row label="GC picture & name protection">
      <button type="button" role="switch" aria-checked={profileAbuse} className="gm-switch" disabled={off}
        onClick={() => { setProfileAbuse(value => !value); setDirty(true); }} aria-label="GC picture and name change protection"><span /></button>
    </Row>
    <Row label="Sensitive admin protection">
      <button type="button" role="switch" aria-checked={sensitiveAdmin} className="gm-switch" disabled={off}
        onClick={() => { setSensitiveAdmin(value => !value); setDirty(true); }} aria-label="Sensitive admin protection"><span /></button>
    </Row>
    <Row label="Warn first">
      <button type="button" role="switch" aria-checked={warn} className="gm-switch" disabled={off}
        onClick={() => { setWarn(value => !value); setDirty(true); }} aria-label="Warn before removal"><span /></button>
    </Row>
    <div className="cp-footer">
      <button type="button" className="gm-text-link" disabled={off || !cfg} onClick={() => void clear()}>Clear</button>
      {busy && <span className="cp-muted">Saving…</span>}
      {status && <p className="gm-note" role="status" aria-live="polite">{status}</p>}
    </div>
  </Section>;
}
