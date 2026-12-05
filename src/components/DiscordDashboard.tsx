import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Bot, BookOpen, Gamepad2, Gem, RefreshCw, ShieldCheck, Terminal, ToggleLeft, Trophy, Zap } from 'lucide-react';

type RuntimeRecord = {
  platform?: string;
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
    title: 'Core game selector · /game',
    icon: Gamepad2,
    commands: [
      ['/game', 'Select one of 11 modes: RPS, roll, coinflip, guess, trivia, blackjack, slots, math, riddle, 8ball or exam'],
    ],
  },
  {
    title: 'Direct game commands & aliases',
    icon: Gamepad2,
    commands: [
      ['/rps', 'Rock Paper Scissors'],
      ['/roll', 'Dice roll'],
      ['/coinflip', 'Coin flip'],
      ['/flip', 'Coin flip alias'],
      ['/guess', 'Number guessing'],
      ['/trivia', 'Trivia challenge'],
      ['/blackjack', 'Blackjack'],
      ['/bj', 'Blackjack alias'],
      ['/slots', 'Slots'],
      ['/slot', 'Slots alias'],
      ['/math', 'Math challenge'],
      ['/riddle', 'Riddle challenge'],
      ['/8ball', 'Magic 8-Ball'],
      ['/8-ball', 'Magic 8-Ball alias'],
    ],
  },
  {
    title: 'Rewards & progression',
    icon: Trophy,
    commands: [
      ['/daily', 'Claim daily reward'],
      ['/work', 'Work for a reward'],
      ['/exam', 'Start the 20-question exam track'],
    ],
  },
  {
    title: 'Last Chamber',
    icon: ShieldCheck,
    commands: [
      ['/chamber', 'Open Last Chamber with action, wager and mode options'],
      ['/roulette', 'Last Chamber compatibility alias'],
      ['/lastchamber', 'Last Chamber compatibility alias'],
    ],
  },
  {
    title: 'Social Chaos',
    icon: Zap,
    commands: [
      ['/social', 'Open the Social Chaos menu'],
      ['/vibes', 'Social Chaos compatibility alias'],
      ['/socialgames', 'Social Chaos compatibility alias'],
      ['/rizz', 'Rizz game'],
      ['/simp', 'Simp game'],
      ['/clown', 'Clown game'],
      ['/aura', 'Aura game'],
      ['/npc', 'NPC game'],
      ['/delulu', 'Delulu game'],
      ['/menace', 'Menace game'],
      ['/grass', 'Touch grass game'],
      ['/bro', 'Bro game'],
      ['/roast', 'Roast game'],
      ['/compat', 'Compatibility game'],
      ['/compatibility', 'Compatibility command alias'],
      ['/ship', 'Ship two members'],
      ['/battle', 'Pair battle'],
    ],
  },
  {
    title: 'ECLIPSE RPG',
    icon: Gem,
    commands: [
      ['/rpg', 'Run an RPG command using command:<mode> and an optional target'],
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
  return String(record.state || (record.enabled ? 'RUNNING' : 'STOPPED')).toUpperCase();
}

function isRunning(record?: RuntimeRecord | null) {
  return record?.state === 'RUNNING' || (record?.enabled === true && !record?.state);
}

function isTransitioning(record?: RuntimeRecord | null) {
  return record?.state === 'STARTING' || record?.state === 'STOPPING';
}

export default function DiscordDashboard({ request, role }: Props) {
  const [runtime, setRuntime] = useState<RuntimeRecord | null>(null);
  const [messengerRuntime, setMessengerRuntime] = useState<RuntimeRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<'overview' | 'commands' | 'games' | 'rpg' | 'runtime'>('overview');
  const [search, setSearch] = useState('');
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

  return <section className="space-y-4">
    <header className="rounded-2xl border border-white/10 bg-[#100d12] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-indigo-300/20 bg-indigo-400/10 text-indigo-200"><Bot size={21}/></div>
          <div>
            <p className="text-[9px] uppercase tracking-[.22em] text-indigo-200/65">ECLIPSE / platform workspace</p>
            <h2 className="mt-1 text-xl font-semibold text-white">Discord Dashboard</h2>
            <p className="mt-1 text-xs text-white/45">Discord commands, games, RPG and runtime controls — separate from Messenger.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2">
          <span className={'h-2 w-2 rounded-full ' + (isRunning(runtime) && runtime?.healthy !== false ? 'bg-emerald-400' : 'bg-white/25')}/>
          <div><p className="text-[9px] uppercase tracking-wider text-white/35">Discord runtime</p><p className="text-xs font-semibold text-white/80">{loading ? 'CHECKING…' : stateLabel(runtime)}</p></div>
        </div>
      </div>
      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Discord dashboard sections">
        {tabs.map(([id, label, Icon]) => <button key={id} type="button" onClick={() => setSection(id)} className={'inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[10px] font-semibold transition ' + (section === id ? 'border-indigo-300/35 bg-indigo-300/10 text-indigo-100' : 'border-white/10 bg-white/[.025] text-white/50 hover:text-white/80')}>
          <Icon size={13}/>{label}
        </button>)}
      </nav>
    </header>

    {section === 'overview' && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-xl border border-white/10 bg-white/[.035] p-4"><p className="text-[9px] uppercase tracking-[.16em] text-white/35">Runtime state</p><p className="mt-2 text-lg font-semibold text-white">{stateLabel(runtime)}</p><p className="mt-1 text-[10px] text-white/35">Actual Discord child-process state</p></article>
        <article className="rounded-xl border border-white/10 bg-white/[.035] p-4"><p className="text-[9px] uppercase tracking-[.16em] text-white/35">Desired state</p><p className="mt-2 text-lg font-semibold text-white">{runtime?.desiredEnabled ? 'ON' : 'OFF'}</p><p className="mt-1 text-[10px] text-white/35">Persisted Discord startup preference</p></article>
        <article className="rounded-xl border border-white/10 bg-white/[.035] p-4"><p className="text-[9px] uppercase tracking-[.16em] text-white/35">Gateway health</p><p className="mt-2 text-lg font-semibold text-white">{runtime?.healthy === true ? 'HEALTHY' : runtime?.healthy === false ? 'DEGRADED' : 'UNKNOWN'}</p><p className="mt-1 text-[10px] text-white/35">Reported by the supervised runtime</p></article>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-[9px] uppercase tracking-[.18em] text-white/35">Discord controls</p><h3 className="mt-1 text-sm font-semibold text-white/85">Manage Discord independently</h3><p className="mt-1 max-w-xl text-[10px] leading-5 text-white/40">Starting or stopping Discord does not stop Messenger, the shared dashboard, or the shared database connection.</p></div>
          <button type="button" onClick={() => void toggleDiscord()} disabled={!canManage || busy || isTransitioning(runtime) || !runtime?.can_toggle} className="rounded-lg border border-indigo-300/25 bg-indigo-400/10 px-4 py-2.5 text-[10px] font-bold tracking-wide text-indigo-100 disabled:cursor-not-allowed disabled:opacity-40">{busy || isTransitioning(runtime) ? 'PLEASE WAIT…' : isRunning(runtime) ? 'TURN DISCORD OFF' : 'TURN DISCORD ON'}</button>
        </div>
        {runtime?.error || runtime?.lastError ? <p className="mt-3 rounded-lg border border-rose-300/15 bg-rose-300/[.06] p-3 text-[10px] text-rose-200">{runtime.error || runtime.lastError}</p> : null}
        {runtime?.note ? <p className="mt-3 text-[10px] text-amber-200/70">{runtime.note}</p> : null}
        <p className="mt-3 text-[10px] text-white/40" role="status">{notice}</p>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
        <div className="flex items-center gap-2"><BookOpen size={15} className="text-indigo-200"/><h3 className="text-sm font-semibold text-white/80">Discord command coverage</h3></div>
        <p className="mt-2 text-xs text-white/45">Shared game catalogue entries have Discord slash-command equivalents, including Last Chamber, Social Chaos and the ECLIPSE RPG bridge.</p>
        <button type="button" onClick={() => setSection('commands')} className="mt-3 text-[10px] font-semibold text-indigo-200">Browse Discord commands →</button>
      </div>
    </>}

    {section === 'commands' && <div className="rounded-xl border border-white/10 bg-white/[.025] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[.18em] text-white/35">slash command directory</p><h3 className="mt-1 text-sm font-semibold text-white/85">Discord commands</h3></div><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search commands…" className="w-full max-w-xs rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none focus:border-indigo-300/40"/></div>
      <div className="mt-4 space-y-4">
        {filteredGroups.map(group => { const Icon = group.icon; return <section key={group.title}><div className="mb-2 flex items-center gap-2 text-indigo-100/75"><Icon size={14}/><h4 className="text-[10px] font-bold uppercase tracking-[.14em]">{group.title}</h4></div><div className="grid gap-2 sm:grid-cols-2">{group.commands.map(([command, description]) => <div key={command} className="flex items-start justify-between gap-3 rounded-lg border border-white/[.07] bg-black/20 px-3 py-2.5"><code className="text-[10px] font-semibold text-white/80">{command}</code><span className="text-right text-[10px] text-white/40">{description}</span></div>)}</div></section>; })}
        {!filteredGroups.length && <p className="py-8 text-center text-xs text-white/35">No commands match that search.</p>}
      </div>
    </div>}

    {section === 'games' && <div className="rounded-xl border border-white/10 bg-white/[.025] p-4"><p className="text-[9px] uppercase tracking-[.18em] text-white/35">discord game systems</p><h3 className="mt-1 text-sm font-semibold text-white/85">Games & modes</h3><div className="mt-4 grid gap-3 sm:grid-cols-2">{COMMAND_GROUPS.filter(group => group.title !== 'ECLIPSE RPG').map(group => { const Icon = group.icon; return <article key={group.title} className="rounded-xl border border-white/[.08] bg-black/20 p-3"><div className="flex items-center gap-2 text-indigo-100/75"><Icon size={15}/><h4 className="text-[10px] font-bold uppercase tracking-wider">{group.title}</h4></div><p className="mt-2 text-[10px] leading-5 text-white/45">{group.commands.map(([command]) => command).join(' · ')}</p></article>; })}</div><p className="mt-4 text-[10px] text-white/35">Messenger and Discord use platform-native interactions. Discord uses slash commands, buttons and modals; the shared rules and persistence remain in the ECLIPSE core.</p></div>}

    {section === 'rpg' && <div className="rounded-xl border border-white/10 bg-white/[.025] p-4"><div className="flex items-center gap-2 text-indigo-100/75"><Gem size={16}/><h3 className="text-sm font-semibold text-white/85">ECLIPSE RPG on Discord</h3></div><p className="mt-2 text-xs text-white/45">Use <code className="text-indigo-100">/rpg command:&lt;mode&gt; [target]</code>. The Discord bridge forwards the selected mode to the existing RPG router while keeping Discord user and guild data scoped separately.</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{RPG_SYSTEMS.map(item => <div key={item} className="rounded-lg border border-white/[.07] bg-black/20 px-3 py-2.5 text-[10px] leading-5 text-white/65">{item}</div>)}</div></div>}

    {section === 'runtime' && <div className="rounded-xl border border-white/10 bg-white/[.025] p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[.18em] text-white/35">runtime diagnostics</p><h3 className="mt-1 text-sm font-semibold text-white/85">Discord process</h3></div><button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-[10px] text-white/65"><RefreshCw size={13}/> Refresh</button></div><dl className="mt-4 grid gap-2 sm:grid-cols-2">{[['State',stateLabel(runtime)],['Desired state',runtime?.desiredEnabled ? 'ON' : 'OFF'],['Enabled flag',String(runtime?.enabled ?? 'unknown')],['Healthy',String(runtime?.healthy ?? 'unknown')],['Can toggle',String(runtime?.can_toggle ?? false)],['Messenger state',stateLabel(messengerRuntime)]].map(([label,value]) => <div key={label} className="rounded-lg border border-white/[.07] bg-black/20 p-3"><dt className="text-[9px] uppercase tracking-wider text-white/35">{label}</dt><dd className="mt-1 text-xs font-semibold text-white/75">{value}</dd></div>)}</dl><p className="mt-3 text-[10px] text-white/40" role="status">{notice}</p><p className="mt-2 text-[10px] text-white/30">The Messenger state is shown for isolation visibility only. This panel's ON/OFF action targets Discord exclusively.</p></div>}
  </section>;
}
