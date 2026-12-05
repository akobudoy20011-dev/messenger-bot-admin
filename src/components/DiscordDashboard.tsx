import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Bot, BookOpen, Gamepad2, Gem, RefreshCw, ShieldCheck, Terminal, ToggleLeft, Trophy, Zap } from 'lucide-react';
import './DiscordDashboard.css';

type DiscordMetrics = {
  available?: boolean;
  stale?: boolean;
  observed_at?: string | null;
  guild_count?: number | null;
  member_count?: number | null;
  latency_ms?: number | null;
  command_count?: number | null;
  command_error_count?: number | null;
  registered_command_count?: number | null;
  active_game_sessions?: number | null;
  uptime_seconds?: number | null;
  gateway_connected?: boolean | null;
  connection_state?: string;
  commands?: Array<{ name: string; description: string }>;
  guilds?: Array<{
    id: string;
    name: string;
    member_count: number | null;
    commands_completed?: number;
    commands_failed?: number;
  }>;
};

type RuntimeRecord = {
  platform?: string;
  metrics?: DiscordMetrics;
  state?: string;
  enabled?: boolean;
  desiredEnabled?: boolean;
  healthy?: boolean | null;
  can_toggle?: boolean;
  error?: string | null;
  lastError?: string | null;
  note?: string;
};

type RuntimePayload = { messenger?: RuntimeRecord; discord?: RuntimeRecord };

type Props = {
  request: (path: string, method?: string, body?: unknown) => Promise<any>;
  role: 'owner' | 'operator' | 'viewer';
};

const COMMAND_GROUPS = [
  {
    title: 'Core games & player economy',
    icon: Gamepad2,
    commands: [
      ['/games', 'Game menu, rules and player status'],
      ['/balance', 'View your Discord-scoped ECLIPSE wallet'],
      ['/game', 'Shared game selector: RPS, roll, coinflip, guess, trivia, blackjack, slots, math, riddle, 8ball and exam'],
      ['/rps', 'Rock Paper Scissors'], ['/roll', 'Dice roll'], ['/coinflip', 'Coin flip'], ['/flip', 'Coin flip alias'],
      ['/guess', 'Number guessing'], ['/trivia', 'Trivia challenge'], ['/blackjack', 'Blackjack'], ['/bj', 'Blackjack alias'],
      ['/slots', 'Slots'], ['/slot', 'Slots alias'], ['/math', 'Math challenge'], ['/riddle', 'Riddle challenge'],
      ['/8ball', 'Magic 8-Ball'], ['/8-ball', 'Magic 8-Ball alias'],
    ],
  },
  {
    title: 'Rewards & progression',
    icon: Trophy,
    commands: [
      ['/daily', 'Claim daily reward'], ['/work', 'Work for a reward'], ['/exam', '20-question exam tracks and progress'],
    ],
  },
  {
    title: 'Last Chamber',
    icon: ShieldCheck,
    commands: [
      ['/chamber', 'Multiplayer Last Chamber lobbies, wagers, status and history'],
      ['/roulette', 'Last Chamber compatibility alias'], ['/lastchamber', 'Last Chamber compatibility alias'],
    ],
  },
  {
    title: 'Social Chaos',
    icon: Zap,
    commands: [
      ['/social', 'Social Chaos menu and rules'],
      ['/vibes', 'Social Chaos compatibility alias'], ['/socialgames', 'Social Chaos compatibility alias'],
      ['/rizz', 'Rizz game'], ['/simp', 'Simp game'], ['/clown', 'Clown game'], ['/aura', 'Aura game'],
      ['/npc', 'NPC game'], ['/delulu', 'Delulu game'], ['/menace', 'Menace game'], ['/grass', 'Touch grass game'],
      ['/bro', 'Bro game'], ['/roast', 'Roast game'], ['/compat', 'Compatibility game'],
      ['/compatibility', 'Compatibility alias'], ['/ship', 'Ship two members'], ['/battle', 'Pair battle'],
    ],
  },
  {
    title: 'Automation & AI',
    icon: Zap,
    commands: [
      ['/banat', 'Start, stop or inspect Normal Spam, Dogmode and Custom Text queues'],
      ['/jaiden', 'Manage channel targets, rotation, countdown and personality lines'],
      ['/ai', 'Private ECLIPSE AI companion session'],
    ],
  },
  {
    title: 'Server management & moderation',
    icon: ShieldCheck,
    commands: [
      ['/automod', 'Configure Discord message-flood protection'],
      ['/raidguard', 'Configure opt-in join-raid protection'],
      ['/moderate', 'Warn, timeout, kick or ban members with permission checks'],
      ['/warnings', 'View persisted moderation warnings'], ['/unban', 'Unban by Discord user ID'],
    ],
  },
  {
    title: 'ECLIPSE RPG',
    icon: Gem,
    commands: [
      ['/rpg', 'Full shared RPG router: characters, classes, combat, quests, dungeons, guilds, raids, crafting and world systems'],
    ],
  },
  {
    title: 'Messenger parity gaps · not registered in Discord',
    icon: Terminal,
    commands: [
      ['.setnn', 'Messenger mass-nickname automation is not yet implemented as a Discord command. Do not run this in Discord.'],
      ['.removenn', 'Messenger nickname cleanup is not yet implemented as a Discord command.'],
    ],
  },
] as const;

