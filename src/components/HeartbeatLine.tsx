const BEAT = 'M0 36 L60 36 L70 30 L78 36 L100 36 L108 10 L118 62 L126 28 L134 36 L170 36 L178 26 L186 36 L400 36';

const STYLE = `
@keyframes hb-scroll {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
.hb-wrap {
  position: relative;
  width: 100%;
  height: 72px;
  overflow: hidden;
  border-radius: 14px;
  background: rgba(0, 0, 0, .28);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .08);
}
.hb-track {
  display: flex;
  width: 200%;
  height: 100%;
  animation: hb-scroll 2.2s linear infinite;
}
.hb-wrap.is-paused .hb-track { animation-play-state: paused; }
.hb-track svg {
  width: 50%;
  height: 100%;
  flex-shrink: 0;
  transition: transform .5s ease;
  transform-origin: 50% 50%;
}
.hb-wrap.is-paused svg { transform: scaleY(.06); }
.hb-line {
  fill: none;
  stroke: var(--nocturne-accent, #ffb27a);
  stroke-width: 2.5;
  stroke-linejoin: round;
  stroke-linecap: round;
  filter: drop-shadow(0 0 4px var(--nocturne-accent, #ffb27a));
}
.hb-progress {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 2px;
  background: var(--nocturne-accent, #ffb27a);
  transition: width .25s linear;
}
`;

export default function HeartbeatLine({ playing, progressPercent }: { playing: boolean; progressPercent: number }) {
  const pct = Math.min(100, Math.max(0, progressPercent));
  return (
    <div className={'hb-wrap' + (playing ? '' : ' is-paused')} role="img" aria-label={playing ? 'Music playing' : 'Playback paused'}>
      <style>{STYLE}</style>
      <div className="hb-track">
        {[0, 1].map(i => (
          <svg key={i} viewBox="0 0 400 72" preserveAspectRatio="none" aria-hidden="true">
            <path className="hb-line" d={BEAT} vectorEffect="non-scaling-stroke" />
          </svg>
        ))}
      </div>
      <div className="hb-progress" style={{ width: pct + '%' }} />
    </div>
  );
}
