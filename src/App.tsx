import { useCallback, useEffect, useMemo, useState } from 'react';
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
import SecurityPanel from '@/components/SecurityPanel';
import PMCenter from '@/components/PMCenter';
import AnalyticsSurface from '@/components/AnalyticsSurface';
import CreativeStudio from '@/components/CreativeStudio';
import OverviewSurface from '@/components/OverviewSurface';
import type { BotLog, BotState, DashboardAnalytics, DashboardEvent, DashboardRuntime, DashboardSnapshot, DashboardUserInspector, LogLevel } from '@/types';
import { clearDashboardSession, getDashboardSessionHeaders, setDashboardSession } from '@/lib/dashboardSession';
import PhotoGallery from '@/components/PhotoGallery';

const DASHBOARD_KEY_STORAGE = 'eclipse_dashboard_key';
const LOG_STORAGE_KEY = 'eclipse_dashboard_logs';

type AccessInvitation = {
  id: number | string;
  role: 'operator' | 'viewer';
  status: 'pending' | 'redeemed' | 'expired' | 'revoked';
  created_at?: string;
  expires_at: string;
  redeemed_at?: string | null;
  revoked_at?: string | null;
};

type AccessAccount = {
  id: number | string;
  email: string;
  role: 'owner' | 'operator' | 'viewer';
  status: 'active' | 'disabled';
  created_at?: string;
  updated_at?: string;
};

async function eclipseAccessApi(path: string, method = 'GET', body?: unknown, extraHeaders: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...getDashboardSessionHeaders(method), ...extraHeaders };
  const response = await fetch(`${path}`, {
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 404) throw new Error('Friend access is not available on the bot API yet. Check that the backend access feature is deployed and enabled.');
    throw new Error(String(payload.error || `ECLIPSE access returned ${response.status}`));
  }
  if (path === '/api/access/login') {
    setDashboardSession(String(payload.sessionToken || ''), String(payload.csrfToken || ''));
  }
  if (path === '/api/access/logout') {
    clearDashboardSession();
  }
  return payload;
}

