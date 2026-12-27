import { useId, useState } from 'react';
import { cx } from '../../utilities/cx.ts';

export interface TrendPoint {
  readonly turn: number;
  readonly value: number;
}

/**
 * One series per chart (small multiples, never a dual axis). The line is drawn in a stretched
 * SVG with non-scaling strokes; markers, labels and the hover crosshair are HTML positioned in
 * percentages, so the chart is responsive without measuring and the text stays crisp.
 */
export function TrendChart({
  label,
  points,
  color,
  format,
  domain,
  nowLabel = 'now',
  caption = true,
  className,
}: {
  label: string;
  points: readonly TrendPoint[];
  color: string;
  format: (v: number) => string;
  /** Fixed y range (metrics are 0–100); otherwise padded around the data. */
  domain?: readonly [number, number];
  nowLabel?: string;
  /** Off where the name and value are already shown beside the chart. */
  caption?: boolean;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const descId = useId();
  if (points.length === 0) return null;
  const values = points.map((p) => p.value);
  let [lo, hi] = domain ?? [Math.min(...values), Math.max(...values)];
  if (!domain) {
    const pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.05, 1);
    lo -= pad;
    hi += pad;
  }
  const n = points.length;
  const xp = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const yp = (v: number) => 100 - ((v - lo) / (hi - lo || 1)) * 100;
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xp(i).toFixed(2)},${yp(p.value).toFixed(2)}`).join(' ');
  const area = `${path} L${xp(n - 1).toFixed(2)},100 L${xp(0).toFixed(2)},100 Z`;
  const first = points[0] as TrendPoint;
  const last = points[n - 1] as TrendPoint;
  const h = hover !== null ? (points[hover] as TrendPoint) : null;
  const turnText = (p: TrendPoint, i: number) => (i === n - 1 && nowLabel ? `Turn ${p.turn} (${nowLabel})` : `Turn ${p.turn}`);

  return (
    <figure className={cx('min-w-0', className)}>
      {caption ? (
        <figcaption className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-muted">{label}</span>
          <span className="num">{format(last.value)}</span>
        </figcaption>
      ) : null}
      <p id={descId} className="sr-only">
        {label}: {format(first.value)} at turn {first.turn}, {format(last.value)} at turn {last.turn}.
      </p>
      <div
        className="relative mt-3 h-20 touch-none select-none"
        role="img"
        aria-label={`${label}, turn by turn`}
        aria-describedby={descId}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
          setHover(n === 1 ? 0 : Math.round(f * (n - 1)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {/* Recessive grid: top, middle and baseline. */}
        <div aria-hidden className="absolute inset-0 flex flex-col justify-between">
          <span className="h-px bg-ink/[0.05]" />
          <span className="h-px bg-ink/[0.05]" />
          <span className="h-px bg-ink/[0.1]" />
        </div>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <path d={area} fill={color} opacity={0.08} />
          <path d={path} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <span aria-hidden className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-midnight" style={{ left: `${xp(n - 1)}%`, top: `${yp(last.value)}%`, background: color }} />
        {h && hover !== null ? (
          <>
            <span aria-hidden className="absolute inset-y-0 w-px bg-ink/30" style={{ left: `${xp(hover)}%` }} />
            <span aria-hidden className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-midnight" style={{ left: `${xp(hover)}%`, top: `${yp(h.value)}%`, background: color }} />
            <span
              aria-hidden
              className={cx('num pointer-events-none absolute -top-1 z-10 whitespace-nowrap rounded-lg bg-surface-3 px-2.5 py-1.5 text-[11px] text-ink shadow-panel', xp(hover) > 60 ? '-translate-x-[calc(100%+8px)]' : 'translate-x-2')}
              style={{ left: `${xp(hover)}%` }}
            >
              <span className="text-muted">{turnText(h, hover)}</span> · {format(h.value)}
            </span>
          </>
        ) : null}
      </div>
      <div aria-hidden className="num mt-1 flex justify-between text-[11px] text-faint">
        <span>Turn {first.turn}</span>
        {n > 1 ? <span>Turn {last.turn}</span> : null}
      </div>
    </figure>
  );
}
