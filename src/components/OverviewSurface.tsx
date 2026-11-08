import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Users,
  Wrench,
} from 'lucide-react';
import type { BotState, DashboardEvent, DashboardRuntime, DashboardSnapshot } from '@/types';
import type { GalaxyNodeId } from '@/components/GalaxyCanvas';
import InstallAppCard from '@/components/InstallAppCard';

type Props = {
  state: BotState;
  runtime: DashboardRuntime | null;
  snapshot: DashboardSnapshot | null;
  apiReady: boolean;
  events: DashboardEvent[];
  onNavigate: (section: GalaxyNodeId) => void;
  onRefresh: () => void;
};

type TrafficSample = {
  at: number;
  queue: number;
  sends: number;
  sent: number;
  failed: number;
};

function count(value: number | string | null | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString() : '—';
}

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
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

function chartPoints(values: number[], maxValue: number) {
  if (!values.length) return '';
  const width = 600;
  const height = 100;
  const pad = 8;
  return values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : pad + index * (width - pad * 2) / (values.length - 1);
    const y = height - pad - (Math.max(0, value) / Math.max(1, maxValue)) * (height - pad * 2);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
}

export default function OverviewSurface({ state, runtime, snapshot, apiReady, events, onNavigate, onRefresh }: Props) {
  const [trafficHistory, setTrafficHistory] = useState<TrafficSample[]>([]);
  const traffic = runtime?.traffic || {};
  const queue = numeric(traffic.queue);
  const queueMax = numeric(traffic.queueMax);
  const queuePercent = numeric(traffic.queuePercent);
  const sends = numeric(traffic.globalSendsLastMinute);
  const trafficMode = typeof traffic.mode === 'string' ? traffic.mode : null;
  const delivery24h = traffic.delivery24h && typeof traffic.delivery24h === 'object'
    ? traffic.delivery24h as Record<string, unknown>
    : {};
  const deliveryBuckets = Array.isArray(delivery24h.history)
    ? delivery24h.history.flatMap(item => {
        if (!item || typeof item !== 'object') return [];
        const bucket = item as Record<string, unknown>;
        if (typeof bucket.bucket !== 'string') return [];
        return [{
          bucket: bucket.bucket,
          sent: numeric(bucket.sent) ?? 0,
          failed: numeric(bucket.failed) ?? 0,
        }];
      })
    : [];
  const sent24h = numeric(delivery24h.totalSent24h);
  const failed24h = numeric(delivery24h.totalFailed24h);
  const deliverySource = typeof delivery24h.source === 'string' ? delivery24h.source : 'process-memory';
  const failureCodes = delivery24h.failure_codes && typeof delivery24h.failure_codes === 'object'
    ? Object.entries(delivery24h.failure_codes as Record<string, unknown>)
        .map(([code, value]) => ({ code, count: numeric(value) ?? 0 }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
    : [];
  const recentFailures = Array.isArray(delivery24h.recent_failures)
    ? delivery24h.recent_failures.flatMap(item => {
        if (!item || typeof item !== 'object') return [];
        const failure = item as Record<string, unknown>;
        if (typeof failure.at !== 'string') return [];
        return [{
          at: failure.at,
          code: typeof failure.code === 'string' ? failure.code : 'SEND_FAILED',
          elapsed: numeric(failure.elapsed_ms) ?? 0,
          attachment: Boolean(failure.attachment),
        }];
      }).slice(0, 5)
    : [];

  useEffect(() => {
    if (!runtime?.traffic) return;
    const next: TrafficSample = {
      at: Date.now(),
      queue: numeric(runtime.traffic.queue) ?? 0,
      sends: numeric(runtime.traffic.globalSendsLastMinute) ?? 0,
      sent: numeric(runtime.traffic.totalSent) ?? 0,
      failed: numeric(runtime.traffic.totalFailed) ?? 0,
    };
    setTrafficHistory(previous => [...previous, next].slice(-12));
  }, [runtime?.traffic]);

  const issues: Array<{ title: string; detail: string }> = [];
  if (apiReady && !state.facebook_connected) {
    issues.push({ title: 'Messenger is disconnected', detail: 'Open Messenger to inspect the session or request a reconnect.' });
  }
  if (apiReady && !state.bot_running) {
    issues.push({ title: 'Message handling is paused', detail: 'The process can be online while bot message handling is stopped.' });
  }
  if (apiReady && runtime === null) {
    issues.push({ title: 'Health telemetry is unavailable', detail: 'The dashboard API responded, but runtime diagnostics were not returned. Check the health endpoint and bot logs.' });
  }
  if (apiReady && runtime?.database === false) {
    issues.push({ title: 'Database health check failed', detail: 'Check Bot Health and the server logs before changing settings.' });
  } else if (apiReady && runtime?.database == null) {
    issues.push({ title: 'Database status is unknown', detail: 'The health endpoint did not confirm a database check. Verify the bot logs and health response.' });
  }
  const watchdog: Record<string, unknown> = runtime?.watchdog || {};
  const watchdogMode = typeof watchdog.mode === 'string' ? watchdog.mode : trafficMode;
  const messengerConnected = watchdog.messengerConnected === true || state.facebook_connected;
  const listenerActivityAgeMs = numeric(watchdog.listenerActivityAgeMs);
  const listenerStaleAfterMs = numeric(watchdog.listenerStaleAfterMs);
  const listenerStaleFailures = numeric(watchdog.listenerStaleFailures);
  const listenerRestarting = watchdog.listenerRestarting === true;
  const listenerActivityLabel = listenerActivityAgeMs === null
    ? 'Unavailable'
    : listenerActivityAgeMs < 1000
      ? 'Just now'
      : listenerActivityAgeMs < 60_000
        ? Math.floor(listenerActivityAgeMs / 1000) + 's ago'
        : Math.floor(listenerActivityAgeMs / 60_000) + 'm ago';
  if (apiReady && (watchdog.ok === false || watchdogMode === 'critical' || watchdogMode === 'degraded')) {
    issues.push({ title: 'Bot watchdog reports reduced health', detail: `Current watchdog mode: ${watchdogMode || 'unavailable'}. Check Bot Health for event-loop, Messenger connection, and recovery diagnostics.` });
  }
  if (apiReady && numeric(traffic.totalFailed) !== null && (numeric(traffic.totalFailed) ?? 0) > 0) {
    issues.push({ title: 'Messenger send failures recorded', detail: `${count(numeric(traffic.totalFailed))} failed send callbacks have been recorded during this process run. Check recent bot logs for the cause.` });
  }
  if (apiReady && runtime?.traffic && queuePercent !== null && queuePercent >= 80) {
    issues.push({ title: 'Messenger send queue is under pressure', detail: `The outgoing queue is at ${queuePercent}% capacity. Check traffic controls and recent send errors.` });
  }
  if (apiReady && snapshot?.generated_at) {
    const snapshotTime = new Date(snapshot.generated_at).getTime();
    if (Number.isFinite(snapshotTime) && Date.now() - snapshotTime > 15 * 60 * 1000) {
      issues.push({ title: 'Database snapshot is stale', detail: 'The latest snapshot is over 15 minutes old. Refresh and check the dashboard API if it stays stale.' });
    }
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

  const queueValues = trafficHistory.map(sample => sample.queue);
  const sendValues = trafficHistory.map(sample => sample.sends);
  const sentValues = trafficHistory.map(sample => sample.sent);
  const failedValues = trafficHistory.map(sample => sample.failed);
  const latestQueue = queueValues.length ? queueValues[queueValues.length - 1] : null;
  const latestSends = sendValues.length ? sendValues[sendValues.length - 1] : null;
  const latestSent = sentValues.length ? sentValues[sentValues.length - 1] : numeric(traffic.totalSent);
  const latestFailed = failedValues.length ? failedValues[failedValues.length - 1] : numeric(traffic.totalFailed);

  return (
    <>
      <InstallAppCard />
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

      <div className="mt-4 rounded-xl border border-white/[.07] bg-black/10 p-3" aria-label="Messenger listener diagnostics">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[.18em] text-white/35">CONNECTION RELIABILITY</p>
            <h3 className="mt-1 text-sm font-medium text-white/80">Messenger listener diagnostics</h3>
            <p className="mt-1 text-[10px] text-white/35">Connection state and last observed listener activity. A quiet group can be healthy; inactivity alone does not trigger a restart.</p>
          </div>
          <span className={listenerRestarting ? 'rounded-full border border-amber-200/20 bg-amber-200/[.06] px-2.5 py-1 text-[9px] text-amber-200/80' : messengerConnected ? 'rounded-full border border-emerald-200/20 bg-emerald-200/[.05] px-2.5 py-1 text-[9px] text-emerald-200/80' : 'rounded-full border border-rose-200/20 bg-rose-200/[.05] px-2.5 py-1 text-[9px] text-rose-200/80'}>
            {listenerRestarting ? 'RECOVERY IN PROGRESS' : messengerConnected ? 'SESSION CONNECTED' : 'DISCONNECTED'}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
            <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Last listener event</p>
            <p className="mt-1 text-lg font-semibold text-white/80">{listenerActivityLabel}</p>
            <p className="text-[10px] text-white/30">Event callback activity</p>
          </div>
          <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
            <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Stale threshold</p>
            <p className="mt-1 text-lg font-semibold text-white/80">{listenerStaleAfterMs === null ? '—' : Math.round(listenerStaleAfterMs / 60_000) + ' min'}</p>
            <p className="text-[10px] text-white/30">Configured threshold</p>
          </div>
          <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
            <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Stale checks</p>
            <p className="mt-1 text-lg font-semibold text-white/80">{listenerStaleFailures === null ? '—' : count(listenerStaleFailures)}</p>
            <p className="text-[10px] text-white/30">Consecutive detections</p>
          </div>
          <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
            <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Watchdog mode</p>
            <p className="mt-1 text-lg font-semibold text-white/80">{watchdogMode ? watchdogMode.toUpperCase() : '—'}</p>
            <p className="text-[10px] text-white/30">Health-driven traffic mode</p>
          </div>
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-white/35">
          {listenerRestarting
            ? 'The watchdog has requested recovery. Check recent events and Render logs for the recovery reason.'
            : !messengerConnected
              ? 'The session/listener is disconnected. Inspect the latest session error before uploading new credentials.'
              : listenerActivityAgeMs !== null && listenerStaleAfterMs !== null && listenerActivityAgeMs > listenerStaleAfterMs
                ? 'No listener callback has been observed within the configured threshold. This can mean the group is quiet; verify incoming events and logs before taking action.'
                : 'No recovery is being requested by this panel. Session and listener recovery remain controlled by the bot backend.'}
        </p>
      </div>

      <div className="mt-4 rounded-xl border border-white/[.07] bg-black/10 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[9px] uppercase tracking-[.18em] text-white/35">MESSENGER TRAFFIC</p>
            <h3 className="mt-1 text-sm font-medium text-white/80">Send queue and throughput</h3>
            <p className="mt-1 text-[10px] text-white/35">Live queue samples plus delivery outcomes persisted to PostgreSQL when available.</p>
          </div>
          <span className={queuePercent !== null && queuePercent >= 80 ? 'rounded-full border border-amber-200/20 bg-amber-200/[.06] px-2.5 py-1 text-[9px] text-amber-200/80' : 'rounded-full border border-white/10 bg-white/[.03] px-2.5 py-1 text-[9px] text-white/50'}>
            {trafficMode ? `MODE: ${trafficMode.toUpperCase()}` : 'TRAFFIC STATUS'}
          </span>
        </div>
        {runtime?.traffic ? (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
              <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
                <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Queued</p>
                <p className="mt-1 text-lg font-semibold text-white/80">{queue === null ? '—' : count(queue)}</p>
                <p className="text-[10px] text-white/30">{queueMax === null ? 'Queue capacity unavailable' : `of ${count(queueMax)} slots`}</p>
              </div>
              <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
                <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Queue capacity</p>
                <p className="mt-1 text-lg font-semibold text-white/80">{queuePercent === null ? '—' : `${queuePercent}%`}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${queuePercent !== null && queuePercent >= 80 ? 'bg-amber-300/70' : 'bg-white/45'}`} style={{ width: `${Math.min(100, Math.max(0, queuePercent ?? 0))}%` }} /></div>
              </div>
              <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
                <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Successful sends</p>
                <p className="mt-1 text-lg font-semibold text-emerald-200/90">{latestSent === null ? '—' : count(latestSent)}</p>
                <p className="text-[10px] text-white/30">Cumulative this process run</p>
              </div>
              <div className="rounded-lg border border-white/[.06] bg-white/[.025] p-3">
                <p className="text-[9px] uppercase tracking-[.12em] text-white/35">Failed sends</p>
                <p className="mt-1 text-lg font-semibold text-rose-200/90">{latestFailed === null ? '—' : count(latestFailed)}</p>
                <p className="text-[10px] text-white/30">Cumulative this process run</p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <div className="rounded-lg border border-white/[.06] bg-white/[.02] p-3">
                <div className="flex items-center justify-between gap-2"><span className="text-[10px] text-white/55">Queue depth</span><span className="text-[10px] text-white/70">{latestQueue === null ? '—' : count(latestQueue)}</span></div>
                {trafficHistory.length > 1 ? <svg viewBox="0 0 600 100" preserveAspectRatio="none" className="mt-2 h-20 w-full overflow-visible" role="img" aria-label="Recent Messenger send queue depth"><polyline points={chartPoints(queueValues, Math.max(1, ...(queueValues.length ? queueValues : [1])))} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" className="text-white/70" strokeLinecap="round" strokeLinejoin="round" /></svg> : <p className="py-6 text-center text-[10px] text-white/30">Collecting samples…</p>}
              </div>
              <div className="rounded-lg border border-white/[.06] bg-white/[.02] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] text-white/55">Hourly delivery outcomes · 24h</span><span className="text-[9px] text-white/45">{sent24h === null || failed24h === null ? 'History unavailable' : `${count(sent24h + failed24h)} total outcomes`}</span></div>
                <div className="mt-2 flex flex-wrap gap-3 text-[9px]"><span className="text-emerald-200/80">● Sent {sent24h === null ? '—' : count(sent24h)}</span><span className="text-rose-200/80">● Failed {failed24h === null ? '—' : count(failed24h)}</span></div>
                {deliveryBuckets.length > 1 ? <svg viewBox="0 0 600 100" preserveAspectRatio="none" className="mt-2 h-20 w-full overflow-visible" role="img" aria-label="Hourly successful and failed Messenger sends over the last 24 hours"><polyline points={chartPoints(deliveryBuckets.map(item => item.sent), Math.max(1, ...deliveryBuckets.map(item => Math.max(item.sent, item.failed))))} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" className="text-emerald-200/90" strokeLinecap="round" strokeLinejoin="round" /><polyline points={chartPoints(deliveryBuckets.map(item => item.failed), Math.max(1, ...deliveryBuckets.map(item => Math.max(item.sent, item.failed))))} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" className="text-rose-300/90" strokeLinecap="round" strokeLinejoin="round" /></svg> : <p className="py-6 text-center text-[10px] text-white/30">Waiting for delivery history…</p>}
                <p className="mt-1 text-[9px] text-white/30">{deliveryBuckets.length ? deliveryBuckets.length + ' hourly buckets · ' + (deliverySource === 'postgresql' ? 'persistent history' : 'process-memory fallback') : 'Delivery history is not available from this bot version.'}</p>
              </div>
            </div>
            {failureCodes.length > 0 || recentFailures.length > 0 ? (
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div className="rounded-lg border border-white/[.06] bg-white/[.02] p-3">
                  <p className="text-[10px] font-medium text-white/60">Top failure codes</p>
                  {failureCodes.length ? (
                    <div className="mt-2 space-y-2">
                      {failureCodes.map(item => (
                        <div key={item.code} className="flex items-center justify-between gap-3 text-[10px]">
                          <span className="min-w-0 truncate text-rose-100/70">{item.code}</span>
                          <span className="shrink-0 text-white/50">{count(item.count)}</span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-2 text-[10px] text-white/30">No failure codes recorded.</p>}
                </div>
                <div className="rounded-lg border border-white/[.06] bg-white/[.02] p-3">
                  <p className="text-[10px] font-medium text-white/60">Recent failed sends</p>
                  {recentFailures.length ? (
                    <div className="mt-2 space-y-2">
                      {recentFailures.map((item, index) => (
                        <div key={item.at + item.code + index} className="flex items-start justify-between gap-3 text-[10px]">
                          <div className="min-w-0">
                            <p className="truncate text-rose-100/70">{item.code}</p>
                            <p className="mt-0.5 text-white/30">{when(item.at)} · {item.elapsed} ms{item.attachment ? ' · attachment' : ''}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-2 text-[10px] text-white/30">No recent failures recorded.</p>}
                </div>
              </div>
            ) : null}
            <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
              {[
                { label: 'Delayed', value: numeric(traffic.totalDelayed) },
                { label: 'Suppressed', value: numeric(traffic.totalSuppressed) },
                { label: 'Rejected', value: numeric(traffic.totalRejected) },
                { label: 'Duplicates blocked', value: numeric(traffic.duplicateBlocked) },
              ].map(item => (
                <div key={item.label} className="rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2">
                  <p className="text-[9px] uppercase tracking-[.1em] text-white/35">{item.label}</p>
                  <p className="mt-1 text-sm font-semibold text-white/75">{item.value === null ? '—' : count(item.value)}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-3 rounded-lg border border-white/[.06] bg-white/[.02] p-4 text-xs text-white/40">{apiReady ? 'Traffic telemetry is not available from the current health response.' : 'Connect the dashboard API to load traffic telemetry.'}</p>
        )}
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
    </>
  );
}
