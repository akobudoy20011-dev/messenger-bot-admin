import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import SpotifyPlayer from './components/SpotifyPlayer';
import { Activity, BarChart3, Bot, Layers3, MessageSquare, ShieldCheck, Users, RefreshCw, Send, Palette, Camera } from 'lucide-react';
import './ec.css';

export type DashboardPage = 'overview' | 'groups' | 'moderation' | 'analytics' | 'session' | 'modules' | 'security' | 'pm' | 'creative' | 'photos';

type Props = {
  page: DashboardPage;
  onNavigate: (page: DashboardPage) => void;
  apiReady: boolean;
  role: 'owner' | 'operator' | 'viewer';
  onRefresh: () => void;
  children: ReactNode;
};

const NAV: Array<{ id: DashboardPage; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'groups', label: 'Groups', icon: Users },
  { id: 'pm', label: 'PM Center', icon: Send },
  { id: 'moderation', label: 'Moderation', icon: ShieldCheck },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'session', label: 'Session', icon: MessageSquare },
  { id: 'modules', label: 'Modules', icon: Layers3 },
  { id: 'creative', label: 'Creative Studio', icon: Palette },
  { id: 'photos', label: 'Photos', icon: Camera },
];

export default function Dashboard({ page, onNavigate, apiReady, role, onRefresh, children }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !mobileNavRef.current?.contains(event.target)) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen]);
  const visibleNav = role === 'owner'
    ? NAV
    : role === 'operator'
      ? NAV.filter((item) => ['overview', 'analytics', 'modules'].includes(item.id))
      : NAV.filter((item) => ['overview', 'analytics'].includes(item.id));
  const primaryNav = visibleNav.filter((item) => ['overview', 'groups', 'pm', 'moderation', 'analytics'].includes(item.id));
  const moreNav = visibleNav.filter((item) => ['session', 'creative', 'modules', 'photos'].includes(item.id));
  return <div className="ec-dashboard">
    <aside className="ec-sidebar">
      <button className="ec-brand" onClick={() => onNavigate('overview')} aria-label="Open ECLIPSE overview">
        <span className="ec-brand-mark"><Bot size={20} /></span>
        <span><strong>ECLIPSE</strong><small>MESSENGER CONTROL</small></span>
      </button>
      <div className="ec-nav-label">WORKSPACE</div>
      <nav className="ec-nav" aria-label="Main navigation">
        {visibleNav.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? 'is-active' : ''} onClick={() => onNavigate(id)} aria-current={page === id ? 'page' : undefined}>
          <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
        </button>)}
      </nav>
      <div className="ec-sidebar-bottom">
        <span className={apiReady ? 'ec-status-dot is-live' : 'ec-status-dot'} />
        <span><strong>{apiReady ? 'API connected' : 'API unavailable'}</strong><small>{apiReady ? 'Live bot data' : 'Check API settings'}</small></span>
      </div>
    </aside>
    <div className="ec-main">
      <header className="ec-topbar">
        <div className="ec-topbar-title"><p className="ec-eyebrow">CONTROL CENTER</p><h1>{NAV.find(item => item.id === page)?.label || 'Overview'}</h1></div>
        <SpotifyPlayer />
        <div className="ec-topbar-actions">
          <span className={apiReady ? 'ec-connection is-live' : 'ec-connection'}><i />{apiReady ? 'CONNECTED' : 'DISCONNECTED'}</span>
          <button className="ec-refresh" onClick={onRefresh} aria-label="Refresh dashboard" title="Refresh dashboard"><RefreshCw size={16} /></button>
        </div>
      </header>
      <main className="ec-content">{children}</main>
      <nav ref={mobileNavRef} className="ec-mobile-nav" aria-label="Mobile navigation" style={{ gridTemplateColumns: 'repeat(' + (primaryNav.length + (moreNav.length ? 1 : 0)) + ', minmax(0, 1fr))' }}>
        {primaryNav.map(({id,label,icon:Icon}) => <button key={id} type="button" className={page === id ? 'is-active' : ''} onClick={() => { setMoreOpen(false); onNavigate(id); }} aria-current={page === id ? 'page' : undefined}><Icon size={17}/><span>{label}</span></button>)}
        {moreNav.length > 0 && <button ref={moreButtonRef} type="button" className={moreOpen || moreNav.some(item => item.id === page) ? 'is-active' : ''} onClick={() => setMoreOpen(value => !value)} aria-haspopup="menu" aria-controls="ec-mobile-more-menu" aria-expanded={moreOpen}><Layers3 size={17}/><span>More</span></button>}
        {moreOpen && moreNav.length > 0 && <div id="ec-mobile-more-menu" className="ec-mobile-more-menu" role="menu" aria-label="More dashboard sections">
          {moreNav.map(({id,label,icon:Icon}) => <button key={id} type="button" role="menuitem" className={page === id ? 'is-active' : ''} onClick={() => { setMoreOpen(false); onNavigate(id); }}><Icon size={17}/><span>{label}</span></button>)}
        </div>}
      </nav>
    </div>
  </div>;
}
