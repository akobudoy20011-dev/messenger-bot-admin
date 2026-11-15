import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react';

type Category = 'general' | 'insult' | 'laugh' | 'command' | 'boast' | 'slow';
type Settings = {
  lines: Record<Category, string[]>;
  enabledCategories: Record<Category, boolean>;
};
type Request = (path: string, method?: string, body?: unknown) => Promise<any>;

const CATEGORIES: Array<{ id: Category; label: string; hint: string }> = [
  { id: 'general', label: 'General', hint: 'Default replies and general teasing' },
  { id: 'insult', label: 'Insult', hint: 'Replies to direct insults or hostile language' },
  { id: 'laugh', label: 'Laugh', hint: 'Replies to laughter and laughing reactions' },
  { id: 'command', label: 'Command', hint: 'Replies to orders and demands' },
  { id: 'boast', label: 'Boast', hint: 'Replies to bragging and flexing' },
  { id: 'slow', label: 'Slow', hint: 'Replies to delays, buffering, and slow responses' },
];

function cloneSettings(value: any): Settings {
  const lines = {} as Record<Category, string[]>;
  const enabledCategories = {} as Record<Category, boolean>;
  for (const category of CATEGORIES) {
    const id = category.id;
    lines[id] = Array.isArray(value?.lines?.[id]) ? value.lines[id].map((line: unknown) => String(line)) : [];
    enabledCategories[id] = value?.enabledCategories?.[id] !== false;
  }
  return { lines, enabledCategories };
}

function previewLine(line: string) {
  return String(line || '')
    .replace(/\{\{\s*NAME\s*\}\}/gi, 'Sample Target')
    .replace(/\{\{\s*FIRST_NAME\s*\}\}/gi, 'Sample')
    .replace(/\{\{\s*UPPER_NAME\s*\}\}/gi, 'SAMPLE TARGET');
}

