import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  ChevronRight,
  CircleDollarSign,
  Gamepad2,
  Gem,
  HeartPulse,
  LayoutDashboard,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  MessageCircle,
  Music2,
  Radar,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import GalaxyCanvas, { type GalaxyNodeId } from '@/components/GalaxyCanvas';
import Dashboard, { type DashboardPage } from './Dashboard';
import ConnectionCard from '@/components/ConnectionCard';
import SessionCard from '@/components/SessionCard';
import BotStatusCard from '@/components/BotStatusCard';
import LogsPanel from '@/components/LogsPanel';
import CommandPalette from '@/components/CommandPalette';
import LiveEventFeed from '@/components/LiveEventFeed';
import OperationsHub from '@/components/OperationsHub';
import AnalyticsSurface from '@/components/AnalyticsSurface';
import OverviewSurface from '@/components/OverviewSurface';
import type { BotLog, BotState, DashboardAnalytics, DashboardEvent, DashboardRuntime, DashboardSnapshot, DashboardUserInspector, LogLevel } from '@/types';

function resolveBotApiUrl(value: unknown): string {
  const url = String(value || '').trim().replace(/\/+$/, '');
  // Never treat the documentation placeholder as a configured production API.
  if (!url || /your-bot-b-api\.onrender\.com/i.test(url) || /^(?:https?:\/\/)?(?:example\.com|placeholder)(?:\/|$)/i.test(url)) {
    return '';
  }
  return url;
}

const BOT_CONFIG = {
  A: {
    label: 'Bot A · Main',
    apiUrl: resolveBotApiUrl(import.meta.env.VITE_BOT_A_API || 'https://mess-bot-volq.onrender.com'),
  },
  B: {
    label: 'Bot B · Secondary',
    apiUrl: resolveBotApiUrl(import.meta.env.VITE_BOT_B_API),
  },
} as const;
type BotId = keyof typeof BOT_CONFIG;
const ACTIVE_BOT_STORAGE = 'eclipse_active_bot';
const botKeyStorage = (botId: BotId) => `eclipse_dashboard_key:${botId.toLowerCase()}`;
const activeBotId = (): BotId => sessionStorage.getItem(ACTIVE_BOT_STORAGE) === 'B' ? 'B' : 'A';
const activeApiUrl = () => BOT_CONFIG[activeBotId()].apiUrl ? `/bot-api/${activeBotId()}` : '';
const dashboardKeyStorage = () => botKeyStorage(activeBotId());
const logStorageKey = () => `eclipse_dashboard_logs:${activeBotId().toLowerCase()}`;

async function eclipseApi(path: string, method = 'GET', dashboardKey = '', body?: unknown) {
  const apiBase = activeApiUrl();
  if (!apiBase) throw new Error(`API URL for ${BOT_CONFIG[activeBotId()].label} is not configured.`);

  const key = dashboardKey || sessionStorage.getItem(dashboardKeyStorage()) || '';
  const response = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-ECLIPSE-DASHBOARD-KEY': key,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      window.dispatchEvent(new CustomEvent('eclipse-dashboard-auth-invalid', { detail: { status: response.status } }));
      throw new Error('Dashboard key was rejected. Enter the current dashboard key to reconnect.');
    }
    if (response.status === 404) { const envName = activeBotId() === 'A' ? 'VITE_BOT_A_API' : 'VITE_BOT_B_API'; throw new Error(`The selected ${BOT_CONFIG[activeBotId()].label} API does not provide this route. Check ${envName} points to the bot's mess-bot service (not the dashboard URL), and deploy a compatible mess-bot revision.`); }
    throw new Error(String(payload.error || `ECLIPSE API returned ${response.status}`));
  }
  return payload;
}

const DEFAULT_STATE: BotState = {
  id: 1,
  facebook_connected: false,
  facebook_user_name: null,
  session_active: false,
  bot_running: false,
  login_in_progress: false,
  login_error: null,
  last_connected_at: null,
  last_disconnected_at: null,
  updated_at: new Date().toISOString(),
};

function loadStoredLogs(): BotLog[] {
  try {
    const raw = localStorage.getItem(logStorageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as BotLog[]).slice(0, 200) : [];
  } catch {
    return [];
  }
}

function persistLogs(logs: BotLog[]) {
  try {
    localStorage.setItem(logStorageKey(), JSON.stringify(logs.slice(0, 200)));
  } catch {
    // Local logs are best-effort.
  }
}

function normalizeSessionExport(value: unknown): unknown {
  let current = value;

  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current === 'string') {
      const text = current.trim();
      if (!text) throw new Error('The selected session file is empty.');
      try {
        current = JSON.parse(text) as unknown;
        continue;
      } catch {
        return text;
      }
    }

    if (Array.isArray(current)) {
      if (!current.length) throw new Error('The selected session file contains no cookies.');
      return current;
    }

    if (current && typeof current === 'object') {
      const record = current as Record<string, unknown>;
      const nestedKey = ['appState', 'cookies', 'data'].find((key) => key in record);
      if (nestedKey) {
        current = record[nestedKey];
        continue;
      }
    }

    break;
  }

  throw new Error('Use a Facebook cookie export: an array, a wrapped export, or a cookie-header text file.');
}

const NAV: Array<{ id: GalaxyNodeId; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'messenger', label: 'Messenger', icon: MessageCircle },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'economy', label: 'Economy', icon: CircleDollarSign },
  { id: 'rpg', label: 'RPG', icon: Gem },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'moderation', label: 'Moderation', icon: ShieldCheck },
  { id: 'music', label: 'Music', icon: Music2 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'logs', label: 'Logs', icon: ScrollText },
  { id: 'health', label: 'Bot Health', icon: HeartPulse },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MODULES: Record<Exclude<GalaxyNodeId, 'overview' | 'messenger' | 'logs' | 'health' | 'settings'>, {
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
}> = {
  users: {
    eyebrow: 'identity layer',
    title: 'Users',
    description: 'A single place for ECLIPSE player identity, activity, progression and history.',
    bullets: ['Messenger identity', 'Economy + XP snapshot', 'RPG character state', 'Moderation history'],
  },
  economy: {
    eyebrow: 'circulation layer',
    title: 'Economy',
    description: 'Wallet, bank, transactions and future economy analytics live behind this surface.',
    bullets: ['Wallet / bank balances', 'Transactions', 'Daily + work progression', 'Suspicious activity'],
  },
  rpg: {
    eyebrow: 'world layer',
    title: 'ECLIPSE RPG',
    description: 'The dashboard mirrors the RPG engine instead of treating it as a generic statistics page.',
    bullets: ['World + regions + weather', 'Classes + skills + spells', 'Guilds + companions + forge', 'Kingdoms + armies + bosses'],
  },
  games: {
    eyebrow: 'arcade layer',
    title: 'Games',
    description: 'Persistent game analytics without touching the existing game logic.',
    bullets: ['Blackjack', 'Trivia / riddles / math', 'RPS / slots / coinflip', 'XP + economy flow'],
  },
  moderation: {
    eyebrow: 'watch layer',
    title: 'Moderation',
    description: 'A live control surface for automod, warnings, spam and moderation events.',
    bullets: ['Spam + raid signals', 'Warnings / mutes / bans', 'AI classification', 'Thread controls'],
  },
  music: {
    eyebrow: 'audio layer',
    title: 'Music',
    description: 'A clean operational surface for the ECLIPSE music pipeline and queue.',
    bullets: ['Searching / preparing', 'Downloading / playback', 'Queue state', 'Failure + cancellation events'],
  },
  analytics: {
    eyebrow: 'signal layer',
    title: 'Analytics',
    description: 'The future reporting layer for the bot, RPG and economy.',
    bullets: ['Activity trends', 'Economy circulation', 'RPG progression', 'System performance'],
  },
};

function SectionIcon({ id }: { id: GalaxyNodeId }) {
  const item = NAV.find((entry) => entry.id === id);
  const Icon = item?.icon || Activity;
  return <Icon size={17} strokeWidth={1.8} />;
}

function toNumber(value: number | string | null | undefined) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatCount(value: number | string | null | undefined) {
  return toNumber(value).toLocaleString();
}

function formatDate(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  const date = new Date(Number(value) || value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function formatBytes(value: unknown) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

function formatDuration(seconds: unknown) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days) return days + 'd ' + hours + 'h ' + minutes + 'm';
  if (hours) return hours + 'h ' + minutes + 'm ' + secs + 's';
  if (minutes) return minutes + 'm ' + secs + 's';
  return secs + 's';
}

function runtimeRecord(value: Record<string, unknown> | null | undefined) {
  return value || {};
}

