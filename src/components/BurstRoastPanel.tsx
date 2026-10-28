import { useEffect, useState } from 'react';
import { Clock3, Save, Zap } from 'lucide-react';

type Settings = { messages_per_burst: number; delay_seconds: number; cooldown_seconds: number };
type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  recordAudit: (message: string) => void;
};
const defaults: Settings = { messages_per_burst: 5, delay_seconds: 3, cooldown_seconds: 60 };

export default function BurstRoastPanel({ request, recordAudit }: Props) {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [status, setStatus] = useState('Loading saved Burst & Roast settings…');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void request('/api/dashboard/burst-roast/settings').then(payload => {
      if (cancelled) return;
      const value = payload.settings || {};
      setSettings({
        messages_per_burst: Number(value.messages_per_burst) || defaults.messages_per_burst,
        delay_seconds: Number(value.delay_seconds) || defaults.delay_seconds,
        cooldown_seconds: Number(value.cooldown_seconds) || defaults.cooldown_seconds,
      });
      setStatus('Loaded saved settings from the bot database.');
    }).catch(error => {
      if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load settings.');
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

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }}>
    <header className="ops-panel-head"><div><p>BURST & ROAST</p><h3>Burst settings</h3></div><Zap size={18}/></header>
    <p className="ops-copy">Tune the burst size, spacing, and cooldown. Changes are saved on the bot database.</p>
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
    <div className="ops-button-row"><button type="button" className="ops-button" onClick={() => void save()} disabled={busy}><Save size={14}/>{busy ? 'Saving…' : 'Save Burst settings'}</button><button type="button" className="ops-button ops-button-muted" onClick={() => setSettings(defaults)} disabled={busy}><Clock3 size={14}/> Reset editor to defaults</button></div>
    <p className="ops-footnote" role="status">{status}</p>
  </section>;
}