export default function JaidenBanatEditor({ request, enabled }: { request: Request; enabled: boolean }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [defaults, setDefaults] = useState<Record<Category, string[]> | null>(null);
  const [activeCategory, setActiveCategory] = useState<Category>('general');
  const [newLine, setNewLine] = useState('');
  const [customInsultLines, setCustomInsultLines] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('Open this section to load the saved Banat personality.');

  const refresh = useCallback(async () => {
    setLoading(true);
    setStatus('Loading saved Banat lines…');
    try {
      const payload = await request('/api/dashboard/jaiden-auto-target/personality');
      setSettings(cloneSettings(payload.settings));
      const nextDefaults = {} as Record<Category, string[]>;
      for (const category of CATEGORIES) {
        nextDefaults[category.id] = Array.isArray(payload.defaults?.[category.id])
          ? payload.defaults[category.id].map((line: unknown) => String(line))
          : [];
      }
      setDefaults(nextDefaults);
      setStatus('Saved lines loaded from the bot database.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load Banat lines.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  const currentLines = settings?.lines[activeCategory] || [];
  const visibleLines = useMemo(() => {
    const query = search.trim().toLowerCase();
    return currentLines
      .map((line, index) => ({ line, index }))
      .filter(item => !query || item.line.toLowerCase().includes(query));
  }, [currentLines, search]);
  const activeMeta = CATEGORIES.find(item => item.id === activeCategory)!;

  const updateLine = (index: number, value: string) => {
    setSettings(current => {
      if (!current) return current;
      const lines = current.lines[activeCategory].slice();
      lines[index] = value;
      return { ...current, lines: { ...current.lines, [activeCategory]: lines } };
    });
  };

  const deleteLine = (index: number) => {
    setSettings(current => {
      if (!current) return current;
      const lines = current.lines[activeCategory].filter((_line, lineIndex) => lineIndex !== index);
      return { ...current, lines: { ...current.lines, [activeCategory]: lines } };
    });
  };

  const addLine = () => {
    const line = newLine.trim();
    if (!line || !settings) return;
    if (currentLines.length >= 200) {
      setStatus('A category can contain up to 200 lines.');
      return;
    }
    if (currentLines.includes(line)) {
      setStatus('That exact line already exists in this category.');
      return;
    }
    setSettings(current => current
      ? { ...current, lines: { ...current.lines, [activeCategory]: [...current.lines[activeCategory], line] } }
      : current);
    setNewLine('');
    setStatus('Line added to the draft. Save changes to apply it to the bot.');
  };

  const addCustomInsultLines = () => {
    if (!settings) return;
    const additions = customInsultLines.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!additions.length) return;
    const existing = settings.lines.insult;
    const unique = additions.filter((line, index) => line.length <= 300 && !existing.includes(line) && additions.indexOf(line) === index);
    const next = [...existing, ...unique].slice(0, 200);
    const added = next.length - existing.length;
    setSettings(current => current ? { ...current, lines: { ...current.lines, insult: next } } : current);
    setCustomInsultLines('');
    setStatus(added ? `${added} custom insult line(s) added to the draft. Save changes to apply them.` : 'No new lines added. Check for duplicates, blank lines, or the 200-line limit.');
  };

  const save = async () => {
    if (!settings || saving) return;
    setSaving(true);
    setStatus('Saving Banat personality…');
    try {
      const payload = await request('/api/dashboard/jaiden-auto-target/personality', 'PUT', settings);
      setSettings(cloneSettings(payload.settings));
      setStatus('Saved. The bot is now using these line pools.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save Banat lines.');
    } finally {
      setSaving(false);
    }
  };

  const restoreCategory = () => {
    if (!settings || !defaults) return;
    const restored = defaults[activeCategory] || [];
    setSettings(current => current
      ? { ...current, lines: { ...current.lines, [activeCategory]: restored.slice() } }
      : current);
    setSearch('');
    setStatus(activeMeta.label + ' defaults restored in the editor. Save changes to apply them.');
  };

  const restoreAll = async () => {
    if (!window.confirm('Restore all six Jaiden Auto Target categories to their original default lines? Your current edits will be replaced.')) return;
    setSaving(true);
    setStatus('Restoring default Banat lines…');
    try {
      const payload = await request('/api/dashboard/jaiden-auto-target/personality/reset', 'POST');
      setSettings(cloneSettings(payload.settings));
      setStatus('All six categories restored to their original defaults.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not restore default lines.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = (checked: boolean) => {
    setSettings(current => current
      ? { ...current, enabledCategories: { ...current.enabledCategories, [activeCategory]: checked } }
      : current);
  };

  return <section className="ops-panel" style={{ gridColumn: '1 / -1' }}>
    <header className="ops-panel-head">
      <div><p>JAIDEN AUTO TARGET / PERSONALITY</p><h3>Banat line editor</h3></div>
      <Sparkles size={18}/>
    </header>
    <p className="ops-copy">Edit the exact line pools used by Auto Target. Saved changes are stored in the bot database and take effect immediately without changing countdown timing or target selection.</p>

    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:16}}>
      {CATEGORIES.map(category => {
        const count = settings?.lines[category.id]?.length || 0;
        const active = settings?.enabledCategories[category.id] !== false;
        return <button key={category.id} type="button" onClick={() => {setActiveCategory(category.id);setSearch('');setNewLine('');}}
          aria-pressed={activeCategory === category.id}
          className={activeCategory === category.id ? 'ops-button' : 'ops-button ops-button-muted'}
          style={{display:'inline-flex',alignItems:'center',gap:7}}>
          <span>{category.label}</span>
          <small style={{opacity:.7}}>{count}</small>
          <i aria-label={active ? 'Enabled' : 'Disabled'} style={{width:6,height:6,borderRadius:99,background:active?'#8ccba6':'#e49aa4'}}/>
        </button>;
      })}
    </div>

    {settings && <div style={{marginTop:16}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',padding:'12px 14px',border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.025)'}}>
        <div><strong style={{fontSize:13,color:'#edf0f5'}}>{activeMeta.label} category</strong><p className="ops-footnote" style={{marginTop:3}}>{activeMeta.hint} · {currentLines.length} lines</p></div>
        <label style={{display:'inline-flex',alignItems:'center',gap:8,fontSize:11,color:'#c7cbd4'}}>
          <input className="ec-pill-toggle" type="checkbox" role="switch" checked={settings.enabledCategories[activeCategory]} onChange={event => toggleCategory(event.target.checked)}/>
          Category enabled
        </label>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:10,marginTop:12}}>
        <div>
          <label className="ops-label">Search this category
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a line…" />
          </label>
        </div>
        <div style={{display:'flex',alignItems:'end',gap:8,flexWrap:'wrap'}}>
          <button type="button" className="ops-button ops-button-muted" onClick={restoreCategory} disabled={!defaults || loading}><RotateCcw size={13}/> Restore category defaults</button>
          <button type="button" className="ops-button ops-button-muted" onClick={() => void restoreAll()} disabled={saving || loading}><RotateCcw size={13}/> Restore all defaults</button>
        </div>
      </div>

      {activeCategory === 'insult' && <div style={{marginTop:14,padding:13,border:'1px solid rgba(201,164,92,.25)',borderRadius:10,background:'rgba(201,164,92,.045)'}}>
        <p className="ops-eyebrow">CUSTOM INSULT LINES</p>
        <p className="ops-footnote" style={{marginTop:4}}>Type one custom line per row. You can paste several at once. These are added to the Insult category above.</p>
        <textarea value={customInsultLines} onChange={event => setCustomInsultLines(event.target.value)} rows={4} maxLength={12000} placeholder={'Write your own insult lines here…\nOne line per row'}
          style={{width:'100%',boxSizing:'border-box',marginTop:9,resize:'vertical',padding:'11px 12px',borderRadius:8,border:'1px solid rgba(255,255,255,.12)',background:'rgba(0,0,0,.25)',color:'#e8eaf0',fontSize:12,lineHeight:1.6}} />
        <div style={{display:'flex',justifyContent:'flex-end',marginTop:8}}><button type="button" className="ops-button" onClick={addCustomInsultLines} disabled={!customInsultLines.trim() || currentLines.length >= 200}><Plus size={14}/> Add custom insults</button></div>
      </div>}

      <div style={{marginTop:12,display:'grid',gap:7}}>
        {visibleLines.map(({line,index}) => <div key={index} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:7,alignItems:'center'}}>
          <input aria-label={activeMeta.label + ' line ' + (index + 1)} value={line} maxLength={300} onChange={event => updateLine(index,event.target.value)}
            style={{width:'100%',minWidth:0,padding:'10px 11px',borderRadius:8,border:'1px solid rgba(255,255,255,.1)',background:'rgba(255,255,255,.035)',color:'#e8eaf0',fontSize:12}}/>
          <button type="button" className="ops-button ops-button-muted" aria-label={'Delete line ' + (index + 1)} title="Delete line" onClick={() => deleteLine(index)}
            style={{padding:'9px 10px',color:'#e49aa4'}}><Trash2 size={14}/></button>
        </div>)}
        {!visibleLines.length && <div className="ops-empty-state"><Sparkles size={20}/><strong>No matching lines</strong><span>Try another search or add a new line below.</span></div>}
      </div>

      <div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:8,marginTop:12}}>
        <input value={newLine} maxLength={300} onChange={event => setNewLine(event.target.value)} onKeyDown={event => {if(event.key==='Enter'){event.preventDefault();addLine();}}}
          placeholder="Write a new line… Use {{NAME}}, {{FIRST_NAME}}, or {{UPPER_NAME}}"
          style={{width:'100%',minWidth:0,padding:'11px 12px',borderRadius:8,border:'1px solid rgba(255,255,255,.12)',background:'rgba(255,255,255,.035)',color:'#e8eaf0',fontSize:12}}/>
        <button type="button" className="ops-button" onClick={addLine} disabled={!newLine.trim() || currentLines.length >= 200}><Plus size={14}/> Add line</button>
      </div>

      <div style={{marginTop:14,padding:13,border:'1px solid rgba(255,255,255,.08)',borderRadius:10,background:'rgba(255,255,255,.025)'}}>
        <p className="ops-eyebrow">LIVE PREVIEW / SAMPLE TARGET</p>
        <p style={{marginTop:7,color:'#e7e9ef',fontSize:13,lineHeight:1.6}}>{previewLine(currentLines.find(Boolean) || 'No line available in this category.')}</p>
      </div>
    </div>}

    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginTop:16}}>
      <p className="ops-footnote" role="status">{loading ? 'Loading… ' : ''}{status}</p>
      <button type="button" className="ops-button" onClick={() => void save()} disabled={!settings || loading || saving}><Save size={14}/>{saving ? ' Saving…' : ' Save Banat lines'}</button>
    </div>
    <p className="ops-footnote">Limits: 1–200 unique lines per category, 300 characters per line. At least one category must stay enabled. Name placeholders are rendered by the bot.</p>
  </section>;
}
