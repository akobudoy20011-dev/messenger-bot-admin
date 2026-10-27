import { useEffect, useState } from 'react';
import { HeartHandshake, RefreshCw, Save, ShieldAlert } from 'lucide-react';
import SupportAccountsPanel from './SupportAccountsPanel';

type SupportSettings = {
  hevUserId: string;
  groups: string[];
  hypeLines: string[];
  reactionEmojis: string[];
  cooldownSeconds: number;
  maxMessagesPerHour: number;
  enabled: boolean;
};

const DEFAULTS: SupportSettings = {
  hevUserId: '',
  groups: [],
  hypeLines: ['GO HEV 🔥', 'LET HIM COOK 🗣️', 'HEV COOKING AGAIN 💀'],
  reactionEmojis: ['🔥', '💯'],
  cooldownSeconds: 30,
  maxMessagesPerHour: 12,
  enabled: false,
};

const API_URL = String(import.meta.env.VITE_SUPPORT_API_URL || '').replace(/\/$/, '');
const KEY_STORAGE = 'eclipse_support_admin_key';

async function supportApi(path: string, key: string, method = 'GET', body?: unknown) {
  if (!API_URL) throw new Error('VITE_SUPPORT_API_URL is not configured for the Support Bot service.');
  const response = await fetch(API_URL + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-SUPPORT-ADMIN-KEY': key },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || 'Support Bot API returned ' + response.status));
  return payload;
}

export default function SupportBotPanel() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY_STORAGE) || '');
  const [activePanel, setActivePanel] = useState<'settings' | 'accounts'>('settings');
  const [settings, setSettings] = useState<SupportSettings>(DEFAULTS);
  const [groupText, setGroupText] = useState('');
  const [hypeText, setHypeText] = useState(DEFAULTS.hypeLines.join('\n'));
  const [emojiText, setEmojiText] = useState(DEFAULTS.reactionEmojis.join(' '));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadSettings() {
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await supportApi('/v1/support-settings', key);
      const next = { ...DEFAULTS, ...(data.settings || {}) } as SupportSettings;
      setSettings(next);
      setGroupText(next.groups.join('\n'));
      setHypeText(next.hypeLines.join('\n'));
      setEmojiText(next.reactionEmojis.join(' '));
      sessionStorage.setItem(KEY_STORAGE, key);
      setNotice('Settings loaded from Support Bot service.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load settings.'); }
    finally { setBusy(false); }
  }

  async function saveSettings() {
    setBusy(true); setError(''); setNotice('');
    const next = {
      ...settings,
      groups: groupText.split(/\r?\n/).map((v) => v.trim()).filter(Boolean),
      hypeLines: hypeText.split(/\r?\n/).map((v) => v.trim()).filter(Boolean),
      reactionEmojis: emojiText.split(/[\s,]+/).map((v) => v.trim()).filter(Boolean),
    };
    try {
      const data = await supportApi('/v1/support-settings', key, 'PUT', { settings: next });
      const saved = { ...DEFAULTS, ...(data.settings || {}) } as SupportSettings;
      setSettings(saved); setGroupText(saved.groups.join('\n'));
      setHypeText(saved.hypeLines.join('\n')); setEmojiText(saved.reactionEmojis.join(' '));
      sessionStorage.setItem(KEY_STORAGE, key);
      setNotice('Support settings saved. Live reactions remain unavailable until the adapter is implemented and tested.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save settings.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (key) void loadSettings();
    // Load once on mount/key initialization; explicit refresh is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = <K extends keyof SupportSettings>(field: K, value: SupportSettings[K]) =>
    setSettings((previous) => ({ ...previous, [field]: value }));

  return <section className="space-y-4">
    <div className="command-surface">
      <div className="mb-4 flex items-start gap-3">
        <span className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-emerald-200"><HeartHandshake size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[9px] uppercase tracking-[.22em] text-white/35">isolated support runtime</p>
          <h2 className="mt-1 text-lg font-semibold text-white/85">Support Bot</h2>
          <p className="mt-1 text-xs leading-5 text-white/45">Configure how a separate account supports Hev. This page does not modify the main Trashtalker bot.</p>
        </div>
        <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-2.5 py-1 text-[9px] tracking-wider text-amber-200">ADAPTER NOT LIVE</span>
      </div>
      <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/45">Support service admin key</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="password" value={key} onChange={(e) => { setKey(e.target.value); sessionStorage.setItem(KEY_STORAGE, e.target.value); }} autoComplete="off" placeholder="Enter SUPPORT_ADMIN_API_KEY" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30" />
        <button onClick={() => void loadSettings()} disabled={busy || !key.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-xs text-white/70 disabled:opacity-40"><RefreshCw size={14}/> Load settings</button>
      </div>
      <p className="mt-2 text-[10px] text-white/30">The key is kept in this browser session only. The service URL is supplied by VITE_SUPPORT_API_URL.</p>
    </div>

    {error && <div role="alert" className="rounded-xl border border-red-300/20 bg-red-300/5 p-3 text-xs text-red-200">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-white/10 bg-white/[.03] p-3 text-xs text-white/65">{notice}</div>}

    <div className="command-surface grid grid-cols-2 gap-2">
      <button onClick={() => setActivePanel('settings')} className={activePanel === 'settings' ? 'rounded-xl border border-rose-300/25 bg-rose-300/10 px-3 py-2.5 text-xs text-white' : 'rounded-xl border border-white/10 px-3 py-2.5 text-xs text-white/55'}>Support Settings</button>
      <button onClick={() => setActivePanel('accounts')} className={activePanel === 'accounts' ? 'rounded-xl border border-rose-300/25 bg-rose-300/10 px-3 py-2.5 text-xs text-white' : 'rounded-xl border border-white/10 px-3 py-2.5 text-xs text-white/55'}>Support Accounts</button>
    </div>
    {activePanel === 'accounts' && <SupportAccountsPanel />}
    {activePanel === 'settings' && <>
    <div className="command-surface">
      <div className="mb-4 flex items-center gap-2"><HeartHandshake size={16} className="text-white/45"/><h3 className="text-sm text-white/80">Target and group access</h3></div>
      <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/45">Hev Facebook user ID</label>
      <input value={settings.hevUserId} onChange={(e) => update('hevUserId', e.target.value)} placeholder="Enter Hev's numeric user ID" className="mb-4 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"/>
      <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/45">Allowed group thread IDs (one per line)</label>
      <textarea value={groupText} onChange={(e) => setGroupText(e.target.value)} rows={4} placeholder="Paste only the group thread IDs where support is allowed" className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"/>
      <p className="mt-2 text-[10px] text-white/30">Only these groups are allowed. Empty group list prevents support from being enabled.</p>
    </div>

    <div className="grid gap-4 xl:grid-cols-2">
      <div className="command-surface">
        <h3 className="mb-3 text-sm text-white/80">Hype messages</h3>
        <textarea value={hypeText} onChange={(e) => setHypeText(e.target.value)} rows={5} className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"/>
        <p className="mt-2 text-[10px] text-white/30">One message per line; the future adapter will choose from these lines.</p>
      </div>
      <div className="command-surface">
        <h3 className="mb-3 text-sm text-white/80">Reaction and rate limits</h3>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/45">Reaction emojis (space or comma separated)</label>
        <input value={emojiText} onChange={(e) => setEmojiText(e.target.value)} className="mb-4 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"/>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/45">Cooldown between support actions (seconds)</label>
        <input type="number" min={5} max={3600} value={settings.cooldownSeconds} onChange={(e) => update('cooldownSeconds', Number(e.target.value))} className="mb-4 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"/>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-white/45">Maximum hype messages per hour</label>
        <input type="number" min={1} max={120} value={settings.maxMessagesPerHour} onChange={(e) => update('maxMessagesPerHour', Number(e.target.value))} className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"/>
      </div>
    </div>

    <div className="command-surface flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2"><ShieldAlert size={17} className="mt-0.5 text-amber-200/70"/><div><p className="text-sm text-white/75">Support behavior</p><p className="mt-1 text-[10px] leading-5 text-white/35">Enable only after the adapter is reviewed and tested with a separate account. Saving this toggle does not start a worker.</p></div></div>
      <label className="flex items-center gap-2 text-xs text-white/70"><input type="checkbox" checked={settings.enabled} onChange={(e) => update('enabled', e.target.checked)} /> Configuration enabled</label>
    </div>
    <div className="flex justify-end"><button onClick={() => void saveSettings()} disabled={busy || !key.trim()} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black disabled:opacity-40"><Save size={15}/>{busy ? 'Working…' : 'Save support settings'}</button></div>
    </>}
  </section>;
}