function ModuleDataSurface({
  section,
  snapshot,
  runtime,
}: {
  section: GalaxyNodeId;
  snapshot: DashboardSnapshot | null;
  runtime: DashboardRuntime | null;
}) {
  if (section === 'health') {
    const rss = runtime?.memory?.rss;
    const heapUsed = runtime?.memory?.heapUsed;
    const heapTotal = runtime?.memory?.heapTotal;
    const metrics: Array<[string, string, string]> = [
      ['Database', runtime?.database === true ? 'Healthy' : runtime?.database === false ? 'Unavailable' : 'Checking', runtime?.database === true ? 'Connection check passed' : runtime?.database === false ? 'Latest check failed' : 'No result reported'],
      ['Process uptime', formatDuration(runtime?.uptime_seconds), 'Current process lifetime'],
      ['Node.js', runtime?.node_version || '—', 'Runtime version'],
      ['Resident memory', formatBytes(rss), 'RSS'],
      ['Heap used', formatBytes(heapUsed), 'V8 heap in use'],
      ['Heap capacity', formatBytes(heapTotal), 'Allocated V8 heap'],
    ];
    return (
      <div className="command-surface overflow-hidden">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[.22em] text-white/35">runtime diagnostics</p>
            <p className="mt-1 text-sm text-white/80">Bot health snapshot</p>
            <p className="mt-1 text-[10px] text-white/40">Values come from the bot's health endpoint. A missing value is shown as unavailable, not guessed.</p>
          </div>
          <span className={runtime?.database === true ? 'ops-health-pill is-good' : runtime?.database === false ? 'ops-health-pill is-bad' : 'ops-health-pill is-pending'}>
            {runtime?.database === true ? 'DATABASE HEALTHY' : runtime?.database === false ? 'DATABASE CHECK FAILED' : 'HEALTH CHECK PENDING'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
          {metrics.map(([label, value, detail]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-white/[.035] p-3">
              <p className="text-[9px] uppercase tracking-[.13em] text-white/40">{label}</p>
              <p className="mt-2 break-words text-sm font-semibold text-white/80">{value}</p>
              <p className="mt-1 text-[10px] leading-relaxed text-white/35">{detail}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="command-surface">
        <p className="text-xs text-white/40">Waiting for the ECLIPSE data bridge…</p>
      </div>
    );
  }

  const rowClass = "border-b border-white/5 last:border-0";
  const cellClass = "px-3 py-2.5 text-xs";

  if (section === 'users') {
    return (
      <div className="command-surface overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[9px] uppercase tracking-[.22em] text-white/25">live directory</p>
            <p className="mt-1 text-sm text-white/80">Recent ECLIPSE participants</p>
          </div>
          <span className="text-[10px] text-white/30">{formatCount(snapshot.users.total_users)} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px]">
            <thead><tr className="text-left text-[9px] uppercase tracking-[.16em] text-white/25">
              <th className={cellClass}>identity</th><th className={cellClass}>level</th><th className={cellClass}>wallet</th><th className={cellClass}>bank</th><th className={cellClass}>XP</th><th className={cellClass}>games</th>
            </tr></thead>
            <tbody>{snapshot.users.recent_users.map((user) => (
              <tr key={user.thread_id + ':' + user.user_id} className={rowClass}>
                <td className={cellClass}><div className="text-white/75">{user.display_name || user.user_id}</div><div className="text-[9px] text-white/25">{user.user_id}</div></td>
                <td className={cellClass}>{formatCount(user.level)}</td>
                <td className={cellClass}>{formatCount(user.balance)}</td>
                <td className={cellClass}>{formatCount(user.bank_balance)}</td>
                <td className={cellClass}>{formatCount(user.xp)}</td>
                <td className={cellClass}>{formatCount(user.games_played)} / {formatCount(user.wins)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'economy') {
    return (
      <div className="command-surface overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <div><p className="text-[9px] uppercase tracking-[.22em] text-white/25">ledger</p><p className="mt-1 text-sm text-white/80">Recent economy transactions</p></div>
          <span className="text-[10px] text-white/30">{formatCount(snapshot.economy.transaction_count)} total</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead><tr className="text-left text-[9px] uppercase tracking-[.16em] text-white/25">
              <th className={cellClass}>time</th><th className={cellClass}>user</th><th className={cellClass}>type</th><th className={cellClass}>amount</th><th className={cellClass}>description</th>
            </tr></thead>
            <tbody>{snapshot.economy.recent_transactions.map((tx) => (
              <tr key={String(tx.id)} className={rowClass}>
                <td className={cellClass}>{formatDate(tx.created_at)}</td>
                <td className={cellClass}>{tx.user_id}</td>
                <td className={cellClass}>{tx.type}</td>
                <td className={cellClass}>{formatCount(tx.amount)}</td>
                <td className={cellClass + " text-white/45"}>{tx.description || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'rpg') {
    return (
      <div className="grid gap-4 xl:grid-cols-[.7fr_.7fr_.8fr_1.4fr]">
        <div className="command-surface">
          <p className="text-[9px] uppercase tracking-[.22em] text-white/25">classes</p>
          <div className="mt-4 space-y-2">{snapshot.rpg.classes.map((item) => (
            <div key={item.character_class} className="flex justify-between text-xs"><span className="text-white/55">{item.character_class}</span><span className="text-white/80">{formatCount(item.count)}</span></div>
          ))}</div>
        </div>
        <div className="command-surface">
          <p className="text-[9px] uppercase tracking-[.22em] text-white/25">regions</p>
          <div className="mt-4 space-y-2">{snapshot.rpg.regions.map((item) => (
            <div key={item.region_id} className="flex justify-between text-xs"><span className="text-white/55">{item.region_id}</span><span className="text-white/80">{formatCount(item.count)}</span></div>
          ))}</div>
        </div>
        <div className="command-surface">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[9px] uppercase tracking-[.22em] text-white/25">guilds</p>
            <span className="text-[9px] text-white/25">{formatCount(snapshot.guilds.guilds)}</span>
          </div>
          <div className="mt-4 space-y-2">
            {snapshot.guilds.recent_guilds.length ? snapshot.guilds.recent_guilds.map((guild) => (
              <div key={String(guild.id)} className="rounded-xl border border-white/5 bg-white/[.02] px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[10px] text-white/65">{guild.name}</span>
                  <span className="text-[9px] text-white/35">Lv {formatCount(guild.level)}</span>
                </div>
                <div className="mt-1 flex justify-between text-[8px] text-white/20">
                  <span>{formatCount(guild.members)} members</span>
                  <span>{formatCount(guild.treasury)} treasury</span>
                </div>
              </div>
            )) : (
              <div className="text-[9px] leading-5 text-white/25">No guild records returned yet.</div>
            )}
          </div>
        </div>
        <div className="command-surface overflow-hidden">
          <div className="mb-4 flex items-center justify-between"><p className="text-[9px] uppercase tracking-[.22em] text-white/25">progression feed</p><span className="text-[10px] text-white/30">{formatCount(snapshot.rpg.players)} players</span></div>
          <div className="space-y-2">{snapshot.rpg.recent_players.map((player) => (
            <div key={player.thread_id + ':' + player.user_id} className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[.02] px-3 py-2.5">
              <div><p className="text-xs text-white/70">{player.user_id}</p><p className="text-[9px] text-white/25">{player.character_class} · {player.region_id}</p></div>
              <div className="text-right"><p className="text-xs text-white/75">Lv {formatCount(player.level)}</p><p className="text-[9px] text-white/25">renown {formatCount(player.renown)}</p></div>
            </div>
          ))}</div>
        </div>
      </div>
    );
  }

  if (section === 'games') {
    const rate = toNumber(snapshot.games.games_played) ? (toNumber(snapshot.games.wins) / toNumber(snapshot.games.games_played) * 100).toFixed(1) : '0.0';
    return (
      <div className="command-surface">
        <p className="text-[9px] uppercase tracking-[.22em] text-white/25">game engine telemetry</p>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['plays', formatCount(snapshot.games.games_played)],
            ['wins', formatCount(snapshot.games.wins)],
            ['players', formatCount(snapshot.games.players_with_games)],
            ['win rate', rate + '%'],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-white/5 bg-white/[.02] p-4"><p className="text-[9px] uppercase tracking-[.16em] text-white/25">{label}</p><p className="mt-2 text-lg text-white/80">{value}</p></div>)}
        </div>
        <p className="mt-4 text-[10px] text-white/25">Game logic remains in the Messenger bot; this surface only reads persisted counters.</p>
      </div>
    );
  }

  if (section === 'moderation') {
    return (
      <div className="command-surface overflow-hidden">
        <div className="mb-4"><p className="text-[9px] uppercase tracking-[.22em] text-white/25">automod feed</p><p className="mt-1 text-sm text-white/80">Recent moderation incidents</p></div>
        <div className="space-y-2">{snapshot.moderation.recent_incidents.map((incident) => (
          <div key={String(incident.id)} className="rounded-2xl border border-white/5 bg-white/[.02] p-3">
            <div className="flex items-center justify-between gap-3"><span className="text-xs text-white/70">{incident.category}</span><span className="text-[9px] uppercase tracking-[.15em] text-white/30">{incident.action} · severity {incident.severity}</span></div>
            <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-white/35"><span>user {incident.user_id}</span><span>confidence {Number(incident.confidence).toFixed(2)}</span><span>{formatDate(incident.created_at)}</span></div>
            {incident.reason && <p className="mt-2 text-[10px] leading-5 text-white/40">{incident.reason}</p>}
          </div>
        ))}</div>
      </div>
    );
  }

  if (section === 'music') {
    const music = runtime?.music || {};
    return (
      <div className="command-surface">
        <p className="text-[9px] uppercase tracking-[.22em] text-white/25">music pipeline</p>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['active jobs', formatCount(music.activeJobs as number)],
            ['pending', formatCount(music.pendingJobs as number)],
            ['downloads', formatCount(music.activeDownloads as number)],
            ['tracked GCs', formatCount(music.trackedGCs as number)],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-white/5 bg-white/[.02] p-4"><p className="text-[9px] uppercase tracking-[.16em] text-white/25">{label}</p><p className="mt-2 text-lg text-white/80">{value}</p></div>)}
        </div>
        <p className="mt-4 text-[10px] text-white/25">Music state is read directly from the live runtime queue; no duplicate queue exists in the dashboard.</p>
      </div>
    );
  }

  if (section === 'analytics') {
    return (
      <div className="command-surface">
        <p className="text-[9px] uppercase tracking-[.22em] text-white/25">system analytics</p>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['participants', formatCount(snapshot.users.total_users)],
            ['wallet + bank', formatCount(toNumber(snapshot.users.wallet_circulation) + toNumber(snapshot.users.bank_circulation))],
            ['RPG players', formatCount(snapshot.rpg.players)],
            ['economy tx', formatCount(snapshot.economy.transaction_count)],
            ['RPG inventory', formatCount(snapshot.rpg.inventory_items)],
            ['equipment', formatCount(snapshot.rpg.equipment)],
            ['battles 24h', formatCount(snapshot.rpg.battles_24h)],
            ['automod 24h', formatCount(snapshot.moderation.incidents_24h)],
          ].map(([label, value]) => <div key={label} className="rounded-2xl border border-white/5 bg-white/[.02] p-4"><p className="text-[9px] uppercase tracking-[.16em] text-white/25">{label}</p><p className="mt-2 text-lg text-white/80">{value}</p></div>)}
        </div>
      </div>
    );
  }

  return null;
}


function ModuleSignalRail({
  section,
  state,
  snapshot,
  runtime,
  eventCount,
}: {
  section: GalaxyNodeId;
  state: BotState;
  snapshot: DashboardSnapshot | null;
  runtime: DashboardRuntime | null;
  eventCount: number;
}) {
  const signals: Array<[string, string, string]> = [];

  if (section === 'messenger') {
    signals.push(
      ['Messenger', state.facebook_connected ? 'Connected' : 'Offline', 'session'],
      ['Bot', state.bot_running ? 'Running' : 'Paused', 'process'],
      ['Live events', formatCount(eventCount), 'stream'],
      ['Last update', formatDate(state.updated_at), 'runtime'],
    );
  } else if (section === 'users' && snapshot) {
    signals.push(
      ['Participants', formatCount(snapshot.users.total_users), 'identity'],
      ['Funded', formatCount(snapshot.users.funded_users), 'wallet'],
      ['Total XP', formatCount(snapshot.users.total_xp), 'progression'],
      ['Games played', formatCount(snapshot.users.games_played), 'activity'],
    );
  } else if (section === 'economy' && snapshot) {
    signals.push(
      ['Wallet', formatCount(snapshot.users.wallet_circulation), 'circulation'],
      ['Bank', formatCount(snapshot.users.bank_circulation), 'circulation'],
      ['Inflow', formatCount(snapshot.economy.inflow), 'ledger'],
      ['Outflow', formatCount(snapshot.economy.outflow), 'ledger'],
    );
  } else if (section === 'rpg' && snapshot) {
    signals.push(
      ['Players', formatCount(snapshot.rpg.players), 'world'],
      ['Active', formatCount(snapshot.rpg.active_players), 'activity'],
      ['Combat', formatCount(snapshot.rpg.active_combat), 'battle'],
      ['World bosses', formatCount(snapshot.rpg.active_world_bosses), 'threat'],
      ['Guild raids', formatCount(snapshot.rpg.active_guild_raids), 'guild'],
      ['Events', formatCount(snapshot.rpg.active_world_events), 'world event'],
    );
  } else if (section === 'games' && snapshot) {
    const plays = toNumber(snapshot.games.games_played);
    const wins = toNumber(snapshot.games.wins);
    signals.push(
      ['Plays', formatCount(plays), 'all games'],
      ['Wins', formatCount(wins), 'all games'],
      ['Players', formatCount(snapshot.games.players_with_games), 'participants'],
      ['Win rate', plays ? ((wins / plays) * 100).toFixed(1) + '%' : '0.0%', 'derived'],
    );
  } else if (section === 'moderation' && snapshot) {
    signals.push(
      ['Incidents 24h', formatCount(snapshot.moderation.incidents_24h), 'watch'],
      ['Warnings', formatCount(snapshot.moderation.active_warnings), 'active'],
      ['Mutes', formatCount(snapshot.moderation.active_mutes), 'active'],
      ['Bans', formatCount(snapshot.moderation.active_bans), 'active'],
    );
  } else if (section === 'music') {
    const music = runtime?.music || {};
    signals.push(
      ['Active jobs', formatCount(music.activeJobs as number), 'runtime'],
      ['Pending', formatCount(music.pendingJobs as number), 'queue'],
      ['Downloads', formatCount(music.activeDownloads as number), 'transfer'],
      ['Tracked GCs', formatCount(music.trackedGCs as number), 'runtime'],
    );
  } else if (section === 'health') {
    signals.push(
      ['Database', runtime?.database ? 'Healthy' : 'Unavailable', 'runtime'],
      ['Uptime', formatDuration(runtime?.uptime_seconds), 'process'],
      ['Node', runtime?.node_version || '—', 'runtime'],
      ['RSS', formatBytes(runtime?.memory?.rss), 'memory'],
    );
  } else {
    return null;
  }

  return (
    <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4" aria-label="Module signal summary">
      {signals.slice(0, 4).map(([label, value, context]) => (
        <div key={label} className="signal-card min-h-[74px]">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[9px] uppercase tracking-[.15em] text-white/25">{label}</p>
            <span className="text-[8px] uppercase tracking-[.12em] text-white/15">{context}</span>
          </div>
          <p className="mt-2 truncate text-sm font-medium text-white/78" title={value}>{value}</p>
        </div>
      ))}
    </div>
  );
}

function formatAccountUptime(value: unknown): string {
  const total = Math.max(0, Number(value) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function BotBWorkspace({ dashboardKey }: { dashboardKey: string }) {
  const [accounts, setAccounts] = useState<Array<{ id: string; label: string; status: string }>>([]);
  const [label, setLabel] = useState('Bot B');
  const [sessionText, setSessionText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [accountStatus, setAccountStatus] = useState<Record<string, unknown> | null>(null);
  const [accountAnalytics, setAccountAnalytics] = useState<Record<string, unknown> | null>(null);
  const [sendThreadID, setSendThreadID] = useState('');
  const [accountThreads, setAccountThreads] = useState<Array<{threadID:string;name:string;isGroup:boolean}>>([]);
  const [threadsBusy, setThreadsBusy] = useState(false);
  const [sendMessage, setSendMessage] = useState('');
  const [sendBusy, setSendBusy] = useState(false);
  const [accountGroups, setAccountGroups] = useState<Array<{threadID:string;name:string;participantIDs?:string[]}>>([]);
  const [groupsBusy, setGroupsBusy] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [memberToRemove, setMemberToRemove] = useState('');
  const [groupActionBusy, setGroupActionBusy] = useState(false);
  const [broadcastTargets, setBroadcastTargets] = useState<string[]>([]);
  const [broadcastText, setBroadcastText] = useState('');
  const [nicknameTarget, setNicknameTarget] = useState('');
  const [nicknameValue, setNicknameValue] = useState('');
  const [nicknameScheduledAt, setNicknameScheduledAt] = useState('');
  const [nicknameBusy, setNicknameBusy] = useState(false);
  const [nicknameJobs, setNicknameJobs] = useState<Array<{job_id:number;thread_id:string;target_user_id:string;status:string;detail?:string;scheduled_at?:string|null;attempts?:number;created_at:string}>>([]);
  const [groupArchived, setGroupArchived] = useState(false);
  const [groupAutomationEnabled, setGroupAutomationEnabled] = useState(true);
  const [groupNotes, setGroupNotes] = useState('');
  const [groupSettingsBusy, setGroupSettingsBusy] = useState(false);
  const [liveChatActive, setLiveChatActive] = useState(false);
  const [liveChatAfter, setLiveChatAfter] = useState(0);
  const [liveChatText, setLiveChatText] = useState('');
  const [liveChatMessages, setLiveChatMessages] = useState<Array<{seq:number;senderID?:string|null;text:string;own:boolean;at:number}>>([]);
  const [botBSettings, setBotBSettings] = useState<{automationEnabled:boolean;antiSpamEnabled:boolean;moderationEnabled:boolean;trafficLimitPerMinute:number;adminUserIds:string[];banatLines:string[]}>({automationEnabled:false,antiSpamEnabled:false,moderationEnabled:false,trafficLimitPerMinute:30,adminUserIds:[],banatLines:[]});
  const [botBAdminsText, setBotBAdminsText] = useState('');
  const [botBBanatText, setBotBBanatText] = useState('');
  const [botBSettingsBusy, setBotBSettingsBusy] = useState(false);
  const [moderationTarget, setModerationTarget] = useState('');
  const [moderationReason, setModerationReason] = useState('');
  const [tempAdminDuration, setTempAdminDuration] = useState('60');
  const [tempAdminRows, setTempAdminRows] = useState<Array<{thread_id:string;user_id:string;expires_at:string;status:string}>>([]);
  const [banRows, setBanRows] = useState<Array<{thread_id:string;user_id:string;reason:string;created_at:string}>>([]);
  const refresh = useCallback(async () => {
    const payload = await eclipseApi('/api/dashboard/accounts', 'GET', dashboardKey);
    const next = Array.isArray(payload.accounts) ? payload.accounts : [];
    setAccounts(next);
    if (selected && !next.some((a: {id:string}) => a.id === selected)) { setSelected(null); setAccountStatus(null); }
  }, [dashboardKey, selected]);
  useEffect(() => { if (dashboardKey) void refresh().catch((e) => setError(e instanceof Error ? e.message : 'Could not load accounts.')); }, [dashboardKey, refresh]);
  async function act(id: string, action: 'connect'|'disconnect'|'delete') {
    setBusy(true); setError(''); setNotice('');
    try {
      const url = '/api/dashboard/accounts/' + encodeURIComponent(id);
      if (action === 'delete') await eclipseApi(url, 'DELETE', dashboardKey);
      else await eclipseApi(url + '/' + action, 'POST', dashboardKey, {});
      if (action === 'delete') { setSelected(null); setAccountStatus(null); }
      await refresh(); setNotice(action === 'delete' ? 'Account removed.' : action === 'connect' ? 'Connection requested.' : 'Disconnect requested.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Action failed.'); }
    finally { setBusy(false); }
  }
  async function inspect(id: string) {
    const switchingAccount = selected !== id;
    if (switchingAccount) {
      if (selected && selectedGroup && liveChatActive) {
        await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/livechat/' + encodeURIComponent(selectedGroup) + '/close', 'POST', dashboardKey, {}).catch(() => undefined);
      }
      setAccountGroups([]);
      setBroadcastTargets([]);
      setBroadcastText('');
      setSelectedGroup('');
      setGroupTitle('');
      setMemberToRemove('');
      setAccountThreads([]);
      setSendThreadID('');
      setSendMessage('');
      setNicknameJobs([]);
      setNicknameTarget('');
      setNicknameValue('');
      setNicknameScheduledAt('');
      setBanRows([]);
      setTempAdminRows([]);
      setLiveChatActive(false);
      setLiveChatAfter(0);
      setLiveChatMessages([]);
      setLiveChatText('');
      setModerationTarget('');
      setModerationReason('');
      setAccountStatus(null);
      setAccountAnalytics(null);
    }
    setSelected(id); setAccountStatus(null); setError('');
    try {
      const base = '/api/dashboard/accounts/' + encodeURIComponent(id);
      const [p, analyticsPayload] = await Promise.all([eclipseApi(base + '/status', 'GET', dashboardKey), eclipseApi(base + '/analytics', 'GET', dashboardKey)]);
      setAccountStatus(p.account || null);
      setAccountAnalytics(analyticsPayload.analytics && typeof analyticsPayload.analytics === 'object' ? analyticsPayload.analytics : null);
      await loadBotBSettings(id);
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load account status and settings.'); }
  }
  // Bot B message automation controls stay unavailable until the legacy
  // message pipeline and its persistence are account-scoped. Do not expose
  // controls that look active but cannot safely be honored.
  async function loadBotBSettings(id = selected) {
    if (!id) return;
    const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(id) + '/settings', 'GET', dashboardKey);
    const s = payload.settings || {};
    setBotBSettings({automationEnabled:s.automationEnabled===true,antiSpamEnabled:s.antiSpamEnabled===true,moderationEnabled:s.moderationEnabled===true,trafficLimitPerMinute:Number(s.trafficLimitPerMinute)||30,adminUserIds:Array.isArray(s.adminUserIds)?s.adminUserIds.map(String):[],banatLines:Array.isArray(s.banatLines)?s.banatLines.map(String):[]});
    setBotBAdminsText((Array.isArray(s.adminUserIds)?s.adminUserIds:[]).join('\n'));
    setBotBBanatText((Array.isArray(s.banatLines)?s.banatLines:[]).join('\n'));
  }
  async function saveBotBSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    const adminUserIds = botBAdminsText.split(/[\s,]+/).map(v=>v.trim()).filter(Boolean);
    const banatLines = botBBanatText.split('\n').map(v=>v.trim()).filter(Boolean);
    if (adminUserIds.some(id=>!/^\d{6,20}$/.test(id))) { setError('Admin IDs must be numeric Messenger user IDs.'); return; }
    setBotBSettingsBusy(true); setError(''); setNotice('');
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/settings', 'PUT', dashboardKey, {settings:{automationEnabled:botBSettings.automationEnabled,antiSpamEnabled:botBSettings.antiSpamEnabled,moderationEnabled:botBSettings.moderationEnabled,trafficLimitPerMinute:botBSettings.trafficLimitPerMinute,adminUserIds,banatLines}});
      const s = payload.config || {};
      setBotBSettings({automationEnabled:s.automationEnabled===true,antiSpamEnabled:s.antiSpamEnabled===true,moderationEnabled:s.moderationEnabled===true,trafficLimitPerMinute:Number(s.trafficLimitPerMinute)||30,adminUserIds:Array.isArray(s.adminUserIds)?s.adminUserIds:[],banatLines:Array.isArray(s.banatLines)?s.banatLines:[]});
      setNotice('Bot B account-specific settings saved.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not save Bot B settings.'); }
    finally { setBotBSettingsBusy(false); }
  }
  async function openBotBLiveChat() {
    if (!selected || !selectedGroup) return;
    setError('');
    try {
      await eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/livechat/'+encodeURIComponent(selectedGroup)+'/open','POST',dashboardKey,{});
      setLiveChatActive(true); setLiveChatAfter(0); setLiveChatMessages([]);
      await pollBotBLiveChat(true);
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not open Bot B live chat.'); }
  }
  async function pollBotBLiveChat(force = false) {
    if (!selected || !selectedGroup || (!liveChatActive && !force)) return;
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/livechat/'+encodeURIComponent(selectedGroup)+'?after='+liveChatAfter,'GET',dashboardKey);
      const messages = Array.isArray(payload.messages) ? payload.messages : [];
      if (messages.length) {
        setLiveChatMessages(prev=>[...prev,...messages].slice(-100));
        setLiveChatAfter(Math.max(liveChatAfter,...messages.map((m:{seq:number})=>m.seq)));
      }
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not refresh Bot B live chat.'); }
  }
  async function closeBotBLiveChat() {
    if (!selected || !selectedGroup) return;
    try { await eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/livechat/'+encodeURIComponent(selectedGroup)+'/close','POST',dashboardKey,{}); }
    catch(e) { setError(e instanceof Error ? e.message : 'Could not close Bot B live chat.'); }
    setLiveChatActive(false); setLiveChatMessages([]); setLiveChatAfter(0);
  }
  async function sendBotBLiveChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !selectedGroup || !liveChatText.trim()) return;
    try {
      await eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/livechat/'+encodeURIComponent(selectedGroup)+'/send','POST',dashboardKey,{message:liveChatText.trim()});
      setLiveChatText('');
      await pollBotBLiveChat();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not send Bot B live chat message.'); }
  }
  async function loadBotBModeration() {
    if (!selected) return;
    try {
      const [bans, admins] = await Promise.all([
        eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/moderation/bans','GET',dashboardKey),
        eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/temporary-admins','GET',dashboardKey)
      ]);
      setBanRows(Array.isArray(bans.bans)?bans.bans:[]);
      setTempAdminRows(Array.isArray(admins.temporaryAdmins)?admins.temporaryAdmins:[]);
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load Bot B moderation state.'); }
  }
  async function banBotBMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !selectedGroup) return;
    if (!window.confirm('Ban and remove this member from the selected Bot B group?')) return;
    try {
      await eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/moderation/ban','POST',dashboardKey,{threadID:selectedGroup,userID:moderationTarget.trim(),reason:moderationReason});
      setNotice('Bot B member banned and removal requested.'); await loadBotBModeration();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not ban Bot B member.'); }
  }
  async function grantBotBTempAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !selectedGroup) return;
    try {
      await eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/temporary-admins','POST',dashboardKey,{threadID:selectedGroup,userID:moderationTarget.trim(),durationMinutes:Number(tempAdminDuration)});
      setNotice('Temporary admin grant applied through Bot B.'); await loadBotBModeration();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not grant Bot B temporary admin.'); }
  }
  async function loadAccountThreads() {
    if (!selected) return;
    setThreadsBusy(true); setError('');
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/threads', 'GET', dashboardKey);
      setAccountThreads(Array.isArray(payload.threads) ? payload.threads : []);
      setNotice('Loaded recent conversations from this account only.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load Bot B conversations.'); }
    finally { setThreadsBusy(false); }
  }
  async function sendAccountMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setSendBusy(true); setError(''); setNotice('');
    try {
      await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/send', 'POST', dashboardKey, {
        threadID: sendThreadID.trim(),
        message: sendMessage.trim(),
      });
      setSendMessage('');
      setNotice('Message sent through the selected Bot B account.');
    } catch(e) {
      setError(e instanceof Error ? e.message : 'Could not send message through Bot B.');
    } finally {
      setSendBusy(false);
    }
  }
  async function loadAccountGroups() {
    if (!selected) return;
    setGroupsBusy(true); setError('');
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/groups', 'GET', dashboardKey);
      const next = Array.isArray(payload.groups) ? payload.groups : [];
      setAccountGroups(next);
      setBroadcastTargets(prev => prev.filter(id => next.some((g: {threadID:string}) => g.threadID === id)));
      setNotice('Loaded groups from the selected Bot B account.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load Bot B groups.'); }
    finally { setGroupsBusy(false); }
  }
  async function loadGroupSettings(threadID: string) {
    if (!selected || !threadID) return;
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/groups/' + encodeURIComponent(threadID), 'GET', dashboardKey);
      const settings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {};
      setGroupArchived(settings.archived === true);
      setGroupAutomationEnabled(settings.automationEnabled !== false);
      setGroupNotes(String(settings.notes || ''));
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load group settings.'); }
  }
  async function saveAccountGroupSettings() {
    if (!selected || !selectedGroup) return;
    setGroupSettingsBusy(true); setError(''); setNotice('');
    try {
      await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/groups/' + encodeURIComponent(selectedGroup) + '/settings', 'PUT', dashboardKey, {settings:{automationEnabled:groupAutomationEnabled,archived:groupArchived,notes:groupNotes}});
      setNotice('Bot B group settings saved independently.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not save Bot B group settings.'); }
    finally { setGroupSettingsBusy(false); }
  }
  async function renameAccountGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !selectedGroup) return;
    setGroupActionBusy(true); setError(''); setNotice('');
    try {
      await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/groups/' + encodeURIComponent(selectedGroup) + '/title', 'POST', dashboardKey, {title: groupTitle});
      setNotice('Group title updated through Bot B.'); await loadAccountGroups();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not rename group.'); }
    finally { setGroupActionBusy(false); }
  }
  async function removeAccountGroupMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !selectedGroup) return;
    if (!window.confirm('Remove this member from the selected Bot B group?')) return;
    setGroupActionBusy(true); setError(''); setNotice('');
    try {
      await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/groups/' + encodeURIComponent(selectedGroup) + '/members/' + encodeURIComponent(memberToRemove.trim()) + '/remove', 'POST', dashboardKey, {});
      setMemberToRemove(''); setNotice('Member removal requested through Bot B.'); await loadAccountGroups();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not remove group member.'); }
    finally { setGroupActionBusy(false); }
  }
  async function sendAccountBroadcast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    setSendBusy(true); setError(''); setNotice('');
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/broadcast', 'POST', dashboardKey, {threadIDs:broadcastTargets,message:broadcastText.trim()});
      setBroadcastText('');
      setNotice('Bot B broadcast finished: ' + String(payload.sent || 0) + ' sent, ' + String(payload.failed || 0) + ' failed.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not send Bot B broadcast.'); }
    finally { setSendBusy(false); }
  }
  async function loadNicknameJobs() {
    if (!selected) return;
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/nickname-jobs', 'GET', dashboardKey);
      setNicknameJobs(Array.isArray(payload.jobs) ? payload.jobs : []);
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load nickname job history.'); }
  }
  async function setAccountNickname(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || !selectedGroup) return;
    setNicknameBusy(true); setError(''); setNotice('');
    try {
      const payload = await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(selected) + '/nickname-jobs', 'POST', dashboardKey, {
        threadID:selectedGroup, userID:nicknameTarget.trim(), nickname:nicknameValue,
        ...(nicknameScheduledAt ? {scheduledAt:new Date(nicknameScheduledAt).toISOString()} : {}),
      });
      setNotice(payload.scheduled ? ('Nickname job #' + String(payload.job_id || '') + ' scheduled for ' + String(payload.scheduled_at || nicknameScheduledAt) + '.') : ('Nickname job ' + String(payload.jobId || payload.job_id || '') + ' finished: ' + String(payload.status || 'submitted') + '.'));
      setNicknameValue(''); setNicknameScheduledAt(''); await loadNicknameJobs();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not update Bot B nickname.'); await loadNicknameJobs(); }
    finally { setNicknameBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      let session: unknown; try { session = JSON.parse(sessionText); } catch { throw new Error('Session must be valid JSON.'); }
      if (!Array.isArray(session) || !session.length) throw new Error('Paste a non-empty appState/cookie JSON array.');
      const p = await eclipseApi('/api/dashboard/accounts', 'POST', dashboardKey, {label: label.trim() || 'Bot B', appState: session});
      const id = p.account?.id; if (!id) throw new Error('Account was saved but no account ID was returned.');
      await eclipseApi('/api/dashboard/accounts/' + encodeURIComponent(id) + '/connect', 'POST', dashboardKey, {});
      setSessionText(''); await refresh(); setSelected(id); setNotice('Session saved; connection requested.');
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not save session.'); }
    finally { setBusy(false); }
  }
  return <section className="deadpool-panel" style={{margin:'16px 0',padding:18}}>
    <div className="deadpool-panel-head"><div><span>BOT B · PRIVATE WORKSPACE</span><h2>Secondary Messenger account</h2></div><Bot size={20}/></div>
    <p style={{opacity:.7,lineHeight:1.6}}>This workspace controls saved secondary sessions only. Bot A's primary connection and Start/Stop controls are not used here.</p>
    <form onSubmit={(e)=>void save(e)} style={{display:'grid',gap:10}}>
      <label>Account label<input value={label} onChange={e=>setLabel(e.target.value)} placeholder="Bot B"/></label>
      <label>Session export (JSON appState array)<textarea value={sessionText} onChange={e=>setSessionText(e.target.value)} rows={5} autoComplete="off" placeholder="Paste exported session JSON array"/></label>
      <button type="submit" disabled={busy || !dashboardKey || !sessionText.trim()}>{busy?'Working…':'Save & connect Bot B'}</button>
    </form>
    {error && <p role="alert" style={{color:'#ff8290'}}>{error}</p>}{notice && <p role="status">{notice}</p>}
    <div style={{display:'flex',justifyContent:'space-between',marginTop:18}}><strong>Saved accounts</strong><button type="button" disabled={busy} onClick={()=>void refresh()}>Refresh</button></div>
    {!accounts.length && <p style={{opacity:.6}}>No secondary sessions saved.</p>}
    {accounts.map(a=><div key={a.id} style={{border:'1px solid rgba(255,255,255,.12)',borderRadius:10,padding:12,marginTop:10}}>
      <div style={{display:'flex',gap:8,justifyContent:'space-between',flexWrap:'wrap'}}><div><strong>{a.label}</strong><div style={{opacity:.65,fontSize:12}}>{a.status.replace(/_/g, ' ').toUpperCase()}</div></div><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" disabled={busy} onClick={()=>void inspect(a.id)}>Inspect</button><button type="button" disabled={busy} onClick={()=>void act(a.id,a.status==='connected'?'disconnect':'connect')}>{a.status==='connected'?'Disconnect':'Connect'}</button><button type="button" disabled={busy} onClick={()=>void act(a.id,'delete')}>Remove</button></div></div>
      {selected===a.id && <div style={{marginTop:12}}>
        <div style={{fontSize:12,opacity:.7,marginBottom:8}}>Account-scoped analytics · persisted event totals plus live runtime state</div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>
          {[
            ['Connection', String(accountStatus?.status || a.status).replace(/_/g, ' ')],
            ['Runtime', accountStatus?.connected ? 'Connected' : accountStatus?.connecting ? 'Connecting' : 'Stopped'],
            ['Events received (saved)', String(accountAnalytics?.eventsReceived ?? accountStatus?.eventsReceived ?? 0)],
            ['Handler completed', String(accountAnalytics?.messagesHandled ?? accountStatus?.messagesHandled ?? 0)],
            ['Handler errors', String(accountAnalytics?.handlerErrors ?? accountStatus?.handlerErrors ?? 0)],
            ['Uptime', formatAccountUptime(accountStatus?.uptimeSeconds)],
          ].map(([k,v])=><div key={k} style={{padding:10,borderRadius:8,background:'rgba(255,255,255,.04)'}}><div style={{fontSize:10,opacity:.55,textTransform:'uppercase'}}>{k}</div><strong style={{fontSize:14}}>{v}</strong></div>)}
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:12}}>
          <button type="button" disabled={busy} onClick={()=>void inspect(a.id)}>Refresh account status</button>
          {accountStatus?.lastEventAt ? <span style={{fontSize:11,opacity:.65}}>Last event: {String(accountStatus.lastEventAt)}</span> : null}
        </div>
        {accountStatus?.lastError ? <p role="status" style={{color:'#ff8290',fontSize:12,marginTop:8}}>Account runtime: {String(accountStatus.lastError)}</p> : null}
        <section style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Bot B isolated automation and permissions</strong>
          <p style={{fontSize:11,opacity:.7}}>These settings belong only to this account. Automatic replies use the per-account lines configured here; no Bot A banat pool or admin list is read.</p>
          <form onSubmit={(e)=>void saveBotBSettings(e)} style={{display:'grid',gap:8}}>
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={botBSettings.automationEnabled} onChange={e=>setBotBSettings(s=>({...s,automationEnabled:e.target.checked}))}/> Enable Bot B automatic replies</label>
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={botBSettings.antiSpamEnabled} onChange={e=>setBotBSettings(s=>({...s,antiSpamEnabled:e.target.checked}))}/> Enable Bot B per-sender anti-spam protection</label>
            <p style={{fontSize:11,opacity:.65}}>Rapid-message warnings are persisted per account/group/member. Repeat-spam removal requires moderation to be enabled and a successful check that the target is not a group admin.</p>
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={botBSettings.moderationEnabled} onChange={e=>setBotBSettings(s=>({...s,moderationEnabled:e.target.checked}))}/> Enable Bot B moderation actions</label>
            <label>Maximum account sends per minute<input type="number" min={1} max={120} value={botBSettings.trafficLimitPerMinute} onChange={e=>setBotBSettings(s=>({...s,trafficLimitPerMinute:Number(e.target.value)}))} required/></label>
            <label>Admin Messenger IDs (one per line)<textarea rows={3} value={botBAdminsText} onChange={e=>setBotBAdminsText(e.target.value)} placeholder="Numeric Messenger user IDs"/></label>
            <label>Bot B reply lines (one per line, max 500)<textarea rows={5} value={botBBanatText} onChange={e=>setBotBBanatText(e.target.value)} placeholder="Add account-specific reply lines"/></label>
            <button type="submit" disabled={botBSettingsBusy}>{botBSettingsBusy?'Saving…':'Save Bot B settings'}</button>
          </form>
        </section>
        <section style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Bot B group management</strong>
          <p style={{fontSize:11,opacity:.65}}>Group discovery, title changes, member removal, and saved group settings are account-scoped. Unsupported connector methods fail closed.</p>
          <button type="button" disabled={groupsBusy || accountStatus?.connected !== true} onClick={()=>void loadAccountGroups()}>{groupsBusy?'Loading groups…':'Load groups'}</button>
          {accountGroups.length > 0 && <label style={{display:'grid',gap:5}}>Choose group
            <select value={selectedGroup} onChange={e=>{if(liveChatActive) void closeBotBLiveChat();setSelectedGroup(e.target.value);const g=accountGroups.find(x=>x.threadID===e.target.value);setGroupTitle(g?.name || '');setMemberToRemove('');void loadGroupSettings(e.target.value);}}> 
              <option value="">Select a Bot B group</option>{accountGroups.map(g=><option key={g.threadID} value={g.threadID}>{g.name} · {g.threadID}</option>)}
            </select>
          </label>}
          {selectedGroup && <div style={{display:'grid',gap:8,padding:10,background:'rgba(255,255,255,.035)',borderRadius:8}}>
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={groupAutomationEnabled} onChange={e=>setGroupAutomationEnabled(e.target.checked)}/> Allow Bot B automatic replies in this group (account-wide setting must also be on)</label>
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={groupArchived} onChange={e=>setGroupArchived(e.target.checked)}/> Archive this Bot B group in dashboard state</label>
            <label>Group notes<textarea rows={2} maxLength={500} value={groupNotes} onChange={e=>setGroupNotes(e.target.value)} placeholder="Private dashboard notes"/></label>
            <button type="button" disabled={groupSettingsBusy} onClick={()=>void saveAccountGroupSettings()}>{groupSettingsBusy?'Saving…':'Save group settings'}</button>
          </div>}
          {selectedGroup && <form onSubmit={(e)=>void renameAccountGroup(e)} style={{display:'grid',gap:8}}>
            <label>Group title<input value={groupTitle} onChange={e=>setGroupTitle(e.target.value)} maxLength={100} required/></label>
            <button type="submit" disabled={groupActionBusy || !groupTitle.trim()}>{groupActionBusy?'Working…':'Update group title'}</button>
          </form>}
          {selectedGroup && <form onSubmit={(e)=>void removeAccountGroupMember(e)} style={{display:'grid',gap:8}}>
            <label>Member user ID<input value={memberToRemove} onChange={e=>setMemberToRemove(e.target.value)} inputMode="numeric" pattern="[0-9]{6,20}" placeholder="Exact member ID" required/></label>
            <button type="submit" disabled={groupActionBusy || !memberToRemove.trim()}>Remove member from group</button>
          </form>}
        </section>
        <section style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Bot B SetNN / nickname job</strong>
          <p style={{fontSize:11,opacity:.65}}>Uses the selected account's API and its own per-group mutation lock. Each attempt is logged in PostgreSQL.</p>
          <form onSubmit={(e)=>void setAccountNickname(e)} style={{display:'grid',gap:8}}>
            <label>Target member ID<input value={nicknameTarget} onChange={e=>setNicknameTarget(e.target.value)} inputMode="numeric" pattern="[0-9]{6,20}" required placeholder="Member ID"/></label>
            <label>Nickname<input value={nicknameValue} onChange={e=>setNicknameValue(e.target.value)} maxLength={50} required placeholder="New nickname"/></label>
            <label>Schedule for later (optional)<input type="datetime-local" value={nicknameScheduledAt} onChange={e=>setNicknameScheduledAt(e.target.value)}/></label>
            <button type="submit" disabled={nicknameBusy || !selectedGroup || !nicknameTarget.trim()}>{nicknameBusy?'Submitting…':nicknameScheduledAt?'Schedule nickname job':'Apply nickname to selected group'}</button>
          </form>
          <button type="button" onClick={()=>void loadNicknameJobs()}>Refresh nickname job history</button>
          {nicknameJobs.slice(0,8).map(job=><div key={job.job_id} style={{fontSize:11,opacity:.75,borderTop:'1px solid rgba(255,255,255,.08)',paddingTop:6}}>#{job.job_id} · {job.status} · group {job.thread_id} · member {job.target_user_id}{job.scheduled_at?' · scheduled '+job.scheduled_at:''}{typeof job.attempts==='number'?' · attempts '+job.attempts:''}{job.detail?' · '+job.detail:''}</div>)}
        </section>
        {selectedGroup && <section style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Bot B Live Chat</strong>
          <p style={{fontSize:11,opacity:.65}}>Chat history is account-scoped and held in a bounded in-memory buffer while this chat is open.</p>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            {!liveChatActive ? <button type="button" onClick={()=>void openBotBLiveChat()}>Open live chat</button> : <button type="button" onClick={()=>void closeBotBLiveChat()}>Close live chat</button>}
            <button type="button" disabled={!liveChatActive} onClick={()=>void pollBotBLiveChat()}>Refresh messages</button>
          </div>
          {liveChatMessages.map(m=><div key={m.seq} style={{padding:8,borderRadius:6,background:m.own?'rgba(100,180,255,.1)':'rgba(255,255,255,.04)',fontSize:12}}><strong>{m.own?'Bot B':m.senderID||'Member'}</strong><div>{m.text}</div></div>)}
          <form onSubmit={(e)=>void sendBotBLiveChat(e)} style={{display:'grid',gap:8}}><textarea value={liveChatText} onChange={e=>setLiveChatText(e.target.value)} rows={2} maxLength={2000} placeholder="Message this Bot B group" required/><button type="submit" disabled={!liveChatActive || !liveChatText.trim()}>Send live chat message</button></form>
        </section>}
        {selectedGroup && <section style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Bot B moderation and temporary admins</strong>
          <p style={{fontSize:11,opacity:.65}}>Local bans, member removal, temporary-admin expiry, and grant state are keyed by Bot B account ID.</p>
          <form onSubmit={(e)=>void banBotBMember(e)} style={{display:'grid',gap:8}}>
            <label>Target member ID<input value={moderationTarget} onChange={e=>setModerationTarget(e.target.value)} inputMode="numeric" pattern="[0-9]{6,20}" required/></label>
            <label>Reason<input value={moderationReason} onChange={e=>setModerationReason(e.target.value)} maxLength={200} placeholder="Reason for local ban"/></label>
            <button type="submit">Ban and remove member</button>
          </form>
          <form onSubmit={(e)=>void grantBotBTempAdmin(e)} style={{display:'grid',gap:8}}>
            <label>Temporary admin duration (minutes)<input type="number" min={1} max={720} value={tempAdminDuration} onChange={e=>setTempAdminDuration(e.target.value)} required/></label>
            <button type="submit">Grant temporary admin</button>
          </form>
          <button type="button" onClick={()=>void loadBotBModeration()}>Refresh moderation state</button>
          {banRows.filter(x=>x.thread_id===selectedGroup).slice(0,10).map(x=><div key={x.thread_id+':'+x.user_id} style={{fontSize:11,opacity:.75,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>Banned {x.user_id} · {x.reason}<button type="button" onClick={()=>void eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/moderation/unban','POST',dashboardKey,{threadID:selectedGroup,userID:x.user_id}).then(()=>loadBotBModeration()).catch(e=>setError(e instanceof Error?e.message:'Could not unban member.'))}>Unban</button></div>)}
          {tempAdminRows.filter(x=>x.thread_id===selectedGroup && x.status==='active').slice(0,10).map(x=><div key={x.thread_id+':'+x.user_id} style={{fontSize:11,opacity:.75,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>Temporary admin {x.user_id} · expires {x.expires_at}<button type="button" onClick={()=>void eclipseApi('/api/dashboard/accounts/'+encodeURIComponent(selected)+'/temporary-admins/'+encodeURIComponent(selectedGroup)+'/'+encodeURIComponent(x.user_id),'DELETE',dashboardKey,{}).then(()=>loadBotBModeration()).catch(e=>setError(e instanceof Error?e.message:'Could not revoke temporary admin.'))}>Revoke</button></div>)}
        </section>}
        <form onSubmit={(e)=>void sendAccountBroadcast(e)} style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Bot B broadcast</strong><p style={{fontSize:11,opacity:.65}}>Select up to 25 groups loaded from this account. Each send uses Bot B's API only.</p>
          {accountGroups.map(g=><label key={g.threadID} style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={broadcastTargets.includes(g.threadID)} onChange={e=>setBroadcastTargets(prev=>e.target.checked?(prev.length<25?[...prev,g.threadID]:prev):prev.filter(id=>id!==g.threadID))}/><span>{g.name}</span></label>)}
          <textarea value={broadcastText} onChange={e=>setBroadcastText(e.target.value)} rows={3} maxLength={5000} placeholder="Broadcast message" required/>
          <button type="submit" disabled={sendBusy || !broadcastText.trim() || !broadcastTargets.length || broadcastTargets.length>25}>Send to selected Bot B groups ({broadcastTargets.length})</button>
        </form>
        <form onSubmit={(e)=>void sendAccountMessage(e)} style={{marginTop:16,padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10,display:'grid',gap:10}}>
          <strong>Send a message as this account</strong>
          <p style={{fontSize:11,opacity:.6}}>Uses only the selected account's live Messenger connection. It does not fall back to Bot A. Enter the exact Messenger thread ID.</p>
          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
            <button type="button" disabled={threadsBusy || accountStatus?.connected !== true} onClick={()=>void loadAccountThreads()}>{threadsBusy?'Loading chats…':'Load recent chats'}</button>
            <span style={{fontSize:11,opacity:.6}}>Recent conversations are fetched through the selected account.</span>
          </div>
          {accountThreads.length > 0 && <label style={{display:'grid',gap:5}}>Choose conversation
            <select value={sendThreadID} onChange={e=>setSendThreadID(e.target.value)}>
              <option value="">Select a conversation…</option>
              {accountThreads.map(t=><option key={t.threadID} value={t.threadID}>{t.isGroup?'Group · ':'Chat · '}{t.name} ({t.threadID})</option>)}
            </select>
          </label>}
          <label style={{display:'grid',gap:5}}>Thread ID
            <input value={sendThreadID} onChange={e=>setSendThreadID(e.target.value)} maxLength={160} required placeholder="Messenger thread ID"/>
          </label>
          <label style={{display:'grid',gap:5}}>Message
            <textarea value={sendMessage} onChange={e=>setSendMessage(e.target.value)} maxLength={5000} required rows={3} placeholder="Write a message to send from this account"/>
          </label>
          <button type="submit" disabled={sendBusy || busy || accountStatus?.connected !== true || !sendThreadID.trim() || !sendMessage.trim()}>{sendBusy?'Sending…':'Send as Bot B'}</button>
        </form>
        {Boolean(accountStatus?.lastEventAt) && <p style={{fontSize:12,opacity:.65,marginTop:8}}>Last event: {new Date(String(accountStatus?.lastEventAt)).toLocaleString()}</p>}
        {Boolean(accountStatus?.lastError) && <p role="alert" style={{fontSize:12,color:'#ff8290',marginTop:8}}>Last error: {String(accountStatus?.lastError)}</p>}
        <p style={{fontSize:11,opacity:.55,marginTop:8}}>These counters combine persistent per-account totals with live runtime state. Live-chat buffers are temporary; nickname jobs and temporary-admin expirations are persisted and resumed when this account reconnects.</p>
      </div>}
    </div>)}
  </section>;
}

export default function App() {
  const [state, setState] = useState<BotState>(DEFAULT_STATE);
  const [logs, setLogs] = useState<BotLog[]>(loadStoredLogs);
  // Render the command center immediately; API requests must never gate the entire UI.
  const [loading, setLoading] = useState(false);
  const [connBusy, setConnBusy] = useState(false);
  const [botBusy, setBotBusy] = useState(false);
  const [dashboardKey, setDashboardKey] = useState(
    () => sessionStorage.getItem(dashboardKeyStorage()) || ''
  );
  const [apiReady, setApiReady] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [runtime, setRuntime] = useState<DashboardRuntime | null>(null);
  const [events, setEvents] = useState<DashboardEvent[]>([]);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [inspector, setInspector] = useState<DashboardUserInspector | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorBusy, setInspectorBusy] = useState(false);
  const [inspectorThreadId, setInspectorThreadId] = useState('');
  const [inspectorUserId, setInspectorUserId] = useState('');
  const [activeSection, setActiveSection] = useState<GalaxyNodeId>('overview');
  const [activeBot] = useState<BotId>(() => activeBotId());
  const [workspace, setWorkspace] = useState<'overview' | 'messenger' | 'modules' | 'operations' | 'activity'>('overview');
  const [dashboardPage, setDashboardPage] = useState<DashboardPage>('overview');
  const [, setMobileNavOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && panelOpen) setPanelOpen(false);
    };
    const onInvalidDashboardKey = () => {
      sessionStorage.removeItem(botKeyStorage(activeBotId()));
      setDashboardKey('');
      setApiReady(false);
      setSnapshot(null);
      setRuntime(null);
      setEvents([]);
      setAnalytics(null);
      setApiError('Dashboard key expired or was rejected. Enter the current key to reconnect.');
      setLoading(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('eclipse-dashboard-auth-invalid', onInvalidDashboardKey);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('eclipse-dashboard-auth-invalid', onInvalidDashboardKey);
    };
  }, [panelOpen]);

  const addLog = useCallback((level: LogLevel, message: string, source: string) => {
    setLogs((previous) => {
      const next: BotLog[] = [{
        id: crypto.randomUUID(),
        level,
        message,
        source,
        created_at: new Date().toISOString(),
      }, ...previous].slice(0, 200);
      persistLogs(next);
      return next;
    });
  }, []);

  const syncRuntimeState = useCallback(async () => {
    if (!dashboardKey) {
      setApiReady(false);
      return null;
    }

    const data = await eclipseApi('/api/dashboard/status', 'GET', dashboardKey);
    setState({
      id: 1,
      facebook_connected: data.facebook_connected === true,
      facebook_user_name: data.facebook_user_name ?? null,
      session_active: data.session_active === true,
      bot_running: data.bot_running === true,
      login_in_progress: data.login_in_progress === true,
      login_error: data.login_error ?? null,
      last_connected_at: data.last_connected_at ?? null,
      last_disconnected_at: data.last_disconnected_at ?? null,
      updated_at: data.updated_at || new Date().toISOString(),
    });
    setApiReady(true);
    setApiError(data.login_error ? String(data.login_error) : null);
    return data;
  }, [dashboardKey]);
  
  const syncDashboardSnapshot = useCallback(async () => {
    if (!dashboardKey) {
      setSnapshot(null);
      setRuntime(null);
      return null;
    }

    const [snapshotResult, healthResult] = await Promise.allSettled([
      eclipseApi('/api/dashboard/snapshot', 'GET', dashboardKey),
      eclipseApi('/api/dashboard/health', 'GET', dashboardKey),
    ]);

    if (snapshotResult.status === 'fulfilled') {
      setSnapshot(snapshotResult.value.snapshot ?? null);
    }

    if (healthResult.status === 'fulfilled') {
      setRuntime(healthResult.value.runtime ?? null);
    }

    if (snapshotResult.status === 'rejected' && healthResult.status === 'rejected') {
      throw snapshotResult.reason instanceof Error
        ? snapshotResult.reason
        : new Error('ECLIPSE dashboard data and health endpoints are unavailable.');
    }

    return {
      snapshot: snapshotResult.status === 'fulfilled' ? snapshotResult.value.snapshot ?? null : null,
      runtime: healthResult.status === 'fulfilled' ? healthResult.value.runtime ?? null : null,
    };
  }, [dashboardKey]);
  const syncDashboardEvents = useCallback(async () => {
    if (!dashboardKey) { setEvents([]); return; }
    const data = await eclipseApi('/api/dashboard/events?limit=80', 'GET', dashboardKey);
    setEvents(Array.isArray(data.events) ? data.events : []);
  }, [dashboardKey]);

  const syncDashboardAnalytics = useCallback(async () => {
    if (!dashboardKey) { setAnalytics(null); return; }
    const data = await eclipseApi('/api/dashboard/analytics?hours=24', 'GET', dashboardKey);
    setAnalytics(data.analytics ?? null);
  }, [dashboardKey]);

  const inspectUser = useCallback(async () => {
    const threadId = inspectorThreadId.trim();
    const userId = inspectorUserId.trim();
    if (!threadId || !userId) { setApiError('Enter both thread ID and user ID.'); return; }
    setInspectorBusy(true);
    try {
      const data = await eclipseApi(`/api/dashboard/user?thread_id=${encodeURIComponent(threadId)}&user_id=${encodeURIComponent(userId)}`, 'GET', dashboardKey);
      setInspector(data);
      setInspectorOpen(true);
      addLog('info', `Opened user inspector for ${userId}`, 'dashboard');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'User inspector failed');
    } finally { setInspectorBusy(false); }
  }, [addLog, dashboardKey, inspectorThreadId, inspectorUserId]);



  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!dashboardKey) {
        setLoading(false);
        return;
      }
      try {
        await syncRuntimeState();
        await syncDashboardSnapshot();
      } catch (error) {
        if (!cancelled) {
          setApiReady(false);
          setApiError(error instanceof Error ? error.message : 'ECLIPSE API unavailable');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const runtimePoll = window.setInterval(() => {
      void syncRuntimeState().catch(() => undefined);
    }, 5000);

    const snapshotPoll = window.setInterval(() => {
      void syncDashboardSnapshot().catch(() => undefined);
      void syncDashboardEvents().catch(() => undefined);
      void syncDashboardAnalytics().catch(() => undefined);
    }, 10000);

    void syncDashboardEvents().catch(() => undefined);
    void syncDashboardAnalytics().catch(() => undefined);

    return () => {
      cancelled = true;
      window.clearInterval(runtimePoll);
      window.clearInterval(snapshotPoll);
    };
  }, [dashboardKey, syncRuntimeState, syncDashboardSnapshot, syncDashboardEvents, syncDashboardAnalytics]);

  const runAction = async (
    action: () => Promise<void>,
    busySetter: (value: boolean) => void,
    errorSource: string
  ) => {
    busySetter(true);
    try {
      await action();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Action failed';
      setApiError(message);
      await addLog('error', message, errorSource);
    } finally {
      busySetter(false);
    }
  };

  const handleConnectRawCookie = async (cookieHeader: string) => {
    const cookie = cookieHeader.trim();
    if (!cookie) return;

    await runAction(async () => {
      await addLog('info', 'Submitting a Facebook session cookie to ECLIPSE…', 'facebook');
      await eclipseApi('/api/dashboard/connect-session', 'POST', dashboardKey, { appState: cookie });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const status = await syncRuntimeState();
      const loginError = status?.login_error ? String(status.login_error) : null;
      await addLog(
        loginError ? 'error' : 'success',
        loginError ? `Facebook session rejected: ${loginError}` : 'Facebook session submitted; ECLIPSE is connecting…',
        'facebook'
      );
    }, setConnBusy, 'facebook');
  };

  const handleConnectSession = async (file: File) => {
    await runAction(async () => {
      await addLog('info', 'Uploading a Facebook session to ECLIPSE…', 'facebook');
      const fileText = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(fileText);
      } catch {
        parsed = fileText.trim();
      }
      const session = normalizeSessionExport(parsed);
      await eclipseApi('/api/dashboard/connect-session', 'POST', dashboardKey, { appState: session });
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const status = await syncRuntimeState();
      const loginError = status?.login_error ? String(status.login_error) : null;
      await addLog(
        loginError ? 'error' : 'success',
        loginError ? `Facebook session rejected: ${loginError}` : 'Facebook session submitted; ECLIPSE is connecting…',
        'facebook'
      );
    }, setConnBusy, 'facebook');
  };

  const handleReconnect = async () => {
    await runAction(async () => {
      await addLog('info', 'Requesting ECLIPSE Facebook reconnect…', 'facebook');
      await eclipseApi('/api/dashboard/reconnect', 'POST', dashboardKey);
      await new Promise((resolve) => setTimeout(resolve, 900));
      await syncRuntimeState();
      await addLog('success', 'ECLIPSE reconnect requested', 'facebook');
    }, setConnBusy, 'facebook');
  };

  const handleDisconnect = async () => {
    await runAction(async () => {
      await addLog('warn', 'Detaching ECLIPSE Messenger listener…', 'facebook');
      await eclipseApi('/api/dashboard/disconnect', 'POST', dashboardKey);
      await syncRuntimeState();
      await addLog('info', 'Messenger listener detached; saved session remains available for reconnect', 'facebook');
    }, setConnBusy, 'facebook');
  };

  const handleStartBot = async () => {
    await runAction(async () => {
      await addLog('info', 'Starting ECLIPSE message handling…', 'bot');
      await eclipseApi('/api/dashboard/bot/start', 'POST', dashboardKey);
      await syncRuntimeState();
      await addLog('success', 'ECLIPSE message handling enabled', 'bot');
    }, setBotBusy, 'bot');
  };

  const handleStopBot = async () => {
    await runAction(async () => {
      await addLog('warn', 'Pausing ECLIPSE message handling…', 'bot');
      await eclipseApi('/api/dashboard/bot/stop', 'POST', dashboardKey);
      await syncRuntimeState();
      await addLog('info', 'ECLIPSE message handling paused', 'bot');
    }, setBotBusy, 'bot');
  };

  const handleClearLogs = () => {
    setLogs([]);
    try {
      localStorage.removeItem(logStorageKey());
    } catch {
      // Ignore storage failures.
    }
  };

  const selectSection = (id: GalaxyNodeId) => {
    setActiveSection(id);
    setWorkspace(id === 'overview' ? 'overview' : id === 'messenger' ? 'messenger' : id === 'logs' ? 'activity' : id === 'settings' ? 'operations' : 'modules');
    setPanelOpen(true);
    setMobileNavOpen(false);
  };

  const navigateDashboardPage = (page: DashboardPage) => {
    setDashboardPage(page);
    if (page === 'overview') { setWorkspace('overview'); setActiveSection('overview'); }
    else if (page === 'groups') { setWorkspace('operations'); setActiveSection('settings'); }
    else if (page === 'moderation') { setWorkspace('operations'); setActiveSection('moderation'); }
    else if (page === 'analytics') { setWorkspace('modules'); setActiveSection('analytics'); }
    else if (page === 'session') { setWorkspace('messenger'); setActiveSection('messenger'); }
    else { setWorkspace('modules'); setActiveSection('games'); }
    setPanelOpen(true);
    setMobileNavOpen(false);
  };
  const commandItems = useMemo(() => [
    ...NAV.map((item) => ({ id: `nav:${item.id}`, label: `Open ${item.label}`, hint: `Navigate to the ${item.label.toLowerCase()} constellation`, keywords: item.label })),
    { id: 'action:reconnect', label: 'Reconnect Messenger', hint: 'Request a fresh Messenger listener connection', keywords: 'facebook session messenger' },
    { id: 'action:start', label: 'Start message handling', hint: 'Enable ECLIPSE message processing', keywords: 'bot runtime start' },
    { id: 'action:stop', label: 'Pause message handling', hint: 'Pause ECLIPSE message processing', keywords: 'bot runtime stop pause', danger: true },
    { id: 'action:music-pause', label: 'Pause music queue', hint: 'Stop new music jobs from starting', keywords: 'music queue' },
    { id: 'action:music-resume', label: 'Resume music queue', hint: 'Allow queued music jobs to continue', keywords: 'music queue' },
    { id: 'action:refresh', label: 'Refresh command center', hint: 'Pull the latest runtime, snapshot and analytics data', keywords: 'refresh reload sync' },
    { id: 'action:inspect', label: 'Inspect a user', hint: 'Open the deep Messenger + RPG user inspector', keywords: 'user player profile' },
  ], []);

  const handleCommand = async (id: string) => {
    if (id.startsWith('nav:')) return selectSection(id.slice(4) as GalaxyNodeId);
    if (id === 'action:reconnect') return handleReconnect();
    if (id === 'action:start') return handleStartBot();
    if (id === 'action:stop') return handleStopBot();
    if (id === 'action:music-pause' || id === 'action:music-resume') {
      const endpoint = id === 'action:music-pause' ? '/api/dashboard/music/pause' : '/api/dashboard/music/resume';
      try {
        await eclipseApi(endpoint, 'POST', dashboardKey);
        await syncDashboardSnapshot();
        await syncDashboardEvents();
      } catch (error) { setApiError(error instanceof Error ? error.message : 'Music action failed'); }
      return;
    }
    if (id === 'action:refresh') {
      await Promise.all([syncRuntimeState().catch(() => undefined), syncDashboardSnapshot().catch(() => undefined), syncDashboardEvents().catch(() => undefined), syncDashboardAnalytics().catch(() => undefined)]);
      return;
    }
    if (id === 'action:inspect') setInspectorOpen(true);
  };

  const activeNav = NAV.find((item) => item.id === activeSection);
  const module = activeSection in MODULES
    ? MODULES[activeSection as keyof typeof MODULES]
    : null;

  const liveSignals = useMemo(() => [
    { label: 'Messenger', value: state.facebook_connected ? 'connected' : 'offline', ok: state.facebook_connected },
    { label: 'Bot runtime', value: state.bot_running ? 'running' : 'paused', ok: state.bot_running },
    { label: 'Session', value: state.session_active ? 'active' : 'idle', ok: state.session_active },
    { label: 'Dashboard API', value: apiReady ? 'online' : 'waiting', ok: apiReady },
  ], [apiReady, state]);
  
  const telemetry = useMemo(() => {
    if (!snapshot) return [];
    const gameRate = toNumber(snapshot.games.games_played)
      ? `${(toNumber(snapshot.games.wins) / toNumber(snapshot.games.games_played) * 100).toFixed(1)}%`
      : '—';

    switch (activeSection) {
      case 'users':
        return [['users', formatCount(snapshot.users.total_users)], ['funded', formatCount(snapshot.users.funded_users)], ['XP', formatCount(snapshot.users.total_xp)], ['game activity', formatCount(snapshot.users.games_played)]];
      case 'economy':
        return [['wallet', formatCount(snapshot.users.wallet_circulation)], ['bank', formatCount(snapshot.users.bank_circulation)], ['transactions', formatCount(snapshot.economy.transaction_count)], ['inflow', formatCount(snapshot.economy.inflow)]];
      case 'rpg':
        return [['players', formatCount(snapshot.rpg.players)], ['active', formatCount(snapshot.rpg.active_players)], ['guilds', formatCount(snapshot.guilds.guilds)], ['guild members', formatCount(snapshot.guilds.members)]];
      case 'games':
        return [['games played', formatCount(snapshot.games.games_played)], ['wins', formatCount(snapshot.games.wins)], ['players', formatCount(snapshot.games.players_with_games)], ['win rate', gameRate]];
      case 'moderation':
        return [['warnings', formatCount(snapshot.moderation.active_warnings)], ['bans', formatCount(snapshot.moderation.active_bans)], ['mutes', formatCount(snapshot.moderation.active_mutes)], ['incidents 24h', formatCount(snapshot.moderation.incidents_24h)]];
      case 'analytics':
        return [['users', formatCount(snapshot.users.total_users)], ['XP', formatCount(snapshot.users.total_xp)], ['economy in', formatCount(snapshot.economy.inflow)], ['economy out', formatCount(snapshot.economy.outflow)]];
      case 'music':
        return [['active jobs', formatCount(runtime?.music?.activeJobs as number)], ['pending', formatCount(runtime?.music?.pendingJobs as number)], ['downloads', formatCount(runtime?.music?.activeDownloads as number)], ['queues', formatCount(runtime?.music?.trackedGCs as number)]];
      default:
        return [];
    }
  }, [activeSection, runtime, snapshot]);


  if (loading) {
    return (
      <div className="eclipse-shell flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="eclipse-mark mx-auto mb-5 h-14 w-14">
            <span />
          </div>
          <p className="eclipse-kicker">E C L I P S E</p>
          <p className="mt-2 text-xs text-white/45">initializing command center</p>
        </div>
      </div>
    );
  }

return (
    <Dashboard page={dashboardPage} onNavigate={navigateDashboardPage} apiReady={apiReady} onRefresh={() => void handleCommand("action:refresh")}>
    <main className="eclipse-shell eclipse-deadpool relative min-h-screen overflow-hidden">
      <GalaxyCanvas focusId={activeSection} onSelect={selectSection} />

      <div className="deadpool-bg" aria-hidden="true" />
      <div className="deadpool-shade" aria-hidden="true" />

      <header className="deadpool-header">
        <button className="deadpool-brand" onClick={() => selectSection('overview')} aria-label="ECLIPSE dashboard">
          <div className="deadpool-logo"><span>☠</span></div>
          <div>
            <p className="deadpool-title">ECLIPSE</p>
            <p className="deadpool-subtitle">MESSENGER CONTROL</p>
          </div>
        </button>

        <div className="deadpool-header-actions">
          <CommandPalette items={commandItems} onSelect={(id) => void handleCommand(id)} />
          <div className={apiReady ? 'deadpool-status is-live' : 'deadpool-status'}>
            <span />
            {apiReady ? 'ONLINE' : 'OFFLINE'}
          </div>
          <button className="deadpool-refresh" onClick={() => void handleCommand('action:refresh')} title="Refresh dashboard" aria-label="Refresh dashboard">
            <Activity size={16} />
          </button>
        </div>
      </header>

      {!dashboardKey ? (
        <section className="deadpool-login">
          <div className="deadpool-login-card">
            <p className="deadpool-eyebrow">ECLIPSE CONTROL PANEL</p>
            <h1>Welcome back.</h1>
            <p>Enter the dashboard key for the selected Render service.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, margin: '14px 0' }}>
              <button type="button" aria-pressed={activeBot === 'A'} className={activeBot === 'A' ? 'is-active' : ''} onClick={() => { sessionStorage.setItem(ACTIVE_BOT_STORAGE, 'A'); window.location.reload(); }}>Bot A · Main</button>
              <button type="button" aria-pressed={activeBot === 'B'} className={activeBot === 'B' ? 'is-active' : ''} onClick={() => { sessionStorage.setItem(ACTIVE_BOT_STORAGE, 'B'); window.location.reload(); }}>Bot B · Secondary</button>
            </div>
            {apiError && <p className="deadpool-connection-error" role="alert">{apiError}</p>}
            <div className="deadpool-key-row">
              <input
                type="password"
                placeholder="Dashboard key"
                className="deadpool-input"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    const value = event.currentTarget.value.trim();
                    if (!BOT_CONFIG[activeBotId()].apiUrl) {
                      setApiError(`API URL for ${BOT_CONFIG[activeBotId()].label} is not configured. Set ${activeBotId() === 'A' ? 'VITE_BOT_A_API' : 'VITE_BOT_B_API'} on the dashboard service first.`);
                      return;
                    }
                    if (value) {
                      sessionStorage.setItem(botKeyStorage(activeBotId()), value);
                      setApiError(null);
                      // Keep the interface visible while the API connection is checked.
                      setDashboardKey(value);
                    }
                  }
                }}
              />
              <button
                className="deadpool-button"
                disabled={!BOT_CONFIG[activeBot].apiUrl}
                onClick={(event) => {
                  const input = event.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null;
                  const value = input?.value.trim() || '';
                  if (value) {
                    sessionStorage.setItem(dashboardKeyStorage(), value);
                    setApiError(null);
                    // Keep the interface visible while the API connection is checked.
                    setDashboardKey(value);
                  }
                }}
              >
                CONNECT <ChevronRight size={16} />
              </button>
            </div>
            <div className="deadpool-mini-links">
              <span>MESSENGER</span><span>ECONOMY</span><span>RPG</span><span>MODERATION</span>
            </div>
          </div>
        </section>
      ) : (
        <section className="deadpool-dashboard">
          {apiError && (
            <div className="deadpool-alert">
              <strong>Dashboard error</strong>
              <span>{apiError}</span>
            </div>
          )}
          {inspectorOpen && (
            <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="user-inspector-title">
              <section className="deadpool-panel w-full max-w-3xl space-y-4" style={{ maxHeight: '88vh', overflowY: 'auto' }}>
                <div className="deadpool-panel-head">
                  <div><span>USER / RPG / MODERATION</span><h2 id="user-inspector-title">User inspector</h2></div>
                  <button type="button" className="deadpool-secondary-button" onClick={() => setInspectorOpen(false)}>Close</button>
                </div>
                <form className="grid gap-3 md:grid-cols-2" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void inspectUser(); }}>
                  <label className="block space-y-1 text-xs text-white/60">Thread ID
                    <input className="deadpool-input w-full" value={inspectorThreadId} onChange={event => setInspectorThreadId(event.target.value)} required placeholder="Messenger thread ID" />
                  </label>
                  <label className="block space-y-1 text-xs text-white/60">Messenger user ID
                    <input className="deadpool-input w-full" value={inspectorUserId} onChange={event => setInspectorUserId(event.target.value)} required placeholder="Messenger user ID" />
                  </label>
                  <div className="md:col-span-2"><button type="submit" className="deadpool-button" disabled={inspectorBusy}>{inspectorBusy ? 'INSPECTING…' : 'INSPECT USER'}</button></div>
                </form>
                {inspector && <div><p className="mb-2 text-xs text-white/55">Snapshot generated {formatDate(inspector.generated_at)}</p><pre className="rounded-xl border border-white/10 bg-black/30 p-3 text-[11px] leading-5 text-white/70" style={{ maxHeight: '45vh', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(inspector, null, 2)}</pre></div>}
              </section>
            </div>
          )}

          <div className="deadpool-panel" style={{ marginBottom: 16, padding: 12 }}>
            <div className="deadpool-panel-head">
              <div><span>ACTIVE BOT WORKSPACE</span><h2>{activeBot === 'A' ? 'Bot A · Main' : 'Bot B · Secondary'}</h2></div>
              <Bot size={18} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <button type="button" aria-pressed={activeBot === 'A'} className={activeBot === 'A' ? 'is-active' : ''} onClick={() => { sessionStorage.setItem(ACTIVE_BOT_STORAGE, 'A'); window.location.reload(); }}>Bot A · Main dashboard</button>
              <button type="button" aria-pressed={activeBot === 'B'} className={activeBot === 'B' ? 'is-active' : ''} onClick={() => { sessionStorage.setItem(ACTIVE_BOT_STORAGE, 'B'); window.location.reload(); }}>Bot B · Secondary dashboard</button>
            </div>
          </div>
          <>
          <div className="deadpool-hero">
            <div>
              <p className="deadpool-eyebrow">ECLIPSE / LIVE</p>
              <h1>Control room.</h1>
              <p>Live status, controls, and activity.</p>
            </div>
            <div className="deadpool-account">
              <span className={state.facebook_connected ? 'is-online' : ''} />
              <div>
                <b>{state.facebook_user_name || 'Messenger not linked'}</b>
                <small>{state.facebook_connected ? 'Facebook session connected' : 'Paste a session below'}</small>
              </div>
            </div>
          </div>

          <div className="deadpool-stat-grid">
            <div className="deadpool-stat"><span>MESSENGER</span><b>{state.facebook_connected ? 'CONNECTED' : 'OFFLINE'}</b></div>
            <div className="deadpool-stat"><span>BOT</span><b>{state.bot_running ? 'RUNNING' : 'PAUSED'}</b></div>
            <div className="deadpool-stat"><span>DATABASE</span><b>{runtime?.database ? 'HEALTHY' : '—'}</b></div>
            <div className="deadpool-stat"><span>UPTIME</span><b>{formatDuration(runtime?.uptime_seconds)}</b></div>
          </div>

          <nav className="deadpool-workspace-tabs" aria-label="Dashboard sections">
            <button className={workspace === 'overview' ? 'is-active' : ''} onClick={() => { setWorkspace('overview'); setActiveSection('overview'); }}>Overview</button>
            <button className={workspace === 'messenger' ? 'is-active' : ''} onClick={() => { setWorkspace('messenger'); setActiveSection('messenger'); }}>Messenger</button>
            <button className={workspace === 'modules' ? 'is-active' : ''} onClick={() => { setWorkspace('modules'); setActiveSection('analytics'); }}>Modules</button>
            <button className={workspace === 'operations' ? 'is-active' : ''} onClick={() => { setWorkspace('operations'); setActiveSection('settings'); }}>Operations</button>
            <button className={workspace === 'activity' ? 'is-active' : ''} onClick={() => { setWorkspace('activity'); setActiveSection('logs'); }}>Activity</button>
          </nav>

          {workspace === 'modules' && (
            <nav className="deadpool-module-nav" aria-label="Bot modules">
              <div className="deadpool-module-nav-head">
                <div>
                  <p className="deadpool-eyebrow">BOT MODULES</p>
                  <h2>Choose a module</h2>
                  <p>Switch between real data surfaces without leaving this workspace.</p>
                </div>
                <span>{NAV.filter((item) => ['users', 'economy', 'rpg', 'games', 'moderation', 'music', 'analytics', 'health'].includes(item.id)).length} modules</span>
              </div>
              <div className="deadpool-module-nav-grid">
                {NAV.filter((item) => ['users', 'economy', 'rpg', 'games', 'moderation', 'music', 'analytics', 'health'].includes(item.id)).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={activeSection === item.id ? 'is-active' : ''}
                      aria-current={activeSection === item.id ? 'page' : undefined}
                      onClick={() => setActiveSection(item.id)}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                      <ChevronRight size={13} className="module-nav-arrow" />
                    </button>
                  );
                })}
              </div>
            </nav>
          )}

          <div className="deadpool-grid" style={{ display: workspace === 'messenger' && activeBot === 'A' ? 'grid' : 'none' }}>
            <div className="deadpool-main-column">
              <ConnectionCard
                state={state}
                busy={connBusy}
                onConnectSession={handleConnectSession}
                onConnectRawCookie={handleConnectRawCookie}
                onReconnect={handleReconnect}
                onDisconnect={handleDisconnect}
              />

              <div className="deadpool-actions">
                <BotStatusCard state={state} busy={botBusy} onStart={handleStartBot} onStop={handleStopBot} />
              </div>
            </div>

            <aside className="deadpool-side">
              <div className="deadpool-panel">
                <div className="deadpool-panel-head">
                  <div><span>QUICK ACCESS</span><h2>Control the bot</h2></div>
                  <Bot size={18} />
                </div>
                <div className="deadpool-nav-grid">
                  {NAV.filter((item) => !['overview', 'messenger', 'settings'].includes(item.id)).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button key={item.id} className={activeSection === item.id ? 'is-active' : ''} onClick={() => selectSection(item.id)}>
                        <Icon size={15} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="deadpool-panel">
                <div className="deadpool-panel-head">
                  <div><span>LIVE SIGNAL</span><h2>Runtime</h2></div>
                  <HeartPulse size={18} />
                </div>
                <div className="deadpool-runtime-list">
                  <div><span>Session</span><b>{state.session_active ? 'ACTIVE' : 'IDLE'}</b></div>
                  <div><span>API</span><b>{apiReady ? 'ONLINE' : 'WAITING'}</b></div>
                  <div><span>Events</span><b>{events.length}</b></div>
                  <div><span>Last connect</span><b>{formatDate(state.last_connected_at)}</b></div>
                </div>
              </div>

              <div className="deadpool-panel deadpool-panel-small">
                <div className="deadpool-panel-head">
                  <div><span>ACCOUNT</span><h2>Dashboard</h2></div>
                  <Settings size={17} />
                </div>
                <button
                  className="deadpool-disconnect"
                  onClick={() => {
                    sessionStorage.removeItem(dashboardKeyStorage());
                    setDashboardKey('');
                    setApiReady(false);
                  }}
                >
                  LOCK DASHBOARD
                </button>
              </div>
            </aside>
          </div>

          {activeBot === 'B' && (
            <div style={{ display: workspace === 'messenger' ? 'block' : 'none' }}>
              <BotBWorkspace dashboardKey={dashboardKey} />
            </div>
          )}

          {workspace === 'modules' && activeSection !== 'overview' && activeSection !== 'messenger' && activeSection !== 'settings' && (
            <div className="deadpool-detail">
              <div className="deadpool-detail-head">
                <div><span>{activeNav?.label || 'MODULE'}</span><h2>{module?.title || activeNav?.label}</h2></div>
                <button onClick={() => setActiveSection('overview')}>CLOSE</button>
              </div>
              {activeSection === 'analytics' ? <AnalyticsSurface analytics={analytics} /> : <ModuleDataSurface section={activeSection} snapshot={snapshot} runtime={runtime} />}
            </div>
          )}

          <div style={{ display: workspace === 'overview' ? 'block' : 'none' }}>
            <OverviewSurface
              state={state}
              runtime={runtime}
              snapshot={snapshot}
              apiReady={apiReady}
              events={events}
              onNavigate={selectSection}
              onManageAccounts={() => {
                setWorkspace('messenger');
                setActiveSection('messenger');
                setMobileNavOpen(false);
              }}
              onRefresh={() => {
                void Promise.all([
                  syncRuntimeState().catch(() => undefined),
                  syncDashboardSnapshot().catch(() => undefined),
                  syncDashboardEvents().catch(() => undefined),
                  syncDashboardAnalytics().catch(() => undefined),
                ]);
              }}
            />
          </div>

          <div className="deadpool-events" style={{ display: workspace === 'overview' ? 'block' : 'none' }}>
            <LiveEventFeed events={events.slice(0, 8)} />
          </div>
          <div style={{ display: workspace === 'activity' ? 'block' : 'none' }}>
            <LogsPanel logs={logs} onClear={handleClearLogs} />
          </div>

          <div style={{ display: workspace === 'operations' ? 'block' : 'none' }}>
            <OperationsHub key={activeBot} botId={activeBot} apiUrl={BOT_CONFIG[activeBot].apiUrl ? `/bot-api/${activeBot}` : ''} dashboardKey={dashboardKey} events={events} />
          </div>

          </>
        </section>
      )}
    </main>
    </Dashboard>
  );

}