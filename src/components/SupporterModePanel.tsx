import { useEffect, useState } from 'react';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';

type Assignment = { thread_id: string; account_id: string };
type Config = { enabled: boolean; reaction: string; cooldown_seconds: number; assignments: Assignment[] };
type Group = { thread_id: string; name: string };
const API = String(import.meta.env.VITE_ECLIPSE_API_URL || '').replace(/\/$/, '');
const DEFAULT: Config = { enabled: false, reaction: '😂', cooldown_seconds: 30, assignments: [] };
const EMOJIS = ['😂','😆','🤣','😭','💀','❤️','🔥','👍','😮','😢','😡','🥹','🤡','🫶','✨'];

async function call(path: string, method = 'GET', body?: unknown) {
  if (!API) throw new Error('VITE_ECLIPSE_API_URL is not configured.');
  const response = await fetch(API + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-ECLIPSE-DASHBOARD-KEY': sessionStorage.getItem('eclipse_dashboard_key') || '' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.error || 'Supporter Mode request failed.'));
  return data;
}

export default function SupporterModePanel() {
  const [config, setConfig] = useState<Config>(DEFAULT);
  const [groups, setGroups] = useState<Group[]>([]);
  const [status, setStatus] = useState('Checking account capabilities…');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [settings, groupData] = await Promise.all([call('/api/dashboard/supporter-mode'), call('/api/dashboard/groups')]);
      const value = settings.config || DEFAULT;
      setConfig({ enabled: value.enabled === true, reaction: value.reaction || '😂', cooldown_seconds: Number(value.cooldown_seconds) || 30, assignments: Array.isArray(value.assignments) ? value.assignments : [] });
      const rows = Array.isArray(groupData.groups) ? groupData.groups : Array.isArray(groupData) ? groupData : [];
      setGroups(rows.map((g: Record<string, unknown>) => ({ thread_id: String(g.thread_id || g.threadID || ''), name: String(g.name || g.thread_name || g.thread_id || 'Unnamed group') })).filter((g: Group) => g.thread_id));
      setStatus(String(settings.account_capabilities?.message || 'Multi-account status unavailable.'));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load settings.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const save = async () => {
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await call('/api/dashboard/supporter-mode', 'PUT', { config });
      setConfig(result.config || config);
      setStatus(String(result.account_capabilities?.message || 'Settings saved.'));
      setNotice('Settings saved. Runtime reactions remain paused until independent account sessions are supported.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save settings.'); }
    finally { setSaving(false); }
  };
  const editAssignment = (index: number, field: keyof Assignment, value: string) => setConfig(old => ({ ...old, assignments: old.assignments.map((a, i) => i === index ? { ...a, [field]: value } : a) }));

  return <section className="deadpool-detail">
    <div className="deadpool-detail-head"><div><span>REACTION AUTOMATION</span><h2>Supporter Mode</h2></div></div>
    <p className="mb-4 text-sm leading-6 text-white/50">Only your messages can trigger this reaction. Bot roasts and other members are excluded. Assign one supporter account label per selected group.</p>
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-300/20 bg-amber-300/[.06] p-3">
      <AlertTriangle className="mt-0.5 shrink-0 text-amber-200" size={18}/><div><p className="text-xs font-semibold text-amber-100">Runtime safely paused</p><p className="mt-1 text-xs leading-5 text-white/50">{status}</p></div>
    </div>
    {error && <p role="alert" className="mb-3 text-xs text-red-200">{error}</p>}
    {notice && <p role="status" className="mb-3 text-xs text-emerald-200">{notice}</p>}
    {loading ? <p className="text-xs text-white/40">Loading settings…</p> : <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="rounded-xl border border-white/10 bg-white/[.025] p-3"><span className="block text-[10px] uppercase tracking-[.12em] text-white/40">Mode preference</span><span className="mt-2 flex items-center justify-between text-sm text-white/75">Save as enabled<input type="checkbox" checked={config.enabled} onChange={e => setConfig(old => ({ ...old, enabled: e.target.checked }))}/></span><span className="mt-1 block text-[10px] leading-4 text-white/35">Preference only; runtime stays disabled until account isolation is verified.</span></label>
        <label className="rounded-xl border border-white/10 bg-white/[.025] p-3"><span className="block text-[10px] uppercase tracking-[.12em] text-white/40">Custom reaction</span><div className="mt-2 flex gap-2"><select className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#171722] px-2 py-2 text-sm text-white" value={EMOJIS.includes(config.reaction) ? config.reaction : '😂'} onChange={e => setConfig(old => ({ ...old, reaction: e.target.value }))}>{EMOJIS.map(emoji => <option key={emoji} value={emoji}>{emoji}</option>)}</select><input aria-label="Cooldown seconds" type="number" min={5} max={3600} value={config.cooldown_seconds} onChange={e => setConfig(old => ({ ...old, cooldown_seconds: Math.min(3600, Math.max(5, Number(e.target.value) || 5)) }))} className="w-24 rounded-lg border border-white/10 bg-[#171722] px-2 py-2 text-sm text-white"/></div><span className="mt-1 block text-[10px] text-white/35">Cooldown seconds</span></label>
      </div>
      <div className="mt-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold text-white/80">Manual group assignments</h3><p className="mt-1 text-[10px] text-white/35">Account labels are saved only; independent login sessions are not yet wired.</p></div><button type="button" className="deadpool-button" onClick={() => setConfig(old => ({ ...old, assignments: [...old.assignments, { thread_id: '', account_id: '' }].slice(0,100) }))}><Plus size={14}/> ADD GROUP</button></div>
        {!config.assignments.length && <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-white/35">No group assignments yet.</div>}
        <div className="space-y-2">{config.assignments.map((a, i) => <div key={i} className="grid gap-2 rounded-xl border border-white/10 bg-white/[.02] p-3 md:grid-cols-[1.2fr_1fr_auto]">
          <label><span className="mb-1 block text-[9px] uppercase tracking-[.12em] text-white/35">Group chat</span><select className="w-full rounded-lg border border-white/10 bg-[#171722] px-2 py-2 text-xs text-white" value={a.thread_id} onChange={e => editAssignment(i,'thread_id',e.target.value)}><option value="">Choose group…</option>{groups.map(g => <option key={g.thread_id} value={g.thread_id}>{g.name} · {g.thread_id}</option>)}</select></label>
          <label><span className="mb-1 block text-[9px] uppercase tracking-[.12em] text-white/35">Supporter account label</span><input className="w-full rounded-lg border border-white/10 bg-[#171722] px-2 py-2 text-xs text-white" placeholder="e.g. Supporter 2" value={a.account_id} maxLength={120} onChange={e => editAssignment(i,'account_id',e.target.value)}/></label>
          <button type="button" aria-label="Remove assignment" className="self-end rounded-lg border border-white/10 p-2 text-white/50" onClick={() => setConfig(old => ({ ...old, assignments: old.assignments.filter((_,j) => j !== i) }))}><Trash2 size={15}/></button>
        </div>)}</div>
      </div>
      <div className="mt-5 flex justify-end"><button type="button" className="deadpool-button" disabled={saving} onClick={() => void save()}><Save size={15}/>{saving ? 'SAVING…' : 'SAVE SETTINGS'}</button></div>
    </>}
  </section>;
}
