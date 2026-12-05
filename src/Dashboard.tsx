import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import SpotifyPlayer from './components/SpotifyPlayer';
import { Activity, BarChart3, Bot, Layers3, MessageSquare, ShieldCheck, Users, RefreshCw, Send, Palette, Camera, Check, KeyRound, BookHeart, MessageCircle, Gamepad2 } from 'lucide-react';
import './ec.css';
import './theme-presets.css';

export type DashboardPage = 'overview' | 'groups' | 'moderation' | 'analytics' | 'session' | 'modules' | 'security' | 'pm' | 'creative' | 'photos' | 'love-story';
export type DashboardPlatform = 'messenger' | 'discord';

type Props = {
  page: DashboardPage;
  onNavigate: (page: DashboardPage) => void;
  apiReady: boolean;
  role: 'owner' | 'operator' | 'viewer';
  onRefresh: () => void;
  children: ReactNode;
  platform: DashboardPlatform;
  onPlatformChange: (platform: DashboardPlatform) => void;
};

type DashboardTheme = 'gold' | 'violet' | 'crimson' | 'custom';
const THEME_STORAGE_KEY = 'eclipse_dashboard_theme';
const ACCENT_STORAGE_KEY = 'eclipse_dashboard_custom_accent';
const DEFAULT_ACCENT = '#c75a6a';
const THEME_OPTIONS: Array<{ id: Exclude<DashboardTheme, 'custom'>; label: string; color: string }> = [
  { id: 'gold', label: 'Obsidian Red', color: '#c75a6a' },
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
  { id: 'love-story', label: 'Love Story Studio', icon: BookHeart },
  { id: 'security', label: 'License & Security', icon: KeyRound },
];

