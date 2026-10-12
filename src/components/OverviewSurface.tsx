import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Database,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import type { BotState, DashboardEvent, DashboardRuntime, DashboardSnapshot } from '@/types';
import type { GalaxyNodeId } from '@/components/GalaxyCanvas';

type Props = {
  state: BotState;
  runtime: DashboardRuntime | null;
  snapshot: DashboardSnapshot | null;
  apiReady: boolean;
  events: DashboardEvent[];
  onNavigate: (section: GalaxyNodeId) => void;
  onRefresh: () => void;
};

function count(value: number | string | null | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString() : '—';
}

function memory(value: number | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  return value < 1024 * 1024
    ? Math.round(value / 1024) + ' KB'
    : (value / 1024 / 1024).toFixed(1) + ' MB';
}

function when(value: string | number | undefined) {
  if (!value) return 'No timestamp';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export default function OverviewSurface({ state, runtime, snapshot, apiReady, events, onNavigate, onRefresh }: Props) {
  const issues: Array<{ title: string; detail: string }> = [];
  if (apiReady && !state.facebook_connected) {
    issues.push({ title: 'Messenger is disconnected', detail: 'Open Messenger to inspect the session or request a reconnect.' });
  }
  if (apiReady && !state.bot_running) {
    issues.push({ title: 'Message handling is paused', detail: 'The process can be online while bot message handling is stopped.' });
  }
  if (apiReady && runtime?.database === false) {
    issues.push({ title: 'Database health check failed', detail: 'Check Bot Health and the server logs before changing settings.' });
  }
  if (apiReady && state.login_error) {
    issues.push({ title: 'Latest session error', detail: state.login_error });
  }

  const metrics = [
    { label: 'Known users', value: snapshot ? count(snapshot.users.total_users) : '—', icon: Users, detail: 'Database snapshot' },
    { label: 'AutoMod incidents · 24h', value: snapshot ? count(snapshot.moderation.incidents_24h) : '—', icon: ShieldCheck, detail: 'Recorded incidents' },
    { label: 'Process memory', value: memory(runtime?.memory?.rss), icon: Activity, detail: 'Resident memory (RSS)' },
    { label: 'Recent events', value: apiReady ? count(events.length) : '—', icon: MessageCircle, detail: 'Events currently loaded' },
  ];

  return (
    <section className="command-surface mb-4 overflow-hidden" aria-label="Operational overview">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[9px] uppercase tracking-[.22em] text-white/35">OPERATIONS / OVERVIEW</p>
          <h2 className="mt-1 text-lg font-semibold text-white/85">System at a glance</h2>
          <p className="mt-1 text-xs text-white/40">
            {snapshot ? 'Data snapshot: ' + when(snapshot.generated_at) : apiReady ? 'Waiting for the first data snapshot.' : 'Unlock the dashboard to load live operational data.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={!apiReady}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-3 py-2 text-xs text-white/70 transition hover:bg-white/[.08] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <RefreshCw size={13} /> Refresh data
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon, detail }) => (
          <div key={label} className="rounded-xl border border-white/[.07] bg-white/[.025] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] uppercase tracking-[.12em] text-white/40">{label}</p>
              <Icon size={14} className="shrink-0 text-white/35" />
            </div>
            <p className="mt-2 text-xl font-semibold text-white/85">{value}</p>
            <p className="mt-1 text-[10px] text-white/30">{detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[1.15fr_.85fr]">
        <div className="rounded-xl border border-white/[.07] bg-black/10 p-3">
          <div className="mb-3 flex items-center gap-2">
            {issues.length ? <AlertTriangle size={15} className="text-amber-300/80" /> : apiReady ? <CheckCircle2 size={15} className="text-emerald-300/80" /> : <Activity size={15} className="text-white/45" />}
            <h3 className="text-xs font-medium text-white/75">{issues.length ? 'Needs attention' : apiReady ? 'No reported issues' : 'Live status not confirmed'}</h3>
          </div>
          {issues.length ? (
            <div className="space-y-2">
              {issues.map(issue => (
                <div key={issue.title} className="rounded-lg border border-amber-200/10 bg-amber-200/[.035] px-3 py-2">
                  <p className="text-xs text-white/75">{issue.title}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-white/40">{issue.detail}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-white/40">
              {apiReady ? 'The current health checks have not reported a problem. This does not replace a live Messenger test.' : 'Connect the dashboard API and unlock live controls to check Messenger, bot and database status.'}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-white/[.07] bg-black/10 p-3">
          <div className="mb-3 flex items-center gap-2">
            <Wrench size={15} className="text-white/45" />
            <h3 className="text-xs font-medium text-white/75">Quick access</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Messenger', icon: MessageCircle, section: 'messenger' as GalaxyNodeId },
              { label: 'AutoMod', icon: ShieldCheck, section: 'moderation' as GalaxyNodeId },
              { label: 'Analytics', icon: BarChart3, section: 'analytics' as GalaxyNodeId },
              { label: 'Operations', icon: Bot, section: 'settings' as GalaxyNodeId },
            ].map(({ label, icon: Icon, section }) => (
              <button
                key={label}
                type="button"
                onClick={() => onNavigate(section)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/[.07] bg-white/[.025] px-3 py-2 text-left text-xs text-white/60 transition hover:border-white/15 hover:bg-white/[.06] hover:text-white/85"
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
