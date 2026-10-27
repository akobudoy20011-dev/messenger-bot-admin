import { useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';

type Account = { id: string; label: string; enabled: boolean; groups: string[] };
type Worker = { accountId: string; pid: number | null };
const API_URL = String(import.meta.env.VITE_SUPPORT_API_URL || '').replace(/\/$/, '');
const KEY_STORAGE = 'eclipse_support_admin_key';
const inputClass = 'w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30';

async function api(path: string, method = 'GET', body?: unknown) {
  if (!API_URL) throw new Error('VITE_SUPPORT_API_URL is not configured.');
  const key = sessionStorage.getItem(KEY_STORAGE) || '';
  if (!key) throw new Error('Enter the Support service admin key in Support Settings first.');
  const response = await fetch(API_URL + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-SUPPORT-ADMIN-KEY': key },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.error || 'Support API request failed.'));
  return data;
}

export default function SupportAccountsPanel() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [id, setId] = useState('');
  const [label, setLabel] = useState('');
  const [groups, setGroups] = useState('');
  const [session, setSession] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    setBusy(true); setError('');
    try {
      const data = await api('/v1/accounts');
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      setWorkers(Array.isArray(data.workers) ? data.workers : []);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load accounts.'); }
    finally { setBusy(false); }
  }
  async function add() {
    setBusy(true); setError(''); setMessage('');
    try {
      let parsed: unknown;
      try { parsed = JSON.parse(session); } catch { throw new Error('Session must be valid JSON appState array.'); }
      if (!Array.isArray(parsed)) throw new Error('Paste the Facebook appState/session JSON array, not a raw cookie header.');
      await api('/v1/accounts', 'POST', {
        id: id.trim(), label: label.trim() || id.trim(),
        groups: groups.split(/\r?\n/).map(v => v.trim()).filter(Boolean),
        appState: parsed, enabled: false,
      });
      setId(''); setLabel(''); setGroups(''); setSession('');
      setMessage('Account saved encrypted. Worker remains stopped until runtime is configured and verified.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not add account.'); }
    finally { setBusy(false); }
  }
  async function toggle(account: Account) {
    setBusy(true); setError(''); setMessage('');
    try { await api('/v1/accounts/' + encodeURIComponent(account.id), 'PUT', { enabled: !account.enabled }); await refresh(); setMessage('Account eligibility updated. This does not start a Messenger worker.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update account.'); }
    finally { setBusy(false); }
  }
  async function remove(account: Account) {
    if (!window.confirm('Remove this account and its encrypted session?')) return;
    setBusy(true); setError(''); setMessage('');
    try { await api('/v1/accounts/' + encodeURIComponent(account.id), 'DELETE'); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not remove account.'); }
    finally { setBusy(false); }
  }

  const workerStatus = (accountId: string) => {
    const worker = workers.find((item) => item.accountId === accountId);
    return worker ? `Worker running · PID ${worker.pid ?? 'unknown'}` : 'Worker stopped';
  };

  return <div className="space-y-4">
    <div className="command-surface">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div><h3 className="text-sm text-white/80">Support Accounts</h3><p className="mt-1 text-[10px] text-white/35">Separate accounts and encrypted session data. Enabling an account does not start its worker.</p></div>
        <button onClick={() => void refresh()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70"><RefreshCw size={14}/> Refresh</button>
      </div>
      <div className="space-y-3">
        <input className={inputClass} value={id} onChange={e => setId(e.target.value)} placeholder="Account ID (e.g. support-1)" autoComplete="off"/>
        <input className={inputClass} value={label} onChange={e => setLabel(e.target.value)} placeholder="Display name (optional)" autoComplete="off"/>
        <textarea className={inputClass} rows={2} value={groups} onChange={e => setGroups(e.target.value)} placeholder="Allowed group thread IDs (one per line)"/>
        <textarea className={inputClass} rows={4} value={session} onChange={e => setSession(e.target.value)} placeholder="Paste session appState JSON array here" autoComplete="off" spellCheck={false}/>
        <p className="text-[10px] leading-4 text-white/35">Paste appState/session JSON only. Do not paste it into chat. Raw cookie-header text is not supported. Saving does not log in or start the account.</p>
        <button onClick={() => void add()} disabled={busy || !id.trim() || !session.trim()} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black disabled:opacity-40"><Plus size={14}/>{busy ? 'Working…' : 'Add account'}</button>
      </div>
    </div>
    {error && <div role="alert" className="rounded-xl border border-red-300/20 p-3 text-xs text-red-200">{error}</div>}
    {message && <div role="status" className="rounded-xl border border-white/10 p-3 text-xs text-white/65">{message}</div>}
    <div className="command-surface">
      <div className="mb-3 flex items-center justify-between"><h3 className="text-sm text-white/80">Saved accounts</h3><span className="text-[10px] text-white/35">{accounts.length} total</span></div>
      {!accounts.length ? <p className="text-xs text-white/35">No accounts loaded yet. Tap Refresh.</p> : <div className="space-y-2">
        {accounts.map(account => <div key={account.id} className="flex items-center gap-3 rounded-xl border border-white/10 p-3">
          <div className="min-w-0 flex-1"><p className="truncate text-sm text-white/80">{account.label}</p><p className="truncate text-[10px] text-white/35">{account.id} · {account.groups.length} groups</p><p className="mt-1 text-[10px] text-white/45">{workerStatus(account.id)}</p><p className="text-[10px] text-white/30">Worker status is not proof of a successful Messenger login.</p></div>
          <button onClick={() => void toggle(account)} disabled={busy} className="rounded-lg border border-white/10 px-2.5 py-2 text-[10px] text-white/70">{account.enabled ? 'Allowed' : 'Disabled'}</button>
          <button onClick={() => void remove(account)} disabled={busy} aria-label={'Remove ' + account.label} className="rounded-lg border border-red-300/15 p-2 text-red-200/70"><Trash2 size={14}/></button>
        </div>)}
      </div>}
    </div>
  </div>;
}
