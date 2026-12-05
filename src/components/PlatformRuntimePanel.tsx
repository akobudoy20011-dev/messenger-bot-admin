import { useCallback, useEffect, useState } from 'react';
import { Bot, MessageCircle, Power, RefreshCw, ShieldCheck } from 'lucide-react';

type PlatformStatus = {
  platform: string;
  state: string;
  desiredEnabled?: boolean;
  healthy?: boolean | null;
  can_toggle: boolean;
  lastError?: string | null;
  note?: string;
};

type PlatformPayload = {
  messenger: PlatformStatus;
  discord: PlatformStatus;
};

type Props = {
  authenticated: boolean;
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
};

export default function PlatformRuntimePanel({ authenticated, request }: Props) {
  const [platforms, setPlatforms] = useState<PlatformPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Loading platform runtime status…');

  const refresh = useCallback(async (announce = true) => {
    if (!authenticated) {
      setStatus('Owner authentication is required to manage platform runtimes.');
      return null;
    }
    try {
      const payload = await request('/api/dashboard/platform-runtime');
      const next = payload.platforms || null;
      setPlatforms(next);
      if (announce) setStatus('Runtime status refreshed.');
      return next;
    } catch (error) {
      if (announce) setStatus(error instanceof Error ? error.message : 'Could not load platform runtime status.');
      throw error;
    }
  }, [authenticated, request]);

  useEffect(() => { void refresh().catch(() => {}); }, [refresh]);

  const togglePlatform = async (platform: 'messenger' | 'discord') => {
    const current = platforms?.[platform];
    if (!authenticated || busy || !current?.can_toggle) return;
    const enabled = current.desiredEnabled !== true;
    const action = enabled ? 'start' : 'stop';
    const label = platform === 'messenger' ? 'Messenger' : 'Discord';
    const other = platform === 'messenger' ? 'Discord' : 'Messenger';
    if (!window.confirm('Are you sure you want to ' + action + ' only ' + label + '? ' + other + ' will remain untouched.')) return;

    setBusy(true);
    setStatus(enabled ? 'Requesting ' + label + ' startup…' : 'Stopping ' + label + ' runtime…');
    if (enabled) {
      setPlatforms(previous => previous
        ? { ...previous, [platform]: { ...previous[platform], state: 'STARTING', desiredEnabled: true, healthy: false, lastError: null } }
        : previous);
    }

    let actionError: string | null = null;
    try {
      await request('/api/dashboard/platform-runtime/' + platform, 'POST', { enabled });
    } catch (error) {
      // A network timeout does not cancel a server-side operation. Reconcile
      // against GET status before deciding whether the action actually failed.
      actionError = error instanceof Error ? error.message : 'The action response was not received.';
    }

    try {
      if (!enabled) {
        const next = await refresh(false);
        const result = next?.[platform];
        setStatus(result?.state === 'STOPPED'
          ? 'Stopped ' + label + '. ' + other + ' was not changed.'
          : 'Stop request sent. Current state: ' + (result?.state || 'UNKNOWN') + '.');
        return;
      }

      setStatus(label + ' is starting. Waiting for the gateway-ready signal…');
      for (let attempt = 0; attempt < 75; attempt++) {
        await new Promise(resolve => window.setTimeout(resolve, 1000));
        const next = await refresh(false);
        const result = next?.[platform];
        if (!result) continue;
        if (result.state === 'RUNNING') {
          setStatus(result.healthy
            ? label + ' is online and healthy. ' + other + ' was not changed.'
            : label + ' process is running but health is not confirmed yet.');
          return;
        }
        if (result.state === 'FAILED') {
          setStatus(label + ' failed to start: ' + (result.lastError || 'No error details were returned.'));
          return;
        }
        if (result.desiredEnabled !== true && result.state !== 'STARTING') {
          setStatus(actionError || label + ' did not enter the starting state. Check the backend logs.');
          return;
        }
        setStatus(label + ' is ' + result.state.toLowerCase() + '… (' + (attempt + 1) + 's)');
      }
      setStatus(label + ' is still starting after 75 seconds. Its desired state remains ON; refresh status or check backend logs before retrying.');
    } catch (error) {
      setStatus((error instanceof Error ? error.message : 'Could not reconcile runtime status.') +
        ' The server may still be processing the request; refresh status before retrying.');
    } finally {
      setBusy(false);
    }
  };

  const discord = platforms?.discord;
  const messenger = platforms?.messenger;
  const discordState = discord?.state || 'UNKNOWN';
  const discordHealth = discordState === 'RUNNING'
    ? (discord?.healthy ? 'HEALTHY' : 'DEGRADED')
    : discordState;
  const messengerState = messenger?.state || 'UNKNOWN';
  const messengerHealth = messengerState === 'RUNNING'
    ? (messenger?.healthy ? 'HEALTHY' : 'DEGRADED')
    : messengerState;

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }}>
    <header className="ops-panel-head">
      <div><p>UNIFIED ECLIPSE</p><h3>Platform runtimes</h3></div>
      <Bot size={18} />
    </header>
    <p className="ops-copy">
      Messenger and Discord run as independently supervised platform runtimes under one ECLIPSE host. Starting or stopping either platform leaves the other platform and the dashboard running.
    </p>
    <div className="ops-status-row">
      <span><MessageCircle size={14} style={{ verticalAlign: 'middle', marginRight: 7 }} />Messenger</span>
      <b>{messengerHealth}</b>
    </div>
    <div className="ops-status-row">
      <span>Messenger desired state</span>
      <b>{messenger?.desiredEnabled ? 'ON' : 'OFF'}</b>
    </div>
    {messenger?.lastError && <p className="ops-copy" role="alert">Messenger issue: {messenger.lastError}</p>}
    {messenger?.note && <p className="ops-footnote">{messenger.note}</p>}
    <div className="ops-status-row">
      <span><Bot size={14} style={{ verticalAlign: 'middle', marginRight: 7 }} />Discord</span>
      <b>{discordHealth}</b>
    </div>
    <div className="ops-status-row">
      <span>Discord desired state</span>
      <b>{discord?.desiredEnabled ? 'ON' : 'OFF'}</b>
    </div>
    {discord?.lastError && <p className="ops-copy" role="alert">Discord issue: {discord.lastError}</p>}
    <div className="ops-button-row" style={{ marginTop: 12 }}>
      <button
        type="button"
        className="ops-button"
        onClick={() => void togglePlatform('messenger')}
        disabled={!authenticated || busy || !messenger?.can_toggle}
      >
        <Power size={14} />
        {busy ? 'Working…' : messenger?.desiredEnabled ? 'Turn Messenger OFF' : 'Turn Messenger ON'}
      </button>
      <button
        type="button"
        className="ops-button"
        onClick={() => void togglePlatform('discord')}
        disabled={!authenticated || busy || !discord?.can_toggle}
      >
        <Power size={14} />
        {busy ? 'Working…' : discord?.desiredEnabled ? 'Turn Discord OFF' : 'Turn Discord ON'}
      </button>
      <button type="button" className="ops-button ops-button-muted" onClick={() => void refresh()} disabled={!authenticated || busy}>
        <RefreshCw size={14} /> Refresh status
      </button>
    </div>
    <p className="ops-footnote" role="status" style={{ marginTop: 10 }}>
      <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />{status}
    </p>
    <p className="ops-footnote">Discord requires DISCORD_BOT_TOKEN in the backend environment. The dashboard never displays or stores that secret.</p>
  </section>;
}
