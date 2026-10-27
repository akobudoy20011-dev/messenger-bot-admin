import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Plus, Save, Trash2, Zap, Headset } from 'lucide-react';

type Account = { id: string; label: string; enabled: boolean; groups: string[] };
type Settings = { hevUserId: string; groups: string[]; hypeLines: string[]; reactionEmojis: string[]; cooldownSeconds: number; maxMessagesPerHour: number; enabled: boolean };
const defaults: Settings = { hevUserId: '', groups: [], hypeLines: ['GO HEV 🔥', 'LET HIM COOK 🗣️', 'HEV COOKING AGAIN 💀'], reactionEmojis: ['🔥', '💯'], cooldownSeconds: 30, maxMessagesPerHour: 12, enabled: false };
const urlKey = 'support_bot_api_url', keyKey = 'support_bot_admin_key';

export default function SupportBotPanel() {
  const [url, setUrl] = useState(() => sessionStorage.getItem(urlKey) || '');
  const [key, setKey] = useState(() => sessionStorage.getItem(keyKey) || '');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [workers, setWorkers] = useState<Array<{accountId:string;pid:number|null;startedAt:string}>>([]);
  const [settings, setSettings] = useState<Settings>(defaults);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [id, setId] = useState(''); const [label, setLabel] = useState('');
  const [appState, setAppState] = useState(''); const [groups, setGroups] = useState('');
  const [tab, setTab] = useState<'overview'|'accounts'|'behavior'|'settings'>('overview');
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);

  const api = useCallback(async (path:string, method='GET', body?:unknown, auth=true) => {
    const base=url.trim().replace(/\/$/,''); if(!base) throw new Error('Enter the Support Bot service URL.');
    const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(auth?{'X-SUPPORT-ADMIN-KEY':key}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(String(data.error||'Support API returned '+response.status));
    return data;
  },[url,key]);

  const refresh=useCallback(async()=>{
    setError('');
    try {
      const h=await api('/health','GET',undefined,false);
      const [a,s]=await Promise.all([api('/v1/accounts'),api('/v1/support-settings')]);
      setHealth(h); setAccounts(Array.isArray(a.accounts)?a.accounts:[]); setWorkers(Array.isArray(a.workers)?a.workers:[]);
      setSettings({...defaults,...(s.settings||{})});
      sessionStorage.setItem(urlKey,url.trim().replace(/\/$/,'')); sessionStorage.setItem(keyKey,key);
    } catch(e) { setHealth(null); setError(e instanceof Error?e.message:'Could not connect to Support Bot.'); }
  },[api,url,key]);
  useEffect(()=>{if(url&&key) void refresh();},[]);

  const run=async(fn:()=>Promise<unknown>,success:string)=>{
    setBusy(true);setError('');setNotice('');
    try{await fn();await refresh();setNotice(success);}
    catch(e){setError(e instanceof Error?e.message:'Action failed.');}
    finally{setBusy(false);}
  };
  const add=()=>run(async()=>{
    let parsed:unknown;try{parsed=JSON.parse(appState);}catch{throw new Error('Session must be a valid appState JSON array.');}
    if(!Array.isArray(parsed)||!parsed.length)throw new Error('Paste a non-empty appState array.');
    await api('/v1/accounts','POST',{id:id.trim(),label:label.trim()||id.trim(),groups:groups.split(/[\n,]/).map(x=>x.trim()).filter(Boolean),enabled:false,appState:parsed});
    setId('');setLabel('');setAppState('');setGroups('');
  },'Account added disabled by default.');
  const save=()=>run(()=>api('/v1/support-settings','PUT',{settings}), 'Support behavior saved.');
  const update=(a:Account,patch:Partial<Account>)=>run(()=>api('/v1/accounts/'+encodeURIComponent(a.id),'PUT',patch),'Account updated.');
  const worker=(a:Account,action:'start'|'stop')=>run(()=>api('/v1/workers/'+encodeURIComponent(a.id),action==='start'?'POST':'DELETE'),action==='start'?'Worker start requested.':'Worker stop requested.');
  const field='mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-200/40';
  const button='inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.07] px-3 py-2 text-xs text-white/80 hover:bg-white/[.12] disabled:opacity-40';
  const card='rounded-2xl border border-white/10 bg-white/[.035] p-4';

  return <section className="space-y-4" aria-label="Independent Support Bot panel">
    <div className={card+' border-cyan-200/15'}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[.22em] text-cyan-100/50">Independent service</p><h2 className="mt-1 text-xl font-semibold text-white"><Headset className="mr-2 inline" size={20}/>Support Bot</h2><p className="mt-1 text-xs text-white/40">Separate account pool and settings; does not reuse the main bot's API key.</p></div><span className="text-[10px] text-white/45">{health?'SERVICE REACHABLE':'NOT CONNECTED'}</span></div>
      <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]"><label className="text-[10px] text-white/45">Support service URL<input className={field} value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://support-service.onrender.com"/></label><label className="text-[10px] text-white/45">Support admin key<input className={field} type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} placeholder="SUPPORT_ADMIN_API_KEY"/></label><button className={button+' self-end'} onClick={()=>void refresh()} disabled={busy}><RefreshCw size={14}/> Connect / refresh</button></div>
      <p className="mt-2 text-[10px] text-white/30">Credentials are kept in this browser session only. Use HTTPS and never share session exports.</p>
    </div>
    <div className="flex flex-wrap gap-2">{(['overview','accounts','behavior','settings'] as const).map(t=><button key={t} className={button+(tab===t?' border-cyan-200/30 text-cyan-100':'')} onClick={()=>setTab(t)}>{t[0].toUpperCase()+t.slice(1)}</button>)}</div>
    {error&&<div role="alert" className="rounded-xl border border-red-300/20 p-3 text-xs text-red-100">{error}</div>}{notice&&<div role="status" className="rounded-xl border border-emerald-300/20 p-3 text-xs text-emerald-100">{notice}</div>}
    {tab==='overview'&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Accounts',accounts.length],['Enabled',accounts.filter(a=>a.enabled).length],['Workers',workers.length],['Runtime',health?.runtimeEnabled===true?'Enabled':'Gated']].map(([k,v])=><div className={card} key={String(k)}><p className="text-[10px] uppercase text-white/40">{k}</p><p className="mt-3 text-2xl text-white">{v}</p></div>)}<div className={card+' sm:col-span-2 xl:col-span-4'}><h3 className="text-sm text-white/80">Running workers</h3>{workers.length?workers.map(w=><p key={w.accountId} className="mt-2 text-xs text-white/50">{w.accountId} · PID {w.pid??'starting'} · {new Date(w.startedAt).toLocaleString()}</p>):<p className="mt-2 text-xs text-white/35">No active workers reported.</p>}</div></div>}
    {tab==='accounts'&&<div className="grid gap-4 xl:grid-cols-2"><form className={card+' space-y-3'} onSubmit={e=>{e.preventDefault();void add();}}><h3 className="text-sm text-white/80">Add account</h3><input required pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}" className={field} value={id} onChange={e=>setId(e.target.value)} placeholder="Unique account ID"/><input className={field} value={label} onChange={e=>setLabel(e.target.value)} placeholder="Display label"/><textarea required rows={5} className={field+' font-mono text-xs'} value={appState} onChange={e=>setAppState(e.target.value)} placeholder="Facebook appState JSON array"/><textarea rows={2} className={field} value={groups} onChange={e=>setGroups(e.target.value)} placeholder="Group IDs separated by commas or lines"/><button className={button} disabled={busy||!key}><Plus size={14}/> Add encrypted account</button><p className="text-[10px] text-white/35">The backend encrypts the session; new accounts remain disabled.</p></form>
    <div className={card}><h3 className="text-sm text-white/80">Account pool ({accounts.length})</h3><div className="mt-3 space-y-3">{accounts.length?accounts.map(a=>{const running=workers.some(w=>w.accountId===a.id);return <div key={a.id} className="rounded-xl border border-white/10 p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm text-white/80">{a.label}</p><p className="text-[10px] text-white/35">{a.id} · {a.groups.length} groups</p></div><span className="text-[10px] text-white/45">{running?'RUNNING':a.enabled?'ENABLED':'DISABLED'}</span></div><p className="mt-2 break-words text-[10px] text-white/35">Groups: {a.groups.join(', ')||'none'}</p><div className="mt-3 flex flex-wrap gap-2"><button className={button} disabled={busy||running} onClick={()=>void update(a,{enabled:!a.enabled})}>{a.enabled?'Disable':'Enable'}</button><button className={button} disabled={busy||running||!a.enabled} onClick={()=>void worker(a,'start')}><Zap size={12}/> Start</button><button className={button} disabled={busy||!running} onClick={()=>void worker(a,'stop')}>Stop</button><button className={button} disabled={busy||running} onClick={()=>{if(window.confirm('Delete '+a.label+' and its session?'))void run(()=>api('/v1/accounts/'+encodeURIComponent(a.id),'DELETE'),'Account deleted.');}}><Trash2 size={12}/> Delete</button></div></div>; }):<p className="py-8 text-center text-xs text-white/35">Connect to load accounts.</p>}</div></div></div>}
    {tab==='behavior'&&<div className={card+' space-y-4'}><h3 className="text-sm text-white/80">Support behavior</h3><label className="block text-xs text-white/45">Target user ID<input className={field} value={settings.hevUserId} onChange={e=>setSettings(s=>({...s,hevUserId:e.target.value}))}/></label><label className="block text-xs text-white/45">Allowed group IDs<textarea rows={3} className={field} value={settings.groups.join('\n')} onChange={e=>setSettings(s=>({...s,groups:e.target.value.split(/[\n,]/).map(x=>x.trim()).filter(Boolean)}))}/></label><label className="block text-xs text-white/45">Hype lines<textarea rows={3} className={field} value={settings.hypeLines.join('\n')} onChange={e=>setSettings(s=>({...s,hypeLines:e.target.value.split('\n').map(x=>x.trim()).filter(Boolean)}))}/></label><label className="block text-xs text-white/45">Reaction emojis<input className={field} value={settings.reactionEmojis.join(' ')} onChange={e=>setSettings(s=>({...s,reactionEmojis:e.target.value.split(/\s+/).filter(Boolean)}))}/></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-white/45">Cooldown seconds<input type="number" min={5} max={3600} className={field} value={settings.cooldownSeconds} onChange={e=>setSettings(s=>({...s,cooldownSeconds:Number(e.target.value)}))}/></label><label className="text-xs text-white/45">Max messages/hour<input type="number" min={1} max={120} className={field} value={settings.maxMessagesPerHour} onChange={e=>setSettings(s=>({...s,maxMessagesPerHour:Number(e.target.value)}))}/></label></div><label className="flex items-center gap-2 text-xs text-white/70"><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings(s=>({...s,enabled:e.target.checked}))}/> Enable support behavior</label><button className={button} disabled={busy||!key} onClick={()=>void save()}><Save size={14}/> Save behavior</button></div>}
    {tab==='settings'&&<div className={card}><h3 className="text-sm text-white/80">Runtime safety</h3><p className="mt-2 text-xs leading-5 text-white/45">Workers remain gated by the server-side runtime flag and configured adapter. This panel never enables the runtime gate. Set the encryption key and admin key as private service environment variables.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{Object.entries(health||{}).map(([k,v])=><div key={k} className="rounded-xl bg-black/20 p-3"><p className="text-[9px] uppercase text-white/35">{k}</p><p className="mt-1 text-xs text-white/75">{String(v)}</p></div>)}</div><button className={button+' mt-3'} disabled={busy} onClick={()=>{sessionStorage.removeItem(urlKey);sessionStorage.removeItem(keyKey);setUrl('');setKey('');setAccounts([]);setWorkers([]);setHealth(null);setNotice('Management credentials cleared from this browser session.');}}>Disconnect</button></div>}
  </section>;
}