const RPG_SYSTEMS = [
  'Character creation, classes, subclasses and progression',
  'Skills, spells, affinities and special moves',
  'Combat, bosses, dungeons and world events',
  'Inventory, equipment, pets, companions and crafting',
  'Exploration, regions, quests, maps, seasons and weather',
  'Property, buildings, kingdoms, diplomacy and armies',
  'Guilds, raids, marches, scouting, sieges and ambushes',
  'Discord-scoped identities and guild/DM world scopes',
];

function stateLabel(record?: RuntimeRecord | null) {
  if (!record) return 'UNKNOWN';
  if (record.state === 'RUNNING' && record.healthy === false) return 'DISCONNECTED';
  return String(record.state || (record.enabled ? 'RUNNING' : 'STOPPED')).toUpperCase();
}

function isRunning(record?: RuntimeRecord | null) {
  return (record?.state === 'RUNNING' && record.healthy !== false) ||
    (record?.enabled === true && !record?.state && record.healthy !== false);
}

function isTransitioning(record?: RuntimeRecord | null) {
  return record?.state === 'STARTING' || record?.state === 'STOPPING';
}

function formatDuration(seconds?: number | null) {
  if (!Number.isFinite(seconds) || seconds == null) return '—';
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return days ? days + 'd ' + hours + 'h' : hours ? hours + 'h ' + minutes + 'm' : minutes + 'm';
}