export default function Dashboard({ page, onNavigate, apiReady, role, onRefresh, children, platform, onPlatformChange }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [theme, setTheme] = useState<DashboardTheme>(readTheme);
  const [customAccent, setCustomAccent] = useState<string>(readAccent);
  const [backupNotice, setBackupNotice] = useState('');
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
  const moreNav = visibleNav.filter((item) => ['session', 'creative', 'modules', 'photos', 'love-story', 'security'].includes(item.id));

  const applyTheme = (nextTheme: DashboardTheme, accent = customAccent) => {
    setTheme(nextTheme);
    setCustomAccent(accent);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      localStorage.setItem(ACCENT_STORAGE_KEY, accent);
    } catch { /* Theme remains active for this session. */ }
  };
  const exportAppearanceBackup = () => {
    const backup = { format: 'eclipse-dashboard-appearance', version: 1, theme, customAccent, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl; link.download = 'eclipse-appearance-backup.json';
    link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    setBackupNotice('Appearance backup exported. No credentials or session data are included.');
  };
  const importAppearanceBackup = async (file?: File) => {
    if (!file) return;
    setBackupNotice('');
    try {
      if (file.size > 64 * 1024) throw new Error('Backup file is too large. Select an appearance backup under 64 KB.');
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('This is not a valid ECLIPSE appearance backup.');
      const backup = parsed as Record<string, unknown>;
      const validTheme = backup.theme === 'gold' || backup.theme === 'violet' || backup.theme === 'crimson' || backup.theme === 'custom';
      if (backup.format !== 'eclipse-dashboard-appearance' || backup.version !== 1 || !validTheme || typeof backup.customAccent !== 'string' || !/^#[0-9a-f]{6}$/i.test(backup.customAccent)) throw new Error('Unsupported or invalid appearance backup. Nothing was changed.');
      const accent = backup.customAccent;
      const themeLabel = backup.theme === 'gold' ? 'Obsidian Gold' : backup.theme === 'violet' ? 'Midnight Violet' : backup.theme === 'crimson' ? 'Crimson' : 'Custom';
      if (!window.confirm(`Apply the ${themeLabel} appearance and its accent color on this device?`)) return;
      applyTheme(backup.theme as DashboardTheme, accent);
      setBackupNotice('Appearance restored on this device.');
    } catch (error) { setBackupNotice(error instanceof Error ? error.message : 'Could not read this appearance backup.'); }
  };
  return <div className="ec-dashboard" data-theme={theme} style={{ '--ec-theme-accent': theme === 'custom' ? customAccent : undefined } as CSSProperties}>
    <aside className="ec-sidebar">
      <button className="ec-brand" onClick={() => onNavigate('overview')} aria-label="Open ECLIPSE overview">
        <span className="ec-brand-mark"><Bot size={20} /></span>
        <span><strong>ECLIPSE</strong><small>UNIFIED CONTROL</small></span>
      </button>
      <div className="mx-3 mb-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/25 p-1" aria-label="Platform dashboards">
        <button type="button" onClick={() => onPlatformChange('messenger')} aria-pressed={platform === 'messenger'} className={'flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[10px] font-semibold transition ' + (platform === 'messenger' ? 'bg-rose-400/15 text-rose-100 ring-1 ring-rose-300/20' : 'text-white/40 hover:text-white/75')}><MessageCircle size={13}/>Messenger</button>
        <button type="button" onClick={() => onPlatformChange('discord')} aria-pressed={platform === 'discord'} className={'flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[10px] font-semibold transition ' + (platform === 'discord' ? 'bg-indigo-400/15 text-indigo-100 ring-1 ring-indigo-300/20' : 'text-white/40 hover:text-white/75')}><Gamepad2 size={13}/>Discord</button>
      </div>
      <div className="ec-nav-label">{platform === 'messenger' ? 'MESSENGER WORKSPACE' : 'DISCORD WORKSPACE'}</div>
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
        <div className="ec-topbar-title"><p className="ec-eyebrow">{platform === 'messenger' ? 'MESSENGER CONTROL CENTER' : 'DISCORD CONTROL CENTER'}</p><h1>{platform === 'discord' ? 'Discord Dashboard' : NAV.find(item => item.id === page)?.label || 'Overview'}</h1></div>
        {platform === 'messenger' && <SpotifyPlayer />}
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
              <div className="ec-theme-backup">
                <p>APPEARANCE BACKUP</p>
                <div>
                  <button type="button" className="ec-theme-option" onClick={exportAppearanceBackup}>Export backup</button>
                  <label className="ec-theme-option ec-theme-import">Import backup
                    <input type="file" accept=".json,application/json" aria-label="Import appearance backup" onChange={event => { void importAppearanceBackup(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
                  </label>
                </div>
                <p className="ec-theme-backup-note">Only theme and accent settings. Credentials and sessions are never exported.</p>
                {backupNotice && <p className="ec-theme-backup-status" role="status" aria-live="polite">{backupNotice}</p>}
              </div>
            </section>}
          </div>
          <button className="ec-refresh" onClick={onRefresh} aria-label="Refresh dashboard" title="Refresh dashboard"><RefreshCw size={16} /></button>
        </div>
      </header>
      <nav className="ec-mobile-platform-switcher" aria-label="Platform dashboards">
        <button type="button" onClick={() => onPlatformChange('messenger')} aria-pressed={platform === 'messenger'} className={platform === 'messenger' ? 'is-active' : ''}>
          <MessageCircle size={16} /> Messenger
        </button>
        <button type="button" onClick={() => onPlatformChange('discord')} aria-pressed={platform === 'discord'} className={platform === 'discord' ? 'is-active' : ''}>
          <Gamepad2 size={16} /> Discord
        </button>
      </nav>
      <main className="ec-content">{children}</main>
      {platform === 'messenger' && <nav ref={mobileNavRef} className="ec-mobile-nav" aria-label="Mobile navigation" style={{ gridTemplateColumns: 'repeat(' + (primaryNav.length + (moreNav.length ? 1 : 0)) + ', minmax(0, 1fr))' }}>
        {primaryNav.map(({id,label,icon:Icon}) => <button key={id} type="button" className={page === id ? 'is-active' : ''} onClick={() => { setMoreOpen(false); onNavigate(id); }} aria-current={page === id ? 'page' : undefined}><Icon size={17}/><span>{label}</span></button>)}
        {moreNav.length > 0 && <button ref={moreButtonRef} type="button" className={moreOpen || moreNav.some(item => item.id === page) ? 'is-active' : ''} onClick={() => setMoreOpen(value => !value)} aria-haspopup="menu" aria-controls="ec-mobile-more-menu" aria-expanded={moreOpen}><Layers3 size={17}/><span>More</span></button>}
        {moreOpen && moreNav.length > 0 && <div id="ec-mobile-more-menu" className="ec-mobile-more-menu" role="menu" aria-label="More dashboard sections">
          {moreNav.map(({id,label,icon:Icon}) => <button key={id} type="button" role="menuitem" className={page === id ? 'is-active' : ''} onClick={() => { setMoreOpen(false); onNavigate(id); }}><Icon size={17}/><span>{label}</span></button>)}
        </div>}
      </nav>}
    </div>
  </div>;
}
