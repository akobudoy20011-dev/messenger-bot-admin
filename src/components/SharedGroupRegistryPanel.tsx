import { useCallback, useEffect, useState } from 'react';

type SharedGroup = {
  thread_id: string;
  thread_name: string;
  eligible: boolean;
  support_enabled: boolean;
  source?: string;
};

const API_URL = String(import.meta.env.VITE_SUPPORT_API_URL || '').replace(/\/+$/, '');
const KEY_STORAGE = 'support_registry_admin_key';

async function request<T>(path: string, key: string, method = 'GET', body?: unknown): Promise<T> {
  if (!API_URL) throw new Error('VITE_SUPPORT_API_URL is not configured.');
  const response = await fetch(API_URL + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-SUPPORT-ADMIN-KEY': key },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(payload.error || 'Support Bot API returned ' + response.status));
  return payload as T;
}

export default function SharedGroupRegistryPanel() {
  const [key, setKey] = useState(() => {
    try { return sessionStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; }
  });
  const [groups, setGroups] = useState<SharedGroup[]>([]);
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!key.trim()) { setGroups([]); setError('Enter the Support Bot admin API key to load the registry.'); return; }
    setLoading(true); setError(''); setNotice('');
    try {
      const payload = await request<{ groups: SharedGroup[] }>('/v1/shared-groups', key.trim());
      setGroups(Array.isArray(payload.groups) ? payload.groups : []);
      try { sessionStorage.setItem(KEY_STORAGE, key.trim()); } catch {}
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load shared groups.');
    } finally { setLoading(false); }
  }, [key]);

  useEffect(() => {
    if (key.trim()) void refresh();
  }, []); // Load once from the current tab's saved key.

  const toggle = async (group: SharedGroup, enabled: boolean) => {
    setBusyId(group.thread_id); setError(''); setNotice('');
    try {
      const payload = await request<{ group: SharedGroup }>(
        '/v1/shared-groups/' + encodeURIComponent(group.thread_id),
        key.trim(), 'PUT', { enabled },
      );
      setGroups((current) => current.map((item) => item.thread_id === group.thread_id ? payload.group : item));
      setNotice((enabled ? 'Enabled Support Bot in ' : 'Disabled Support Bot in ') + group.thread_name + '.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update group activation.');
    } finally { setBusyId(''); }
  };

  return <section className="mx-auto my-6 w-full max-w-5xl rounded-2xl border border-white/10 bg-black/40 p-5 text-white shadow-2xl">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-cyan-300/80">Shared registry</p>
        <h2 className="mt-1 text-xl font-semibold">Support Bot GC activation</h2>
        <p className="mt-1 max-w-2xl text-sm text-white/60">Groups registered by Hev Abi’s main bot appear here. Registration does not activate Support Bot; enable each group manually.</p>
      </div>
      <button className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50" onClick={() => void refresh()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh registry'}</button>
    </div>
    <div className="mt-4 flex flex-wrap gap-2">
      <input className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm outline-none focus:border-cyan-300/60" type="password" value={key} onChange={(event) => setKey(event.target.value)} placeholder="Support Bot admin API key" aria-label="Support Bot admin API key" />
      <button className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50" onClick={() => void refresh()} disabled={loading || !key.trim()}>Connect</button>
    </div>
    {error && <p className="mt-3 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
    {notice && <p className="mt-3 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-200">{notice}</p>}
    <div className="mt-4 divide-y divide-white/10">
      {groups.map((group) => <div key={group.thread_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{group.thread_name || 'Unnamed group'}</p>
          <p className="mt-1 text-xs text-white/45">ID {group.thread_id} · {group.eligible ? 'Registered' : 'Not eligible'}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={group.support_enabled} disabled={!group.eligible || busyId === group.thread_id} onChange={(event) => void toggle(group, event.target.checked)} />
          <span>{busyId === group.thread_id ? 'Saving…' : group.support_enabled ? 'Support enabled' : 'Disabled'}</span>
        </label>
      </div>)}
      {!loading && groups.length === 0 && !error && <p className="py-8 text-center text-sm text-white/45">No GCs registered yet.</p>}
    </div>
  </section>;
}
