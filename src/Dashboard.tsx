import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import SpotifyPlayer from './components/SpotifyPlayer';
import { Activity, BarChart3, Bot, Layers3, MessageSquare, ShieldCheck, Users, RefreshCw, Send, Palette, Camera, Check } from 'lucide-react';
import './ec.css';
import './theme-presets.css';

export type DashboardPage = 'overview' | 'groups' | 'moderation' | 'analytics' | 'session' | 'modules' | 'security' | 'pm' | 'creative' | 'photos';

type Props = {
  page: DashboardPage;
  onNavigate: (page: DashboardPage) => void;
  apiReady: boolean;
  role: 'owner' | 'operator' | 'viewer';
  onRefresh: () => void;
  children: ReactNode;
};

type DashboardTheme = 'gold' | 'violet' | 'crimson' | 'custom';
const THEME_STORAGE_KEY = 'eclipse_dashboard_theme';
const ACCENT_STORAGE_KEY = 'eclipse_dashboard_custom_accent';
const DEFAULT_ACCENT = '#d6ad62';
const THEME_OPTIONS: Array<{ id: Exclude<DashboardTheme, 'custom'>; label: string; color: string }> = [
  { id: 'gold', label: 'Obsidian Gold', color: '#d6ad62' },
  { id: 'violet', label: 'Midnight Violet', color: '#b6a1df' },
  { id: 'crimson', label: 'Crimson', color: '#c75a6a' },
];

function readTheme(): DashboardTheme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'gold' || stored === 'violet' || stored === 'crimson' || stored === 'custom' ? stored : 'gold';
  } catch {
    return 'gold';
  }
}

function readAccent(): string {
  try {
    const stored = localStorage.getItem(ACCENT_STORAGE_KEY);
    return stored && /^#[0-9a-f]{6}$/i.test(stored) ? stored : DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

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
  const [themeOpen, setThemeOpen] = useState(false);
  const [theme, setTheme] = useState<DashboardTheme>(readTheme);
  const [customAccent, setCustomAccent] = useState<string>(readAccent);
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

  const applyTheme = (nextTheme: DashboardTheme, accent = customAccent) => {
    setTheme(nextTheme);
    try { localStorage.setItem(THEME_STORAGE_KEY, nextTheme); } catch { /* Theme remains active for this session. */ }
    if (nextTheme === 'custom') {
      setCustomAccent(accent);
      try { localStorage.setItem(ACCENT_STORAGE_KEY, accent); } catch { /* Theme remains active for this session. */ }
    }
  };
  return <div className="ec-dashboard" data-theme={theme} style={{ '--ec-theme-accent': theme === 'custom' ? customAccent : undefined } as CSSProperties}>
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
          <div className="ec-theme-control">
            <button type="button" className="ec-theme-trigger" aria-label="Open appearance settings" aria-expanded={themeOpen} aria-controls="ec-theme-popover" title="Appearance" onClick={() => setThemeOpen(value => !value)}>
              <Palette size={16} />
            </button>
            {themeOpen && <section className="ec-theme-popover" id="ec-theme-popover" aria-label="Dashboard appearance">
              <p className="mb-3 text-[9px] font-bold uppercase tracking-[.18em] text-white/45">Appearance</p>
              <div className="ec-theme-options">
                {THEME_OPTIONS.map(option => <button type="button" key={option.id} className="ec-theme-option" aria-pressed={theme === option.id} onClick={() => applyTheme(option.id)}>
                  <span className="ec-theme-swatch" style={{ background: option.color }} />
                  <span className="flex-1">{option.label}</span>
                  {theme === option.id && <Check size={14} />}
                </button>)}
              </div>
              <label className="ec-theme-custom">
                <span>Custom accent color</span>
                <input type="color" aria-label="Choose custom accent color" value={customAccent} onChange={event => applyTheme('custom', event.target.value)} />
              </label>
              {theme === 'custom' && <p className="mt-2 text-[9px] text-white/35">Your custom accent is active and saved on this device.</p>}
            </section>}
          </div>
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