export default function DiscordDashboard({ request, role }: Props) {
  const [runtime, setRuntime] = useState<RuntimeRecord | null>(null);
  const [messengerRuntime, setMessengerRuntime] = useState<RuntimeRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<'overview' | 'commands' | 'games' | 'rpg' | 'runtime'>('overview');
  const [search, setSearch] = useState('');
  const [selectedGuildId, setSelectedGuildId] = useState('');
  const [notice, setNotice] = useState('Loading Discord runtime status…');
  const canManage = role === 'owner';

  const refresh = useCallback(async () => {
    try {
      const payload = await request('/api/dashboard/platform-runtime') as RuntimePayload;
      setRuntime(payload.discord || null);
      setMessengerRuntime(payload.messenger || null);
      setNotice('Runtime status synced from ECLIPSE.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load platform runtime status.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const toggleDiscord = async () => {
    if (!canManage || busy) return;
    const enable = !isRunning(runtime);
    const action = enable ? 'start' : 'stop';
    const confirmed = window.confirm(
      (enable ? 'Start' : 'stop') +
      ' the Discord runtime? Messenger will remain ' +
      (isRunning(messengerRuntime) ? 'running' : 'in its current state') +
      ', and the dashboard will stay online.'
    );
    if (!confirmed) return;
    setBusy(true);
    setNotice(enable ? 'Discord is starting…' : 'Discord is stopping…');
    try {
      await request('/api/dashboard/platform-runtime/discord', 'POST', { enabled: enable });
      await refresh();
      setNotice(enable ? 'Discord start requested. Status will update after gateway readiness.' : 'Discord stop requested. Messenger is untouched.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not change Discord runtime state.');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const metrics = runtime?.metrics;
  const liveCommands = metrics?.commands || [];
  const selectedGuild = metrics?.guilds?.find(guild => guild.id === selectedGuildId) || metrics?.guilds?.[0] || null;
  const filteredLiveCommands = liveCommands.filter(command =>
    !search.trim() || (command.name + ' ' + command.description).toLowerCase().includes(search.trim().toLowerCase())
  );

  const filteredGroups = useMemo(() => COMMAND_GROUPS.map(group => ({
    ...group,
    commands: group.commands.filter(([command, description]) =>
      !search.trim() || (command + ' ' + description).toLowerCase().includes(search.trim().toLowerCase())
    ),
  })).filter(group => group.commands.length), [search]);

  const tabs = [
    ['overview', 'Overview', Activity],
    ['commands', 'Commands', Terminal],
    ['games', 'Games & Modes', Gamepad2],
    ['rpg', 'RPG', Gem],
    ['runtime', 'Runtime', ToggleLeft],
  ] as const;

  return <section className="dd-workspace">
    <header className="dd-header">
      <div className="dd-brand">
        <div className="dd-brand-mark"><Bot size={22}/></div>
        <div className="dd-brand-copy">
          <p className="dd-kicker">ECLIPSE <span>/</span> PLATFORM WORKSPACE</p>
          <h2>Discord Control Center</h2>
          <p>Commands, games, RPG systems and runtime management</p>
        </div>
      </div>
      <div className="dd-header-actions">
        <div className={'dd-live-pill ' + (isRunning(runtime) && runtime?.healthy !== false ? 'is-live' : '')}>
          <span />
          <div><small>DISCORD RUNTIME</small><b>{loading ? 'CHECKING…' : stateLabel(runtime)}</b></div>
        </div>
        <button type="button" className="dd-icon-button" onClick={() => void refresh()} aria-label="Refresh Discord status" title="Refresh status"><RefreshCw size={16}/></button>
      </div>
    </header>

    <nav className="dd-tabs" aria-label="Discord dashboard sections">
      {tabs.map(([id, label, Icon]) => <button key={id} type="button" onClick={() => setSection(id)} aria-current={section === id ? 'page' : undefined} className={section === id ? 'is-active' : ''}>
        <Icon size={15}/><span>{label}</span>
      </button>)}
    </nav>

    {section === 'overview' && <>
      <section className="dd-hero">
        <div className="dd-hero-copy">
          <p className="dd-kicker">PLATFORM OVERVIEW</p>
          <h1>Your Discord workspace.</h1>
          <p>Manage the Discord runtime independently while ECLIPSE keeps Messenger and shared services online.</p>
          <div className="dd-hero-meta"><span className={isRunning(runtime) && runtime?.healthy !== false ? 'is-online' : ''}/>{loading ? 'Checking gateway state' : stateLabel(runtime)}<i/>Auto-sync every 5 seconds</div>
        </div>
        <div className="dd-hero-action">
          <div className="dd-orbit"><Bot size={34}/></div>
          <span>DISCORD PLATFORM</span>
          <strong>{isRunning(runtime) ? 'Active workspace' : 'Ready when you are'}</strong>
          <button type="button" onClick={() => void toggleDiscord()} disabled={!canManage || busy || isTransitioning(runtime) || !runtime?.can_toggle} className={isRunning(runtime) ? 'dd-power-button is-on' : 'dd-power-button'}>
            <Zap size={15}/>{busy || isTransitioning(runtime) ? 'PLEASE WAIT…' : isRunning(runtime) ? 'TURN DISCORD OFF' : 'TURN DISCORD ON'}
          </button>
          {!canManage && <small>Owner access is required to control runtime.</small>}
          {runtime?.error || runtime?.lastError ? <small className="dd-error">{runtime.error || runtime.lastError}</small> : null}
        </div>
      </section>

      <div className="dd-section-heading"><div><p className="dd-kicker">LIVE SNAPSHOT</p><h3>System at a glance</h3></div><span className={'dd-sync-label ' + (metrics?.stale || metrics?.gateway_connected === false ? 'is-stale' : '')}><span/>{metrics?.gateway_connected === false ? 'GATEWAY DISCONNECTED' : metrics?.stale ? 'STALE TELEMETRY' : metrics?.available ? 'LIVE TELEMETRY' : 'WAITING FOR TELEMETRY'}</span></div>
      <div className="dd-stat-grid">
        <article className="dd-stat-card"><div className="dd-stat-icon"><Activity size={17}/></div><p>RUNTIME STATE</p><strong>{loading ? '—' : stateLabel(runtime)}</strong><small>Discord child process</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><ToggleLeft size={17}/></div><p>DESIRED STATE</p><strong>{runtime?.desiredEnabled ? 'ON' : 'OFF'}</strong><small>Persisted startup preference</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><ShieldCheck size={17}/></div><p>GATEWAY LATENCY</p><strong>{metrics?.latency_ms == null ? '—' : Math.round(metrics.latency_ms) + ' ms'}</strong><small>Discord heartbeat round trip</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><Gamepad2 size={17}/></div><p>CONNECTED SERVERS</p><strong>{metrics?.guild_count ?? '—'}</strong><small>Guilds visible to the bot</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><Bot size={17}/></div><p>MEMBER TOTAL</p><strong>{metrics?.member_count == null ? '—' : metrics.member_count.toLocaleString()}</strong><small>Cached Discord member totals</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><Terminal size={17}/></div><p>REGISTERED COMMANDS</p><strong>{metrics?.registered_command_count ?? '—'}</strong><small>Live slash-command registry</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><ShieldCheck size={17}/></div><p>COMMAND FAILURES</p><strong className={metrics?.command_error_count ? 'dd-bad' : 'dd-good'}>{metrics?.command_error_count ?? '—'}</strong><small>Since Discord process start</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><Zap size={17}/></div><p>ACTIVE GAME SESSIONS</p><strong>{metrics?.active_game_sessions ?? '—'}</strong><small>Currently open interactions</small></article>
        <article className="dd-stat-card"><div className="dd-stat-icon"><Activity size={17}/></div><p>PROCESS UPTIME</p><strong>{formatDuration(metrics?.uptime_seconds)}</strong><small>Current Discord child process</small></article>
      </div>
      {metrics?.observed_at && <p className="dd-footnote">Last telemetry heartbeat: {new Date(metrics.observed_at).toLocaleTimeString()} · {metrics.stale ? 'Waiting for a fresh heartbeat' : 'Updated automatically every 10 seconds'}</p>}

      <div className="dd-content-grid">
        <article className="dd-panel dd-feature-panel">
          <div className="dd-panel-heading"><div className="dd-panel-icon"><BookOpen size={17}/></div><div><p className="dd-kicker">COMMAND LIBRARY</p><h3>Built for Discord interactions</h3></div></div>
          <p>Browse slash commands for the shared game catalogue, Last Chamber, Social Chaos and the ECLIPSE RPG bridge.</p>
          <button type="button" className="dd-text-link" onClick={() => setSection('commands')}>Explore command directory <span>→</span></button>
        </article>
        <article className="dd-panel dd-feature-panel">
          <div className="dd-panel-heading"><div className="dd-panel-icon"><Gamepad2 size={17}/></div><div><p className="dd-kicker">GAMES & MODES</p><h3>One shared ECLIPSE core</h3></div></div>
          <p>Platform-native slash commands, buttons and modals with shared rules and persistence.</p>
          <button type="button" className="dd-text-link" onClick={() => setSection('games')}>View games and modes <span>→</span></button>
        </article>
      </div>
      <div className="dd-notice" role="status"><span className="dd-notice-dot"/>{notice}</div>
    </>}

    {section === 'commands' && <section className="dd-panel">
      <div className="dd-section-heading dd-inner-heading"><div><p className="dd-kicker">SLASH COMMAND DIRECTORY</p><h3>Discord commands</h3><p>Find a command or browse by system.</p></div><label className="dd-search"><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search commands…" aria-label="Search Discord commands"/></label></div>
      {metrics?.available && <section className="dd-command-group dd-live-command-registry">
        <div className="dd-group-title"><span><Terminal size={15}/></span><h4>Live registered slash commands</h4><i>{filteredLiveCommands.length} / {liveCommands.length}</i></div>
        <div className="dd-command-grid">{filteredLiveCommands.map(command => <article className="dd-command-row" key={command.name}><code>/{command.name}</code><span>{command.description || 'Registered Discord application command'}</span></article>)}</div>
        {!filteredLiveCommands.length && <p className="dd-empty">No live commands match that search.</p>}
      </section>}
      <div className="dd-command-groups">
        {filteredGroups.map(group => { const Icon = group.icon; return <section className="dd-command-group" key={group.title}>
          <div className="dd-group-title"><span><Icon size={15}/></span><h4>{group.title}</h4><i>{group.commands.length} {group.commands.length === 1 ? 'COMMAND' : 'COMMANDS'}</i></div>
          <div className="dd-command-grid">{group.commands.map(([command, description]) => <article className="dd-command-row" key={command}><code>{command}</code><span>{description}</span></article>)}</div>
        </section>; })}
        {!filteredGroups.length && <p className="dd-empty">No commands match that search.</p>}
      </div>
    </section>}

    {section === 'games' && <section className="dd-panel">
      <div className="dd-section-heading dd-inner-heading"><div><p className="dd-kicker">INTERACTIVE SYSTEMS</p><h3>Games & modes</h3><p>Discord-native entry points backed by the shared ECLIPSE game systems.</p></div></div>
      {metrics?.guilds?.length ? <div className="dd-server-picker">
        <label htmlFor="dd-guild-select">SERVER WORKSPACE</label>
        <select id="dd-guild-select" value={selectedGuild?.id || ''} onChange={event => setSelectedGuildId(event.target.value)}>
          {metrics.guilds.map(guild => <option key={guild.id} value={guild.id}>{guild.name}</option>)}
        </select>
        {selectedGuild && <>
          <div className="dd-server-summary"><strong>{selectedGuild.name}</strong><span>{selectedGuild.member_count == null ? 'Member count unavailable' : selectedGuild.member_count.toLocaleString() + ' cached members'}</span></div>
          <div className="dd-server-activity">
            <div><span>COMMANDS COMPLETED</span><strong>{(selectedGuild.commands_completed ?? 0).toLocaleString()}</strong></div>
            <div><span>COMMAND FAILURES</span><strong className={selectedGuild.commands_failed ? 'dd-bad' : 'dd-good'}>{(selectedGuild.commands_failed ?? 0).toLocaleString()}</strong></div>
          </div>
        </>}
      </div> : <div className="dd-notice"><span className="dd-notice-dot"/>{metrics?.available ? 'The bot has not reported any connected servers.' : 'Server details appear when Discord sends its first live telemetry heartbeat.'}</div>}
      <div className="dd-game-grid">{COMMAND_GROUPS.filter(group => ['Core games & player economy', 'Rewards & progression', 'Last Chamber', 'Social Chaos'].includes(group.title)).map(group => { const Icon = group.icon; return <article className="dd-game-card" key={group.title}>
        <div className="dd-game-icon"><Icon size={18}/></div><div className="dd-game-title"><h4>{group.title}</h4><span>{group.commands.length} entries</span></div>
        <p>{group.commands.map(([command]) => command).join(' · ')}</p>
        <small className="dd-game-availability">Command catalogue · configuration remains in Discord</small>
      </article>; })}</div>
      <div className="dd-callout"><ShieldCheck size={17}/><p><strong>Shared rules, platform-native controls.</strong> Messenger and Discord use their own interaction surfaces while the shared ECLIPSE core owns game rules and persistence.</p></div>
    </section>}

    {section === 'rpg' && <section className="dd-panel">
      <div className="dd-rpg-hero"><div className="dd-rpg-emblem"><Gem size={25}/></div><div><p className="dd-kicker">ROLE-PLAYING SYSTEM</p><h3>ECLIPSE RPG</h3><p>Run the shared RPG router through Discord slash commands.</p></div></div>
      <div className="dd-rpg-command"><span>ENTRY COMMAND</span><code>/rpg command:&lt;mode&gt; [target]</code></div>
      <div className="dd-section-heading dd-inner-heading"><div><p className="dd-kicker">SYSTEM MODULES</p><h3>Explore the RPG world</h3></div><span className="dd-count">{RPG_SYSTEMS.length} SYSTEMS</span></div>
      <div className="dd-rpg-grid">{RPG_SYSTEMS.map((item, index) => <article key={item} className="dd-rpg-item"><span>{String(index + 1).padStart(2, '0')}</span><p>{item}</p></article>)}</div>
      <div className="dd-rpg-health">
        <div><span>RPG BRIDGE</span><strong className={liveCommands.some(command => command.name === 'rpg') ? 'dd-good' : ''}>{liveCommands.some(command => command.name === 'rpg') ? 'REGISTERED' : metrics?.available ? 'NOT REPORTED' : 'WAITING FOR TELEMETRY'}</strong></div>
        <div><span>ACTIVE RPG SESSIONS</span><strong>{metrics?.active_game_sessions ?? '—'}</strong></div>
      </div>
      <p className="dd-footnote">This view currently reports runtime and command availability. Player editing, inventory changes, quest administration and economy adjustments are not exposed by the current dashboard API, so no simulated controls are shown. Discord identities and guild/DM world scopes remain isolated from Messenger player records.</p>
    </section>}

    {section === 'runtime' && <section className="dd-panel">
      <div className="dd-section-heading dd-inner-heading"><div><p className="dd-kicker">PROCESS SUPERVISION</p><h3>Discord runtime</h3><p>Inspect platform state and confirm Messenger isolation.</p></div><button type="button" className="dd-secondary-button" onClick={() => void refresh()}><RefreshCw size={14}/> Refresh</button></div>
      <div className="dd-runtime-banner"><span className={isRunning(runtime) && runtime?.healthy !== false ? 'is-online' : ''}/><div><small>ACTUAL PROCESS STATE</small><strong>{stateLabel(runtime)}</strong></div><div className="dd-runtime-banner-side"><small>DESIRED STATE</small><strong>{runtime?.desiredEnabled ? 'ON' : 'OFF'}</strong></div><div className="dd-runtime-banner-side"><small>TELEMETRY</small><strong>{metrics?.stale ? 'STALE' : metrics?.available ? 'LIVE' : 'WAITING'}</strong></div></div>
      <dl className="dd-runtime-grid">{[['Enabled flag',String(runtime?.enabled ?? 'unknown')],['Gateway healthy',String(runtime?.healthy ?? 'unknown')],['Can toggle',String(runtime?.can_toggle ?? false)],['Messenger state',stateLabel(messengerRuntime)]].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="dd-runtime-controls"><div><p className="dd-kicker">INDEPENDENT CONTROL</p><h4>Manage Discord only</h4><p>Changing this control never stops Messenger, the shared dashboard or the shared database connection.</p></div><button type="button" onClick={() => void toggleDiscord()} disabled={!canManage || busy || isTransitioning(runtime) || !runtime?.can_toggle} className="dd-power-button">{busy || isTransitioning(runtime) ? 'PLEASE WAIT…' : isRunning(runtime) ? 'TURN DISCORD OFF' : 'TURN DISCORD ON'}</button></div>
      {runtime?.error || runtime?.lastError ? <p className="dd-error-box">{runtime.error || runtime.lastError}</p> : null}
      {runtime?.note ? <p className="dd-footnote">{runtime.note}</p> : null}
      <div className="dd-notice" role="status"><span className="dd-notice-dot"/>{notice}</div>
      <p className="dd-footnote">The Messenger state is displayed for isolation visibility only. This panel's ON/OFF action targets Discord exclusively.</p>
    </section>}
  </section>;
}