async function eclipseApi(path: string, method = 'GET', dashboardKey = '', body?: unknown) {
  // Original owner access: the shared key is retained only for this browser
  // tab's session and sent on every protected dashboard API request.
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (dashboardKey) headers['X-ECLIPSE-DASHBOARD-KEY'] = dashboardKey;
  // Never leave the dashboard on its initialization screen indefinitely when
  // the backend is asleep, unreachable, or the preview proxy cannot connect.
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 30000);
  let response: Response;
  try {
    response = await fetch(`${path}`, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('ECLIPSE API request timed out after 30 seconds. Check that Mess Bot 1 is awake and reachable.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) throw new Error('Dashboard API Key is incorrect or no longer valid.');
    if (response.status === 404) throw new Error('This dashboard route is missing on the bot API.');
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
    const raw = localStorage.getItem(LOG_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as BotLog[]).slice(0, 200) : [];
  } catch {
    return [];
  }
}

function persistLogs(logs: BotLog[]) {
  try {
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(logs.slice(0, 200)));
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

type HealthTelemetry = {
  lastSuccessAt: number | null;
  latencyMs: number | null;
  consecutiveFailures: number;
  lastError: string | null;
};

function ModuleDataSurface({
  section,
  snapshot,
  runtime,
  events,
  healthTelemetry,
}: {
  section: GalaxyNodeId;
  snapshot: DashboardSnapshot | null;
  runtime: DashboardRuntime | null;
  events: DashboardEvent[];
  healthTelemetry: HealthTelemetry;
}) {
  if (section === 'health') {
    const rss = runtime?.memory?.rss;
    const heapUsed = runtime?.memory?.heapUsed;
    const heapTotal = runtime?.memory?.heapTotal;
    const heapPercent = typeof heapUsed === 'number' && typeof heapTotal === 'number' && heapTotal > 0
      ? Math.round((heapUsed / heapTotal) * 100)
      : null;
    const lastSuccess = healthTelemetry.lastSuccessAt
      ? new Date(healthTelemetry.lastSuccessAt).toLocaleTimeString()
      : 'Not yet checked';
    const healthState = healthTelemetry.consecutiveFailures > 0 || runtime?.database === false
      ? 'DEGRADED'
      : healthTelemetry.lastSuccessAt
        ? 'RESPONDING'
        : 'WAITING';
    const metrics: Array<[string, string, string]> = [
      ['Database', runtime?.database === true ? 'Healthy' : runtime?.database === false ? 'Unavailable' : 'Checking', runtime?.database === true ? 'Connection check passed' : runtime?.database === false ? 'Latest check failed' : 'No result reported'],
      ['Process uptime', formatDuration(runtime?.uptime_seconds), 'Current process lifetime'],
      ['Node.js', runtime?.node_version || '—', 'Runtime version'],
      ['Resident memory', formatBytes(rss), 'RSS'],
      ['Heap used', formatBytes(heapUsed), heapPercent === null ? 'V8 heap in use' : `V8 heap · ${heapPercent}% of allocated capacity`],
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
          <span className={(healthTelemetry.consecutiveFailures > 0 || runtime?.database === false) ? 'ops-health-pill is-bad' : healthTelemetry.lastSuccessAt ? 'ops-health-pill is-good' : 'ops-health-pill is-pending'}>
            {healthState}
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
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {[
            ['Health API latency', healthTelemetry.latencyMs === null ? '—' : `${healthTelemetry.latencyMs} ms`],
            ['Last successful check', lastSuccess],
            ['Consecutive failures', String(healthTelemetry.consecutiveFailures)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
              <p className="text-[9px] uppercase tracking-[.13em] text-white/35">{label}</p>
              <p className="mt-1 text-xs font-semibold text-white/75">{value}</p>
            </div>
          ))}
        </div>
        {healthTelemetry.lastError && (
          <div className="mt-3 rounded-xl border border-rose-400/20 bg-rose-400/[.06] px-3 py-2.5" role="status">
            <p className="text-[9px] font-bold uppercase tracking-[.14em] text-rose-300">Latest health check error</p>
            <p className="mt-1 break-words text-[10px] leading-5 text-rose-100/65">{healthTelemetry.lastError}</p>
          </div>
        )}
        <div className="mt-5 border-t border-white/10 pt-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-[9px] uppercase tracking-[.18em] text-white/35">incident timeline</p>
              <p className="mt-1 text-xs text-white/70">Latest recorded runtime events</p>
            </div>
            <span className="text-[9px] text-white/30">{events.length} loaded</span>
          </div>
          {events.length ? (
            <div className="space-y-2">
              {events.slice(0, 8).map(event => (
                <article key={event.id} className="flex gap-3 rounded-lg border border-white/5 bg-white/[.02] px-3 py-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300/70" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[9px] font-semibold uppercase tracking-[.12em] text-white/40">{event.type}</span>
                      <time className="text-[9px] text-white/25" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
                    </div>
                    <p className="mt-1 break-words text-[10px] leading-5 text-white/65">{event.message}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-white/5 bg-white/[.02] px-3 py-4 text-center text-[10px] text-white/30">No runtime events have been recorded yet.</p>
          )}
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

export default function App() {
  const [state, setState] = useState<BotState>(DEFAULT_STATE);
  const [logs, setLogs] = useState<BotLog[]>(loadStoredLogs);
  const [loading, setLoading] = useState(true);
  const [connBusy, setConnBusy] = useState(false);
  const [botBusy, setBotBusy] = useState(false);
  const [globalBanatBusy, setGlobalBanatBusy] = useState(false);
  const [dashboardKey, setDashboardKey] = useState(() => {
    try { return sessionStorage.getItem(DASHBOARD_KEY_STORAGE) || ''; } catch { return ''; }
  });

  const [accessAccount, setAccessAccount] = useState<AccessAccount | null>(null);
  const [authChecked, setAuthChecked] = useState(true);
  const [accessMode, setAccessMode] = useState<'login' | 'redeem' | 'bootstrap'>('login');
  const [accessEmail, setAccessEmail] = useState('');
  const [accessPassword, setAccessPassword] = useState('');
  const [accessPasskey, setAccessPasskey] = useState('');
  const [bootstrapDashboardKey, setBootstrapDashboardKey] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessError, setAccessError] = useState('');
  const [accessNotice, setAccessNotice] = useState('');
  const [inviteRole, setInviteRole] = useState<'operator' | 'viewer'>('viewer');
  const [generatedInvite, setGeneratedInvite] = useState('');
  const [friendAccounts, setFriendAccounts] = useState<AccessAccount[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountActionId, setAccountActionId] = useState<string | null>(null);
  const [accountsError, setAccountsError] = useState('');
  const [friendInvitations, setFriendInvitations] = useState<AccessInvitation[]>([]);
  const [invitationsLoaded, setInvitationsLoaded] = useState(false);
  const [invitationsLoading, setInvitationsLoading] = useState(false);
  const [invitationActionId, setInvitationActionId] = useState<string | null>(null);
  const [apiReady, setApiReady] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [runtime, setRuntime] = useState<DashboardRuntime | null>(null);
  const [healthTelemetry, setHealthTelemetry] = useState<HealthTelemetry>({
    lastSuccessAt: null,
    latencyMs: null,
    consecutiveFailures: 0,
    lastError: null,
  });
  const [events, setEvents] = useState<DashboardEvent[]>([]);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [inspector, setInspector] = useState<DashboardUserInspector | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorBusy, setInspectorBusy] = useState(false);
  const [inspectorThreadId, setInspectorThreadId] = useState('');
  const [inspectorUserId, setInspectorUserId] = useState('');
  const [activeSection, setActiveSection] = useState<GalaxyNodeId>('overview');
  const [workspace, setWorkspace] = useState<'overview' | 'messenger' | 'modules' | 'operations' | 'activity' | 'creative' | 'photos'>('overview');
  const [dashboardPage, setDashboardPage] = useState<DashboardPage>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);

  const [nowPlaying, setNowPlaying] = useState<{ source: string; title: string; artist: string; playing: boolean; updatedAt?: number } | null>(() => {
    try { return JSON.parse(localStorage.getItem('eclipse_now_playing_v1') || 'null'); } catch { return null; }
  });

  useEffect(() => {
    const sync = (event?: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : null;
      if (detail !== undefined && detail !== null) setNowPlaying(detail);
      else {
        try { setNowPlaying(JSON.parse(localStorage.getItem('eclipse_now_playing_v1') || 'null')); } catch { setNowPlaying(null); }
      }
    };
    const onStorage = (event: StorageEvent) => { if (event.key === 'eclipse_now_playing_v1') sync(); };
    window.addEventListener('eclipse:now-playing', sync);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('eclipse:now-playing', sync); window.removeEventListener('storage', onStorage); };
  }, []);

  useEffect(() => {
    // Shared-key login does not depend on cookies, Passkeys, or account sessions.
    setAuthChecked(true);
  }, []);

  useEffect(() => {
    const onAccessExpired = () => {
      clearDashboardSession();
      setAccessAccount(null);
      setApiReady(false);
      setAccessMode('login');
      setAccessError('Your ECLIPSE session expired or was revoked. Please sign in again.');
    };
    window.addEventListener('eclipse-access-expired', onAccessExpired);
    return () => window.removeEventListener('eclipse-access-expired', onAccessExpired);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && panelOpen) setPanelOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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

  const submitAccessForm = async () => {
    setAccessBusy(true);
    setAccessError('');
    setAccessNotice('');
    try {
      if (accessMode === 'login') {
        const key = accessPasskey.trim();
        if (!key) throw new Error('Enter your Dashboard API Key.');
        sessionStorage.setItem(DASHBOARD_KEY_STORAGE, key);
        setDashboardKey(key);
        setAccessAccount(null);
        setAccessPasskey('');
        setLoading(true);
        setApiError(null);
      } else if (accessMode === 'redeem') {
        const redeemed = await eclipseAccessApi('/api/access/invitations/redeem', 'POST', { token: inviteToken.trim(), passkey: accessPasskey });
        setAccessMode('login');
        setAccessPasskey('');
        setInviteToken('');
        setAccessNotice('Invitation accepted. You can now sign in using your Passkey.');
      } else if (accessMode === 'bootstrap') {
        await eclipseAccessApi('/api/access/bootstrap', 'POST', { passkey: accessPasskey }, { 'X-ECLIPSE-DASHBOARD-KEY': bootstrapDashboardKey });
        setAccessMode('login');
        setAccessPasskey('');
        setBootstrapDashboardKey('');
        setAccessNotice('Owner access configured. Sign in using your Passkey.');
      } else {
        throw new Error('Choose an access action to continue.');
      }
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : 'Access request failed.');
    } finally {
      setAccessBusy(false);
    }
  };

  const loadFriendInvitations = async () => {
    setInvitationsLoading(true);
    setAccountsError('');
    try {
      const data = await eclipseAccessApi('/api/access/invitations');
      setFriendInvitations(Array.isArray(data.invitations) ? data.invitations as AccessInvitation[] : []);
      setInvitationsLoaded(true);
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Could not load invitations.');
    } finally {
      setInvitationsLoading(false);
    }
  };

  const createFriendInvitation = async () => {
    setAccessBusy(true);
    setAccessError('');
    setAccessNotice('');
    setGeneratedInvite('');
    try {
      const data = await eclipseAccessApi('/api/access/invitations', 'POST', { role: inviteRole, ttlMs: 24 * 60 * 60 * 1000 });
      setGeneratedInvite(String(data.invitation?.token || ''));
      setAccessNotice('One-time invitation created. Share it privately with the intended friend.');
      await loadFriendInvitations();
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : 'Could not create invitation.');
    } finally {
      setAccessBusy(false);
    }
  };

  const revokeFriendInvitation = async (invitation: AccessInvitation) => {
    const id = String(invitation.id);
    if (!window.confirm('Revoke this unused invitation? Anyone holding its token will no longer be able to redeem it.')) return;
    setInvitationActionId(id);
    setAccountsError('');
    try {
      const data = await eclipseAccessApi(`/api/access/invitations/${encodeURIComponent(id)}`, 'DELETE');
      const updated = data.invitation as AccessInvitation;
      setFriendInvitations(current => current.map(item => String(item.id) === id ? updated : item));
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Could not revoke this invitation.');
    } finally {
      setInvitationActionId(null);
    }
  };

  const loadFriendAccounts = async () => {
    setAccountsLoading(true);
    setAccountsError('');
    try {
      const data = await eclipseAccessApi('/api/access/accounts');
      setFriendAccounts(Array.isArray(data.accounts) ? data.accounts as AccessAccount[] : []);
      setAccountsLoaded(true);
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Could not load friend accounts.');
    } finally {
      setAccountsLoading(false);
    }
  };

  const updateFriendAccount = async (account: AccessAccount, changes: { role?: 'operator' | 'viewer'; status?: 'active' | 'disabled' }) => {
    const id = String(account.id);
    setAccountActionId(id);
    setAccountsError('');
    try {
      const data = await eclipseAccessApi(`/api/access/accounts/${encodeURIComponent(id)}`, 'PATCH', changes);
      const updated = data.account as AccessAccount;
      setFriendAccounts(current => current.map(item => String(item.id) === id ? updated : item));
    } catch (error) {
      setAccountsError(error instanceof Error ? error.message : 'Could not update this account.');
    } finally {
      setAccountActionId(null);
    }
  };

  const lockDashboard = async () => {
    sessionStorage.removeItem(DASHBOARD_KEY_STORAGE);
    setDashboardKey('');
    setAccessAccount(null);
    setApiReady(false);
    setSnapshot(null);
    setRuntime(null);
    setEvents([]);
    setAnalytics(null);
    setAccessMode('login');
  };

  const syncRuntimeState = useCallback(async () => {
    if (!dashboardKey && !accessAccount) {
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
  }, [dashboardKey, accessAccount]);
  
  const syncDashboardSnapshot = useCallback(async () => {
    if (!dashboardKey && !accessAccount) {
      setSnapshot(null);
      setRuntime(null);
      return null;
    }

    const healthStartedAt = performance.now();
    const healthRequest = eclipseApi('/api/dashboard/health', 'GET', dashboardKey)
      .then((result) => {
        setHealthTelemetry(() => ({
          lastSuccessAt: Date.now(),
          latencyMs: Math.max(0, Math.round(performance.now() - healthStartedAt)),
          consecutiveFailures: 0,
          lastError: null,
        }));
        return result;
      })
      .catch((error: unknown) => {
        const message = (error instanceof Error ? error.message : 'Health endpoint request failed.').slice(0, 240);
        setHealthTelemetry(previous => ({
          ...previous,
          consecutiveFailures: previous.consecutiveFailures + 1,
          lastError: message,
        }));
        throw error;
      });
    const [snapshotResult, healthResult] = await Promise.allSettled([
      eclipseApi('/api/dashboard/snapshot', 'GET', dashboardKey),
      healthRequest,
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
  }, [dashboardKey, accessAccount]);
  const syncDashboardEvents = useCallback(async () => {
    if (!dashboardKey && !accessAccount) { setEvents([]); return; }
    const data = await eclipseApi('/api/dashboard/events?limit=80', 'GET', dashboardKey);
    setEvents(Array.isArray(data.events) ? data.events : []);
  }, [dashboardKey, accessAccount]);

  const syncDashboardAnalytics = useCallback(async () => {
    if (!dashboardKey && !accessAccount) { setAnalytics(null); return; }
    const data = await eclipseApi('/api/dashboard/analytics?hours=24', 'GET', dashboardKey);
    setAnalytics(data.analytics ?? null);
  }, [dashboardKey, accessAccount]);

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
  }, [addLog, dashboardKey, accessAccount, inspectorThreadId, inspectorUserId]);



  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!authChecked) return;
      if (!dashboardKey && !accessAccount) {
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
  }, [dashboardKey, accessAccount, authChecked, syncRuntimeState, syncDashboardSnapshot, syncDashboardEvents, syncDashboardAnalytics]);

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

  const handleDisableAllBanat = async () => {
    if (!window.confirm('Turn off / and \\ Banat in every known group chat?')) return;

    await runAction(async () => {
      await addLog('warn', 'Disabling all / and \\ Banat pools across known group chats…', 'bot');
      const result = await eclipseApi('/api/dashboard/banat/disable-all', 'POST', dashboardKey);
      await syncDashboardSnapshot();
      await addLog(
        'success',
        `Disabled / and \\ Banat pools across ${Number(result.group_count || 0)} group chats`,
        'bot'
      );
    }, setGlobalBanatBusy, 'bot');
  };

  const handleClearLogs = () => {
    setLogs([]);
    try {
      localStorage.removeItem(LOG_STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
  };

  const visibleNav = useMemo(() => {
    if (!accessAccount || accessAccount.role === 'owner') return NAV;
    if (accessAccount.role === 'operator') return NAV.filter((item) => ['overview', 'messenger', 'music', 'analytics', 'logs', 'health'].includes(item.id));
    return NAV.filter((item) => ['overview', 'analytics', 'logs', 'health'].includes(item.id));
  }, [accessAccount]);

  const selectSection = (id: GalaxyNodeId) => {
    if (!visibleNav.some((item) => item.id === id)) return;
    setActiveSection(id);
    setWorkspace(id === 'overview' ? 'overview' : id === 'messenger' ? 'messenger' : id === 'logs' ? 'activity' : id === 'settings' ? 'operations' : 'modules');
    setPanelOpen(true);
    setMobileNavOpen(false);
  };

  const navigateDashboardPage = (page: DashboardPage) => {
    if (page === 'creative' && accessAccount?.role && accessAccount.role !== 'owner') return;
    if (page === 'photos' && accessAccount?.role && accessAccount.role !== 'owner') return;
    if (accessAccount?.role === 'viewer' && !['overview', 'analytics'].includes(page)) return;
    if (accessAccount?.role === 'operator' && ['groups', 'moderation', 'session', 'security', 'pm'].includes(page)) return;
    if (accessAccount?.role === 'viewer' && page === 'modules') return;
    setDashboardPage(page);
    if (page === 'overview') { setWorkspace('overview'); setActiveSection('overview'); }
    else if (page === 'groups') { setWorkspace('operations'); setActiveSection('settings'); }
    else if (page === 'moderation') { setWorkspace('operations'); setActiveSection('moderation'); }
    else if (page === 'analytics') { setWorkspace('modules'); setActiveSection('analytics'); }
    else if (page === 'session') { setWorkspace('messenger'); setActiveSection('messenger'); }
    else if (page === 'security') { setWorkspace('operations'); setActiveSection('settings'); }
    else if (page === 'creative') { setWorkspace('creative'); setActiveSection('overview'); }
    else if (page === 'photos') { setWorkspace('photos'); setActiveSection('overview'); }
    else { setWorkspace('modules'); setActiveSection(accessAccount?.role === 'operator' ? 'music' : 'games'); }
    setPanelOpen(true);
    setMobileNavOpen(false);
  };
  const commandItems = useMemo(() => [
    ...visibleNav.map((item) => ({ id: `nav:${item.id}`, label: `Open ${item.label}`, hint: `Navigate to the ${item.label.toLowerCase()} constellation`, keywords: item.label })),
    { id: 'action:reconnect', label: 'Reconnect Messenger', hint: 'Request a fresh Messenger listener connection', keywords: 'facebook session messenger' },
    { id: 'action:start', label: 'Start message handling', hint: 'Enable ECLIPSE message processing', keywords: 'bot runtime start' },
    { id: 'action:stop', label: 'Pause message handling', hint: 'Pause ECLIPSE message processing', keywords: 'bot runtime stop pause', danger: true },
    { id: 'action:music-pause', label: 'Pause music queue', hint: 'Stop new music jobs from starting', keywords: 'music queue' },
    { id: 'action:music-resume', label: 'Resume music queue', hint: 'Allow queued music jobs to continue', keywords: 'music queue' },
    { id: 'action:refresh', label: 'Refresh command center', hint: 'Pull the latest runtime, snapshot and analytics data', keywords: 'refresh reload sync' },
    { id: 'action:inspect', label: 'Inspect a user', hint: 'Open the deep Messenger + RPG user inspector', keywords: 'user player profile' },
  ].filter((item) => {
    if (!accessAccount || accessAccount.role === 'owner') return true;
    if (accessAccount.role === 'viewer') return item.id.startsWith('nav:') || item.id === 'action:refresh';
    return !['action:reconnect', 'action:inspect'].includes(item.id);
  }), [visibleNav, accessAccount]);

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

  const activeNav = visibleNav.find((item) => item.id === activeSection);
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
    <Dashboard page={dashboardPage} onNavigate={navigateDashboardPage} apiReady={apiReady} role={accessAccount?.role || 'owner'} onRefresh={() => void handleCommand("action:refresh")}>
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
          {nowPlaying && <div title={nowPlaying.title + ' · ' + nowPlaying.artist} className="flex max-w-[140px] items-center gap-2 rounded-full sm:max-w-[240px] border border-emerald-300/20 bg-emerald-300/[.07] px-3 py-2 sm:flex">
            <span className={nowPlaying.playing ? 'h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,.7)]' : 'h-2 w-2 rounded-full bg-white/30'} />
            <Music2 size={13} className="shrink-0 text-emerald-200/80"/>
            <span className="min-w-0 truncate text-[9px] font-semibold text-white/75">{nowPlaying.title}</span>
            <span className="shrink-0 text-[8px] uppercase tracking-wider text-white/35">{nowPlaying.source} · {nowPlaying.playing ? 'LIVE' : 'PAUSED'}</span>
          </div>}
          <div className={apiReady ? 'deadpool-status is-live' : 'deadpool-status'}>
            <span />
            {apiReady ? 'ONLINE' : 'OFFLINE'}
          </div>
          <button className="deadpool-refresh" onClick={() => void handleCommand('action:refresh')} title="Refresh dashboard" aria-label="Refresh dashboard">
            <Activity size={16} />
          </button>
        </div>
      </header>

      {dashboardPage === 'groups' && (
        <section className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#101014] p-5 sm:mx-6" aria-label="Nocturne music player">
          <div>
            <p className="text-[9px] uppercase tracking-[.2em] text-white/40">PERSONAL AUDIO / SPOTIFY</p>
            <h2 className="mt-1 text-lg font-semibold text-white/90">Nocturne</h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/45">Your Spotify player, available across ECLIPSE. Open the same player without starting another Spotify session.</p>
          </div>
          <button type="button" onClick={() => window.dispatchEvent(new Event('eclipse:open-nocturne'))} className="inline-flex min-h-10 items-center rounded-xl border border-amber-200/20 bg-amber-100/[.08] px-4 text-xs font-semibold text-amber-100 transition hover:bg-amber-100/[.13]">Open Nocturne</button>
        </section>
      )}

      {!dashboardKey && !accessAccount ? (
        <section className="deadpool-login">
          <div className="deadpool-login-card">
            <p className="deadpool-eyebrow">ECLIPSE PRIVATE ACCESS</p>
            <h1>Welcome back.</h1>
            <p>Enter your Dashboard API Key to access ECLIPSE.</p>
            <input className="deadpool-input mt-3" type="password" autoComplete="current-password" placeholder="Dashboard API Key" value={accessPasskey} onChange={(event) => setAccessPasskey(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void submitAccessForm(); }} />
            {accessError && <p role="alert" className="mt-3 text-xs text-rose-300">{accessError}</p>}
            {accessNotice && <p role="status" className="mt-3 text-xs text-emerald-300">{accessNotice}</p>}
            <button className="deadpool-button mt-4 w-full justify-center" disabled={accessBusy} onClick={() => void submitAccessForm()}>
              {accessBusy ? 'PLEASE WAIT…' : 'UNLOCK DASHBOARD'} <ChevronRight size={16} />
            </button>
            <div className="deadpool-mini-links">
              <span>SHARED KEY AUTHENTICATION</span><span>ORIGIN RESTRICTED</span><span>SECURE ACCESS</span>
            </div>
          </div>
        </section>
      ) : (
        <section className="deadpool-dashboard">
          {dashboardPage === 'pm' ? <PMCenter request={(path, method = 'GET', body) => eclipseApi(path, method, dashboardKey, body)} /> : dashboardPage === 'security' ? <SecurityPanel /> : <>
          {apiError && (
            <div className="deadpool-alert">
              <strong>Dashboard error</strong>
              <span>{apiError}</span>
            </div>
          )}

          <div className="deadpool-hero" style={{ display: workspace === 'creative' ? 'none' : undefined }}>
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

          <div className="deadpool-stat-grid" style={{ display: workspace === 'creative' ? 'none' : undefined }}>
            <div className="deadpool-stat"><span>MESSENGER</span><b>{state.facebook_connected ? 'CONNECTED' : 'OFFLINE'}</b></div>
            <div className="deadpool-stat"><span>BOT</span><b>{state.bot_running ? 'RUNNING' : 'PAUSED'}</b></div>
            <div className="deadpool-stat"><span>DATABASE</span><b>{runtime?.database ? 'HEALTHY' : '—'}</b></div>
            <div className="deadpool-stat"><span>UPTIME</span><b>{formatDuration(runtime?.uptime_seconds)}</b></div>
          </div>

          <nav className="deadpool-workspace-tabs" aria-label="Dashboard sections">
            <button className={workspace === 'overview' ? 'is-active' : ''} onClick={() => { setWorkspace('overview'); setActiveSection('overview'); }}>Overview</button>
            {(!accessAccount || accessAccount.role === 'owner') && <button className={workspace === 'messenger' ? 'is-active' : ''} onClick={() => { setWorkspace('messenger'); setActiveSection('messenger'); }}>Messenger</button>}
            {accessAccount?.role !== 'viewer' && <button className={workspace === 'modules' ? 'is-active' : ''} onClick={() => { setWorkspace('modules'); setActiveSection(accessAccount?.role === 'operator' ? 'music' : 'analytics'); }}>Modules</button>}
            {(!accessAccount || accessAccount.role === 'owner') && <button className={workspace === 'operations' ? 'is-active' : ''} onClick={() => { setWorkspace('operations'); setActiveSection('settings'); }}>Operations</button>}
            <button className={workspace === 'activity' ? 'is-active' : ''} onClick={() => { setWorkspace('activity'); setActiveSection('logs'); }}>Activity</button>
            {(!accessAccount || accessAccount.role === 'owner') && <button className={workspace === 'photos' ? 'is-active' : ''} onClick={() => { setWorkspace('photos'); setActiveSection('overview'); }}>Photos</button>}
            {(!accessAccount || accessAccount.role === 'owner') && <button className={workspace === 'creative' ? 'is-active' : ''} onClick={() => { setWorkspace('creative'); setDashboardPage('creative'); setActiveSection('overview'); }}>Creative Studio</button>}
          </nav>

          {workspace === 'creative' && (!accessAccount || accessAccount.role === 'owner') && <CreativeStudio />}
          {workspace === 'photos' && (!accessAccount || accessAccount.role === 'owner') && <PhotoGallery dashboardKey={dashboardKey} />}

          {workspace === 'modules' && (
            <nav className="deadpool-module-nav" aria-label="Bot modules">
              <div className="deadpool-module-nav-head">
                <div>
                  <p className="deadpool-eyebrow">BOT MODULES</p>
                  <h2>Choose a module</h2>
                  <p>Switch between real data surfaces without leaving this workspace.</p>
                </div>
                <span>{visibleNav.filter((item) => ['users', 'economy', 'rpg', 'games', 'moderation', 'music', 'analytics', 'health'].includes(item.id)).length} modules</span>
              </div>
              <div className="deadpool-module-nav-grid">
                {visibleNav.filter((item) => ['users', 'economy', 'rpg', 'games', 'moderation', 'music', 'analytics', 'health'].includes(item.id)).map((item) => {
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

          <div className="deadpool-grid" style={{ display: workspace === 'messenger' && (!accessAccount || accessAccount.role === 'owner') ? 'grid' : 'none' }}>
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
                  {visibleNav.filter((item) => !['overview', 'messenger', 'settings'].includes(item.id)).map((item) => {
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
                {accessAccount?.role === 'owner' && (
                  <div className="mt-3 space-y-2">
                    <label className="block text-[9px] uppercase tracking-[.15em] text-white/35">Friend invitation role</label>
                    <select className="deadpool-input w-full" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'operator' | 'viewer')}>
                      <option value="viewer">Viewer · read only</option>
                      <option value="operator">Operator · approved controls</option>
                    </select>
                    <button className="deadpool-button w-full justify-center" disabled={accessBusy} onClick={() => void createFriendInvitation()}>
                      {accessBusy ? 'PLEASE WAIT…' : 'CREATE 24H INVITE'}
                    </button>
                    {generatedInvite && <div className="rounded-lg border border-white/10 bg-black/30 p-2"><p className="mb-1 text-[9px] text-white/40">ONE-TIME TOKEN · COPY AND SHARE PRIVATELY</p><code className="break-all text-[10px] text-white/75">{generatedInvite}</code><button type="button" className="deadpool-button mt-2 w-full justify-center" onClick={() => { void navigator.clipboard.writeText(generatedInvite).then(() => setAccessNotice('Invitation token copied.')).catch(() => setAccessNotice('Clipboard unavailable. Copy the token manually.')); }}>COPY INVITATION</button></div>}
                    <div className="mt-4 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <div><p className="text-[9px] uppercase tracking-[.15em] text-white/35">Invitations</p><p className="mt-1 text-[10px] text-white/45">Track expiry and revoke unused links.</p></div>
                        <button type="button" className="deadpool-button" disabled={invitationsLoading} onClick={() => void loadFriendInvitations()}>{invitationsLoading ? 'LOADING…' : invitationsLoaded ? 'REFRESH' : 'LOAD INVITES'}</button>
                      </div>
                      {invitationsLoaded && (
                        <div className="mt-3 space-y-2">
                          {friendInvitations.length === 0 && <p className="text-[10px] text-white/35">No invitations found.</p>}
                          {friendInvitations.map(invitation => {
                            const id = String(invitation.id);
                            const busy = invitationActionId === id;
                            const canRevoke = invitation.status === 'pending' || invitation.status === 'expired';
                            return (
                              <div key={id} className="rounded-lg border border-white/10 bg-black/20 p-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-[10px] text-white/70">{invitation.role.toUpperCase()} INVITE</p>
                                  <span className={invitation.status === 'pending' ? 'text-[9px] text-emerald-300' : 'text-[9px] text-white/35'}>{invitation.status.toUpperCase()}</span>
                                </div>
                                <p className="mt-1 text-[9px] text-white/35">Expires {new Date(invitation.expires_at).toLocaleString()}</p>
                                {invitation.created_at && <p className="mt-1 text-[8px] text-white/25">Created {formatDate(invitation.created_at)}</p>}
                                {canRevoke && <button type="button" className="deadpool-button mt-2 w-full justify-center" disabled={busy} onClick={() => void revokeFriendInvitation(invitation)}>{busy ? 'REVOKING…' : 'REVOKE INVITE'}</button>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="mt-4 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <div><p className="text-[9px] uppercase tracking-[.15em] text-white/35">Access management</p><p className="mt-1 text-[10px] text-white/45">Review friends and control their access.</p></div>
                        <button type="button" className="deadpool-button" disabled={accountsLoading} onClick={() => void loadFriendAccounts()}>{accountsLoading ? 'LOADING…' : accountsLoaded ? 'REFRESH' : 'LOAD FRIENDS'}</button>
                      </div>
                      {accountsError && <p role="alert" className="mt-2 text-[10px] text-rose-300">{accountsError}</p>}
                      {accountsLoaded && (
                        <div className="mt-3 space-y-2">
                          {friendAccounts.length === 0 && <p className="text-[10px] text-white/35">No accounts found.</p>}
                          {friendAccounts.map(account => {
                            const isOwner = account.role === 'owner';
                            const busy = accountActionId === String(account.id);
                            return (
                              <div key={String(account.id)} className="rounded-lg border border-white/10 bg-black/20 p-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0"><p className="break-all text-[11px] text-white/75">{account.email}</p><p className="mt-1 text-[9px] text-white/35">{account.role.toUpperCase()} · {account.status.toUpperCase()}</p></div>
                                  <span className="shrink-0 text-[8px] text-white/30">{isOwner ? 'OWNER' : 'FRIEND'}</span>
                                </div>
                                {!isOwner && (
                                  <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                                    <select aria-label={`Role for ${account.email}`} className="deadpool-input min-w-0" value={account.role} disabled={busy || account.status === 'disabled'} onChange={event => void updateFriendAccount(account, { role: event.target.value as 'operator' | 'viewer' })}>
                                      <option value="viewer">Viewer · read only</option>
                                      <option value="operator">Operator · approved controls</option>
                                    </select>
                                    <button type="button" className="deadpool-button" disabled={busy} onClick={() => { if (account.status === 'active' && !window.confirm(`Disable access for ${account.email}? Their active sessions will be revoked.`)) return; void updateFriendAccount(account, { status: account.status === 'active' ? 'disabled' : 'active' }); }}>{busy ? '…' : account.status === 'active' ? 'DISABLE' : 'RE-ENABLE'}</button>
                                  </div>
                                )}
                                {account.status === 'disabled' && !isOwner && <p className="mt-2 text-[9px] text-amber-200/70">Sessions revoked. Re-enabling does not restore old sessions.</p>}
                                {account.created_at && <p className="mt-2 text-[8px] text-white/25">Added {formatDate(account.created_at)}</p>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {accessError && <p role="alert" className="text-[10px] text-rose-300">{accessError}</p>}
                    {accessNotice && <p role="status" className="text-[10px] text-emerald-300">{accessNotice}</p>}
                  </div>
                )}
                <div className="mt-3 text-[10px] text-white/40">{accessAccount ? `${accessAccount.email} · ${accessAccount.role.toUpperCase()}` : 'Legacy dashboard key session'}</div>
                <button className="deadpool-disconnect mt-2" onClick={() => void lockDashboard()}>
                  {accessAccount ? 'SIGN OUT' : 'LOCK DASHBOARD'}
                </button>
              </div>
            </aside>
          </div>

          {workspace === 'modules' && activeSection !== 'overview' && activeSection !== 'messenger' && activeSection !== 'settings' && (
            <div className="deadpool-detail">
              <div className="deadpool-detail-head">
                <div><span>{activeNav?.label || 'MODULE'}</span><h2>{module?.title || activeNav?.label}</h2></div>
                <button onClick={() => setActiveSection('overview')}>CLOSE</button>
              </div>
              <ModuleDataSurface section={activeSection} snapshot={snapshot} runtime={runtime} events={events} healthTelemetry={healthTelemetry} />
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

          <div className="deadpool-events" style={{ display: workspace === 'overview' || workspace === 'activity' ? 'block' : 'none' }}>
            <LiveEventFeed events={events.slice(0, 8)} />
          </div>

          <div style={{ display: workspace === 'operations' && (!accessAccount || accessAccount.role === 'owner') ? 'block' : 'none' }}>
            <OperationsHub
              dashboardKey={dashboardKey}
              authenticated={Boolean(accessAccount || dashboardKey)}
              events={events}
              globalBanatBusy={globalBanatBusy}
              onDisableAllBanat={() => void handleDisableAllBanat()}
            />
          </div>
          </>}
        </section>
      )}
    </main>
    </Dashboard>
  );

}