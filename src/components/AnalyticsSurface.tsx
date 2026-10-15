import type { DashboardAnalytics } from '@/types';

function n(value: number | string | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function Series({
  label,
  values,
  labels,
  formatter = (value: number) => value.toLocaleString(),
}: {
  label: string;
  values: number[];
  labels: string[];
  formatter?: (value: number) => string;
}) {
  const clean = values.map(value => Number.isFinite(value) ? value : 0);
  const max = Math.max(1, ...clean);
  const min = Math.min(0, ...clean);
  const span = Math.max(1, max - min);
  const points = clean.map((value, index) => ({
    x: clean.length < 2 ? 160 : 10 + (index / (clean.length - 1)) * 300,
    y: 96 - ((value - min) / span) * 78,
    value,
    label: labels[index] || `Bucket ${index + 1}`,
  }));
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const latest = clean.length ? clean[clean.length - 1] : 0;
  const previous = clean.length > 1 ? clean[clean.length - 2] : latest;
  const delta = latest - previous;

  return (
    <section className="command-surface" aria-label={label}>
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <p className="text-[9px] uppercase tracking-[.2em] text-white/35">{label}</p>
          <p className="mt-1 text-sm font-medium text-white/80">{formatter(latest)}</p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[.025] px-2 py-1 text-[8px] tracking-[.08em] text-white/40">
          {delta > 0 ? '+' : ''}{formatter(delta)} vs previous hour
        </span>
      </div>

      {clean.length ? (
        <>
          <svg viewBox="0 0 320 112" width="100%" role="img" aria-label={`${label}: ${clean.map((value, index) => `${labels[index] || index + 1}: ${formatter(value)}`).join(', ')}`} className="analytics-line-chart">
            {[20, 42, 64, 86].map(y => <line key={y} x1="8" y1={y} x2="312" y2={y} stroke="currentColor" strokeOpacity=".11" strokeDasharray="3 4" />)}
            <path d={`${path} L 310 102 L 10 102 Z`} fill="#B9829B" fillOpacity=".08" />
            <path d={path} fill="none" stroke="#B9829B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            {points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r={clean.length < 30 ? 2.8 : 1.8} fill="#D8A9B8" stroke="#211820" strokeWidth="1"><title>{point.label}: {formatter(point.value)}</title></circle>)}
          </svg>
          <div className="mt-1 flex justify-between text-[8px] text-white/25">
            <span>{labels[0] ? new Date(labels[0]).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric' }) : 'Oldest'}</span>
            <span>{labels[labels.length - 1] ? new Date(labels[labels.length - 1]).toLocaleString([], { hour: 'numeric', minute: '2-digit' }) : 'Latest'}</span>
          </div>
        </>
      ) : (
        <div className="data-state">
          <strong>No historical data yet</strong>
          <span>The backend has not returned enough buckets to render this trend.</span>
        </div>
      )}
    </section>
  );
}

export default function AnalyticsSurface({ analytics }: { analytics: DashboardAnalytics | null }) {
  if (!analytics) {
    return (
      <div className="data-state" role="status">
        <strong>Analytics are loading</strong>
        <span>Waiting for the historical metrics bridge to respond.</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="command-surface flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="eclipse-kicker">signal window</p>
          <h2 className="mt-2 text-base font-medium text-white/85">System activity over the last {analytics.hours} hours</h2>
          <p className="mt-1 text-[10px] leading-5 text-white/30">
            Historical metrics come from the same Neon/Postgres source of truth as the bot.
          </p>
        </div>
        <div className="status-orbit" aria-label="Historical analytics from the database">
          <span />
          HISTORICAL DATA
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Series label="Economy inflow / hour" values={analytics.economy.map((row) => n(row.inflow))} labels={analytics.economy.map(row => row.bucket)} formatter={value => value.toLocaleString()} />
        <Series label="Economy outflow / hour" values={analytics.economy.map((row) => n(row.outflow))} labels={analytics.economy.map(row => row.bucket)} formatter={value => value.toLocaleString()} />
        <Series label="RPG player activity / hour" values={analytics.rpg.map((row) => n(row.players))} labels={analytics.rpg.map(row => row.bucket)} />
        <Series label="Battles / hour" values={analytics.battles.map((row) => n(row.battles))} labels={analytics.battles.map(row => row.bucket)} />
        <Series label="Moderation incidents / hour" values={analytics.moderation.map((row) => n(row.incidents))} labels={analytics.moderation.map(row => row.bucket)} />
      </div>
    </div>
  );
}
