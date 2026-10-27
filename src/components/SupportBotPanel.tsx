import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, CircleHelp, Cloud, FileJson, Headset, LoaderCircle, Plus, RefreshCw, Save, ShieldCheck, Trash2, Users, X, Zap } from 'lucide-react';

type Account = { id: string; label: string; enabled: boolean; groups: string[] };
type GroupOption = { id: string; name: string; participantCount: number };
type Worker = { accountId: string; pid: number | null; startedAt: string };
type Settings = { hevUserId: string; hypeLines: string[]; reactionEmojis: string[]; cooldownSeconds: number; maxMessagesPerHour: number; enabled: boolean };
const defaults: Settings = { hevUserId: '', hypeLines: ['GO HEV 🔥', 'LET HIM COOK 🗣️', 'HEV COOKING AGAIN 💀'], reactionEmojis: ['🔥', '💯'], cooldownSeconds: 30, maxMessagesPerHour: 12, enabled: false };
const urlKey = 'support_bot_api_url', keyKey = 'support_bot_admin_key';

export default function SupportBotPanel() {
  const [url, setUrl] = useState(() => sessionStorage.getItem(urlKey) || '');
  const [key, setKey] = useState(() => sessionStorage.getItem(keyKey) || '');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [settings, setSettings] = useState<Settings>(defaults);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [id, setId] = useState('');
  const [label, setLabel] = useState('');
  const [appState, setAppState] = useState('');
  const [fileName, setFileName] = useState('');
  const [groupOptions, setGroupOptions] = useState<Record<string, GroupOption[]>>({});
  const [loadingGroups, setLoadingGroups] = useState('');
  const [tab, setTab] = useState<'overview'|'accounts'|'behavior'|'service'>('overview');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const api = useCallback(async (path: string, method = 'GET', body?: unknown, auth = true) => {
    const base = url.trim().replace(/\/$/, '');
    if (!base) throw new Error('Enter your Support Bot service URL first.');
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth ? { 'X-SUPPORT-ADMIN-KEY': key } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(data.error || 'Support service returned ' + response.status));
    return data;
  }, [url, key]);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const h = await api('/health', 'GET', undefined, false);
      const [a, s] = await Promise.all([api('/v1/accounts'), api('/v1/support-settings')]);
      setHealth(h);
      setAccounts(Array.isArray(a.accounts) ? a.accounts : []);
      setWorkers(Array.isArray(a.workers) ? a.workers : []);
      setSettings({ ...defaults, ...(s.settings || {}) });
      sessionStorage.setItem(urlKey, url.trim().replace(/\/$/, ''));
      sessionStorage.setItem(keyKey, key);
    } catch (e) {
      setHealth(null);
      setError(e instanceof Error ? e.message : 'Could not connect to Support Bot.');
    }
  }, [api, url, key]);

  useEffect(() => { if (url && key) void refresh(); }, []);

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try { await fn(); await refresh(); setNotice(success); }
    catch (e) { setError(e instanceof Error ? e.message : 'Action failed.'); }
    finally { setBusy(false); }
  };

  const add = () => run(async () => {
    let parsed: unknown;
    try { parsed = JSON.parse(appState); }
    catch { throw new Error('Choose a valid Facebook appState JSON file or paste its JSON contents.'); }
    if (!Array.isArray(parsed) || !parsed.length) throw new Error('The JSON must contain a non-empty appState array.');
    await api('/v1/accounts', 'POST', {
      id: id.trim(),
      label: label.trim() || id.trim(),
      groups: [],
      enabled: false,
      appState: parsed,
    });
    setId('');
    setLabel('');
    setAppState('');
    setFileName('');
    setTab('accounts');
  }, 'Account added safely. It remains disabled until you enable it.');

  const save = () => run(() => api('/v1/support-settings', 'PUT', { settings }), 'Behavior settings saved.');
  const update = (a: Account, patch: Partial<Account>) => run(
    () => api('/v1/accounts/' + encodeURIComponent(a.id), 'PUT', patch),
    'Account settings saved.',
  );
  const worker = (a: Account, action: 'start' | 'stop') => run(
    () => api('/v1/workers/' + encodeURIComponent(a.id), action === 'start' ? 'POST' : 'DELETE'),
    action === 'start' ? 'Start requested.' : 'Stop requested.',
  );

  const loadGroups = async (account: Account) => {
    setLoadingGroups(account.id);
    setError('');
    setNotice('');
    try {
      const data = await api('/v1/accounts/' + encodeURIComponent(account.id) + '/groups');
      const found = Array.isArray(data.groups) ? data.groups as GroupOption[] : [];
      setGroupOptions(current => ({ ...current, [account.id]: found }));
      setNotice(found.length ? 'Loaded ' + found.length + ' group chats for ' + account.label + '.' : 'No group chats were returned for ' + account.label + '.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load group chats.');
    } finally { setLoadingGroups(''); }
  };

  const toggleGroup = (account: Account, groupId: string) => {
    const selected = new Set(account.groups || []);
    if (selected.has(groupId)) selected.delete(groupId);
    else selected.add(groupId);
    void update(account, { groups: [...selected] });
  };

  const field = 'mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white placeholder:text-white/25 outline-none transition focus:border-cyan-200/40 focus:ring-2 focus:ring-cyan-200/10';
  const button = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.06] px-3 py-2.5 text-xs font-medium text-white/80 transition hover:bg-white/[.11] disabled:cursor-not-allowed disabled:opacity-40';
  const primary = 'inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-100/20 bg-cyan-100/10 px-3 py-2.5 text-xs font-semibold text-cyan-50 transition hover:bg-cyan-100/15 disabled:cursor-not-allowed disabled:opacity-40';
  const card = 'rounded-2xl border border-white/[.09] bg-white/[.035] p-4 sm:p-5';

  return <section className="space-y-4" aria-label="Support Bot control panel">
    <div className={card + ' bg-gradient-to-br from-cyan-100/[.06] to-transparent'}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-100/15 bg-cyan-100/[.08] text-cyan-50"><Headset size={21}/></span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-cyan-100/55">Separate service</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">Support Bot</h2>
            <p className="mt-1 max-w-xl text-xs leading-5 text-white/45">Manage support accounts and choose which group chats each account can handle. Your main bot stays separate.</p>
          </div>
        </div>
        <span className={'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-semibold ' + (health ? 'border-emerald-200/15 bg-emerald-200/[.06] text-emerald-100/80' : 'border-white/10 bg-white/[.04] text-white/45')}>
          <span className={'h-1.5 w-1.5 rounded-full ' + (health ? 'bg-emerald-300' : 'bg-white/30')}/>{health ? 'Connected' : 'Not connected'}
        </span>
      </div>
      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className="block text-xs font-medium text-white/60">Service URL
          <input className={field} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-support-service.onrender.com" inputMode="url" autoCapitalize="none" />
        </label>
        <label className="block text-xs font-medium text-white/60">Admin key
          <input className={field} type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} placeholder="Paste your Support Bot key" autoCapitalize="none" />
        </label>
        <button className={primary + ' self-end'} onClick={() => void refresh()} disabled={busy}><RefreshCw size={14}/> Connect</button>
      </div>
      <p className="mt-3 flex items-start gap-2 text-[10px] leading-4 text-white/35"><ShieldCheck size={13} className="mt-0.5 shrink-0"/>The URL and key stay in this browser session. Use HTTPS and never share Facebook session JSON.</p>
    </div>

    <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Support Bot sections">
      {([
        ['overview', 'Overview'],
        ['accounts', 'Accounts & groups'],
        ['behavior', 'Behavior'],
        ['service', 'Service settings'],
      ] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setTab(value)} className={'shrink-0 rounded-xl border px-3 py-2.5 text-xs font-medium transition ' + (tab === value ? 'border-cyan-100/20 bg-cyan-100/[.09] text-cyan-50' : 'border-white/[.08] bg-white/[.025] text-white/50 hover:bg-white/[.06]')}>{label}</button>)}
    </nav>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-300/20 bg-red-300/[.04] p-3 text-xs leading-5 text-red-100"><X size={15} className="mt-0.5 shrink-0"/><span>{error}</span></div>}
    {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] p-3 text-xs leading-5 text-emerald-100"><Check size={15} className="mt-0.5 shrink-0"/><span>{notice}</span></div>}

    {tab === 'overview' && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        { label: 'Accounts', value: accounts.length, icon: Users },
        { label: 'Enabled accounts', value: accounts.filter(a => a.enabled).length, icon: Check },
        { label: 'Running workers', value: workers.length, icon: Zap },
        { label: 'Runtime', value: health?.runtimeEnabled === true ? 'On' : 'Off', icon: Cloud },
      ].map(item => <div className={card} key={item.label}><div className="flex items-center justify-between gap-2"><p className="text-xs text-white/45">{item.label}</p><item.icon size={15} className="text-white/30"/></div><p className="mt-4 text-2xl font-semibold tracking-tight text-white">{item.value}</p></div>)}
      <div className={card + ' sm:col-span-2 xl:col-span-4'}>
        <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-white/85">Active workers</h3><p className="mt-1 text-xs text-white/35">One worker runs per enabled account.</p></div><button className={button} onClick={() => void refresh()} disabled={busy}><RefreshCw size={13}/> Refresh</button></div>
        {workers.length ? <div className="mt-3 divide-y divide-white/[.06]">{workers.map(w => <div key={w.accountId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"><span className="text-white/75">{accounts.find(a => a.id === w.accountId)?.label || w.accountId}</span><span className="text-white/35">{w.pid ? 'PID ' + w.pid : 'Starting'} · {w.startedAt ? new Date(w.startedAt).toLocaleString() : 'starting'}</span></div>)}</div> : <p className="mt-4 rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-white/35">No workers are running.</p>}
      </div>
    </div>}

    {tab === 'accounts' && <div className="grid items-start gap-4 xl:grid-cols-[minmax(280px,.8fr)_minmax(0,1.2fr)]">
      <form className={card + ' space-y-4'} onSubmit={e => { e.preventDefault(); void add(); }}>
        <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-cyan-100/50">New account</p><h3 className="mt-1 text-base font-semibold text-white">Add Facebook account</h3><p className="mt-1 text-xs leading-5 text-white/40">Upload the account's appState JSON file. The service encrypts it before saving.</p></div>
        <label className="block text-xs font-medium text-white/60">Account ID
          <input required pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}" className={field} value={id} onChange={e => setId(e.target.value)} placeholder="support-account-1" autoCapitalize="none"/>
        </label>
        <label className="block text-xs font-medium text-white/60">Display name <span className="font-normal text-white/30">(optional)</span>
          <input className={field} value={label} onChange={e => setLabel(e.target.value)} placeholder="Support account 1"/>
        </label>
        <label className="block cursor-pointer rounded-xl border border-dashed border-cyan-100/20 bg-cyan-100/[.025] p-4 transition hover:bg-cyan-100/[.05]">
          <span className="flex items-center gap-2 text-xs font-medium text-cyan-50"><FileJson size={16}/> Choose Facebook JSON file</span>
          <span className="mt-1 block text-[10px] leading-4 text-white/35">Select the appState JSON file from Files on your iPhone.</span>
          <input className="mt-3 block w-full text-xs text-white/55 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-xs file:text-white/80" type="file" accept=".json,application/json,text/json" onChange={async e => {
            const file = e.target.files?.[0];
            if (!file) return;
            try { setAppState(await file.text()); setFileName(file.name); setError(''); }
            catch { setError('Could not read that file. Try selecting the JSON file again.'); }
          }}/>
          {fileName && <span className="mt-2 block truncate text-[10px] text-emerald-100/75">{fileName} selected</span>}
        </label>
        <details className="rounded-xl border border-white/[.07] px-3 py-2.5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs text-white/50">Or paste JSON text <ChevronDown size={13}/></summary>
          <textarea rows={5} className={field + ' mt-3 font-mono text-[11px]'} value={appState} onChange={e => { setAppState(e.target.value); setFileName(''); }} placeholder={'Paste the full appState JSON array here'} spellCheck={false}/>
        </details>
        <button className={primary + ' w-full'} disabled={busy || !key || !id.trim() || !appState.trim()}><Plus size={14}/> Add account</button>
        <p className="flex items-start gap-2 text-[10px] leading-4 text-white/35"><ShieldCheck size={13} className="mt-0.5 shrink-0"/>New accounts are saved disabled. Load their group chats and choose which ones to enable before starting them.</p>
      </form>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-base font-semibold text-white">Your accounts</h3><p className="mt-1 text-xs text-white/40">{accounts.length} configured · {accounts.filter(a => a.enabled).length} enabled</p></div><button className={button} onClick={() => void refresh()} disabled={busy}><RefreshCw size={13}/> Refresh</button></div>
        {!accounts.length ? <div className="mt-4 rounded-xl border border-dashed border-white/10 p-8 text-center"><Users size={22} className="mx-auto text-white/25"/><p className="mt-3 text-sm text-white/65">No accounts yet</p><p className="mt-1 text-xs text-white/35">Add a Facebook account to start setting up your support pool.</p></div> : <div className="mt-4 space-y-3">{accounts.map(a => {
          const running = workers.some(w => w.accountId === a.id);
          const listedGroups = groupOptions[a.id];
          const selected = new Set(a.groups || []);
          return <article key={a.id} className="rounded-xl border border-white/[.08] bg-black/10 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><p className="break-words text-sm font-semibold text-white/90">{a.label}</p><p className="mt-1 break-all text-[10px] text-white/35">{a.id}</p><div className="mt-2 flex flex-wrap gap-1.5"><span className={'rounded-full px-2 py-1 text-[9px] font-semibold ' + (running ? 'bg-cyan-100/10 text-cyan-50' : a.enabled ? 'bg-emerald-100/[.08] text-emerald-100/75' : 'bg-white/[.06] text-white/45')}>{running ? 'Running' : a.enabled ? 'Enabled' : 'Disabled'}</span><span className="rounded-full bg-white/[.05] px-2 py-1 text-[9px] text-white/45">{a.groups.length} group chats enabled</span></div></div>
              <button className={button} disabled={busy || running} onClick={() => void update(a, { enabled: !a.enabled })}>{a.enabled ? 'Disable account' : 'Enable account'}</button>
            </div>
            <div className="mt-4 border-t border-white/[.06] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-medium text-white/75">Group chats</p><p className="mt-1 text-[10px] text-white/35">Choose which chats this account is allowed to handle.</p></div><button className={button} disabled={busy || loadingGroups === a.id || running} onClick={() => void loadGroups(a)}>{loadingGroups === a.id ? <LoaderCircle size={13} className="animate-spin"/> : <RefreshCw size={13}/>} {loadingGroups === a.id ? 'Loading…' : listedGroups ? 'Reload groups' : 'Load groups'}</button></div>
              {listedGroups && <div className="mt-3 space-y-1.5">{listedGroups.length ? listedGroups.map(g => <label key={g.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-white/[.05] px-3 py-2.5 transition hover:bg-white/[.03]"><input type="checkbox" className="h-4 w-4 accent-cyan-200" checked={selected.has(g.id)} disabled={busy || running} onChange={() => toggleGroup(a, g.id)}/><span className="min-w-0 flex-1"><span className="block break-words text-xs text-white/80">{g.name || 'Unnamed group'}</span><span className="mt-0.5 block text-[10px] text-white/30">{g.participantCount ? g.participantCount + ' members' : 'Group chat'} · ID {g.id}</span></span></label>) : <p className="rounded-lg bg-white/[.025] p-3 text-xs text-white/40">No group chats found for this account.</p>}</div>}
              {!listedGroups && <p className="mt-3 flex items-start gap-2 text-[10px] leading-4 text-white/35"><CircleHelp size={13} className="mt-0.5 shrink-0"/>Load groups to see this account's actual Messenger conversations. This uses the selected support account's own session, not the main bot's session.</p>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[.06] pt-3">
              <button className={primary} disabled={busy || running || !a.enabled || !a.groups.length} onClick={() => void worker(a, 'start')}><Zap size={13}/> Start worker</button>
              <button className={button} disabled={busy || !running} onClick={() => void worker(a, 'stop')}>Stop worker</button>
              <button className={button + ' ml-auto'} disabled={busy || running} onClick={() => { if (window.confirm('Delete ' + a.label + ' and its encrypted session?')) void run(() => api('/v1/accounts/' + encodeURIComponent(a.id), 'DELETE'), 'Account and encrypted session deleted.'); }}><Trash2 size={13}/> Delete</button>
            </div>
          </article>;
        })}</div>}
      </div>
    </div>}

    {tab === 'behavior' && <div className={card + ' space-y-4'}>
      <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-cyan-100/50">Response rules</p><h3 className="mt-1 text-base font-semibold text-white">How Support Bot responds</h3><p className="mt-1 text-xs leading-5 text-white/40">These settings apply to support accounts. Group access is controlled separately on each account.</p></div>
      <label className="block text-xs font-medium text-white/60">Target Facebook user ID<input className={field} value={settings.hevUserId} onChange={e => setSettings(s => ({ ...s, hevUserId: e.target.value }))} placeholder="User ID the bot should respond to"/></label>
      <label className="block text-xs font-medium text-white/60">Response messages<textarea rows={4} className={field} value={settings.hypeLines.join('\n')} onChange={e => setSettings(s => ({ ...s, hypeLines: e.target.value.split('\n').map(x => x.trim()).filter(Boolean) }))} placeholder="One message per line"/></label>
      <label className="block text-xs font-medium text-white/60">Reaction emojis<input className={field} value={settings.reactionEmojis.join(' ')} onChange={e => setSettings(s => ({ ...s, reactionEmojis: e.target.value.split(/\s+/).filter(Boolean) }))} placeholder="🔥 💯"/></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-medium text-white/60">Cooldown (seconds)<input type="number" min={5} max={3600} className={field} value={settings.cooldownSeconds} onChange={e => setSettings(s => ({ ...s, cooldownSeconds: Number(e.target.value) }))}/></label><label className="block text-xs font-medium text-white/60">Message limit per hour<input type="number" min={1} max={120} className={field} value={settings.maxMessagesPerHour} onChange={e => setSettings(s => ({ ...s, maxMessagesPerHour: Number(e.target.value) }))}/></label></div>
      <label className="flex items-start gap-3 rounded-xl border border-white/[.07] p-3"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-cyan-200" checked={settings.enabled} onChange={e => setSettings(s => ({ ...s, enabled: e.target.checked }))}/><span><span className="block text-xs font-medium text-white/80">Enable support behavior</span><span className="mt-1 block text-[10px] leading-4 text-white/35">This controls message handling. The server's runtime safety switch remains separate.</span></span></label>
      <button className={primary} disabled={busy || !key} onClick={() => void save()}><Save size={14}/> Save behavior</button>
    </div>}

    {tab === 'service' && <div className={card + ' space-y-4'}>
      <div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-cyan-100/50">Connection & safety</p><h3 className="mt-1 text-base font-semibold text-white">Service settings</h3><p className="mt-1 text-xs leading-5 text-white/40">The Support Bot runs independently. It never reuses the main bot's API key or session.</p></div>
      <div className="grid gap-2 sm:grid-cols-2">{Object.entries(health || {}).map(([k, v]) => <div key={k} className="rounded-xl bg-black/20 p-3"><p className="text-[9px] uppercase tracking-wide text-white/35">{k.replace(/([A-Z])/g, ' $1')}</p><p className="mt-1 break-words text-xs text-white/75">{String(v)}</p></div>)}</div>
      <div className="rounded-xl border border-white/[.07] p-3 text-xs leading-5 text-white/45">Session JSON is encrypted by the backend. Keep the admin key in a private environment variable and do not share session exports.</div>
      <button className={button} disabled={busy} onClick={() => { sessionStorage.removeItem(urlKey); sessionStorage.removeItem(keyKey); setUrl(''); setKey(''); setAccounts([]); setWorkers([]); setGroupOptions({}); setHealth(null); setNotice('Connection details cleared from this browser session.'); }}><X size={13}/> Disconnect</button>
    </div>}
  </section>;
}
