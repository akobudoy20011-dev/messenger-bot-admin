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

  const refresh = useCallback(async () => {
    if (!authenticated) {
      setStatus('Owner authentication is required to manage platform runtimes.');
      return;
    }
    try {
      const payload = await request('/api/dashboard/platform-runtime');
      setPlatforms(payload.platforms || null);
      setStatus('Runtime status refreshed.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load platform runtime status.');
    }
  }, [authenticated, request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggleDiscord = async () => {
    if (!authenticated || busy || !platforms?.discord?.can_toggle) return;
    const enabled = platforms.discord.desiredEnabled !== true;
    const action = enabled ? 'start' : 'stop';
    if (!window.confirm('Are you sure you want to ' + action + ' only the Discord runtime? Messenger will remain untouched.')) return;
    setBusy(true);
    setStatus(enabled ? 'Starting Discord runtime…' : 'Stopping Discord runtime…');
    try {
      const payload = await request('/api/dashboard/platform-runtime/discord', 'POST', { enabled });
      setPlatforms(previous => previous
        ? { ...previous, discord: { ...previous.discord, ...payload.platform } }
        : previous);
      await refresh();
      setStatus(enabled ? 'Discord runtime start requested.' : 'Discord runtime stopped. Messenger was not changed.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not change Discord runtime state.');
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

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }}>
    <header className="ops-panel-head">
      <div><p>UNIFIED ECLIPSE</p><h3>Platform runtimes</h3></div>
      <Bot size={18} />
    </header>
    <p className="ops-copy">
      Messenger and Discord are separate platform processes under one ECLIPSE host. Discord can be started or stopped without disconnecting Messenger.
      Messenger's full lifecycle extraction is still being verified, so its independent OFF control is intentionally unavailable.
    </p>
    <div className="ops-status-row">
      <span><MessageCircle size={14} style={{ verticalAlign: 'middle', marginRight: 7 }} />Messenger</span>
      <b>{messenger?.state || 'UNKNOWN'} · {messenger?.can_toggle ? 'CONTROL AVAILABLE' : 'LEGACY MANAGED'}</b>
    </div>
    <div className="ops-status-row">
      <span><Bot size={14} style={{ verticalAlign: 'middle', marginRight: 7 }} />Discord</span>
      <b>{discordHealth}</b>
    </div>
    <div className="ops-status-row">
      <span>Desired state</span>
      <b>{discord?.desiredEnabled ? 'ON' : 'OFF'}</b>
    </div>
    {discord?.lastError && <p className="ops-copy" role="alert">Discord issue: {discord.lastError}</p>}
    {messenger?.note && <p className="ops-footnote">{messenger.note}</p>}
    <div className="ops-button-row" style={{ marginTop: 12 }}>
      <button
        type="button"
        className="ops-button"
        onClick={() => void toggleDiscord()}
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
