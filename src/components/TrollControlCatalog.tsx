import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Layers3, ShieldCheck } from 'lucide-react';

type TrollMode = {
  id: string; name: string; category: string; status: 'available' | 'planned';
  surface: string | null; description: string; controls: string[];
};
type CatalogResponse = {
  ok: boolean;
  catalog?: { version: number; generated_at: string; selection_changes_runtime: boolean; modes: TrollMode[] };
  error?: string;
};

export default function TrollControlCatalog({ request }: {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
}) {
  const [catalog, setCatalog] = useState<CatalogResponse['catalog'] | null>(null);
  const [status, setStatus] = useState('Loading verified mode catalogue…');

  useEffect(() => {
    let cancelled = false;
    request('/api/dashboard/troll-control/catalog')
      .then((payload: CatalogResponse) => {
        if (cancelled) return;
        if (!payload?.ok || !Array.isArray(payload.catalog?.modes)) {
          throw new Error(payload?.error || 'The mode catalogue is unavailable.');
        }
        setCatalog(payload.catalog);
        setStatus('Verified against the current bot feature registry.');
      })
      .catch((error: unknown) => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not load mode catalogue.');
      });
    return () => { cancelled = true; };
  }, [request]);

  const available = catalog?.modes.filter(mode => mode.status === 'available') || [];
  const planned = catalog?.modes.filter(mode => mode.status === 'planned') || [];

  return <section className="ops-panel" aria-labelledby="troll-control-catalog-title">
    <header className="ops-panel-head">
      <div><p>TROLL CONTROL</p><h3 id="troll-control-catalog-title">Mode catalogue</h3></div>
      <Layers3 size={18} />
    </header>
    <p className="ops-copy">A verified inventory of existing ECLIPSE features. This catalogue does not start messaging or change a group’s runtime settings.</p>
    <div className="ops-status-row"><span><CheckCircle2 size={14} /> Available modes</span><b>{catalog ? available.length : '—'}</b></div>
    <div className="ops-mode-catalog">
      {available.map(mode => <article className="ops-mode-catalog-item" key={mode.id}>
        <div className="ops-mode-catalog-title"><strong>{mode.name}</strong><span>{mode.category}</span></div>
        <p>{mode.description}</p>
        <small>{mode.surface || 'Existing bot handler'}{mode.controls.length ? ' · ' + mode.controls.join(' · ') : ''}</small>
      </article>)}
    </div>
    <div className="ops-status-row"><span><Clock3 size={14} /> Proposed global presets</span><b>{catalog ? planned.length : '—'}</b></div>
    {planned.length > 0 && <div className="ops-mode-catalog ops-mode-catalog-planned">
      {planned.map(mode => <article className="ops-mode-catalog-item" key={mode.id}>
        <div className="ops-mode-catalog-title"><strong>{mode.name}</strong><span>Planned</span></div>
        <p>{mode.description}</p>
      </article>)}
    </div>}
    <p className="ops-footnote" role="status"><ShieldCheck size={13} /> {status}</p>
  </section>;
}
