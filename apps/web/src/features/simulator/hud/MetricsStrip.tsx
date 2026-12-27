import { useEffect, useRef, useState } from 'react';
import type { GameState, MetricId } from '@civis/engine';
import { useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { METRICS } from '../../../design-system/metrics.ts';
import { formatDelta, formatMetric } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';

/**
 * The six simulated metrics with their change since the game started. Each opens the engine's
 * own breakdown (what drives the score), so no number is unexplained.
 */
export function MetricsStrip({ state, className }: { state: GameState; className?: string }) {
  const sim = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value : null;
  });
  const [open, setOpen] = useState<MetricId | null>(null);
  // Changes from the last action or turn pop up briefly beside each value (the engine's own
  // numbers; nothing is animated that did not change).
  const prev = useRef<Readonly<Record<MetricId, number>> | null>(null);
  const [pops, setPops] = useState<{ key: number; deltas: Partial<Record<MetricId, number>> }>({ key: 0, deltas: {} });
  useEffect(() => {
    if (!sim) return;
    const before = prev.current;
    prev.current = sim.metrics;
    if (!before) return;
    const deltas: Partial<Record<MetricId, number>> = {};
    for (const m of METRICS) {
      const d = sim.metrics[m.id] - before[m.id];
      if (Math.abs(d) >= 0.05) deltas[m.id] = d;
    }
    if (Object.keys(deltas).length === 0) return;
    setPops((p) => ({ key: p.key + 1, deltas }));
    const t = window.setTimeout(() => setPops((p) => ({ ...p, deltas: {} })), 2600);
    return () => window.clearTimeout(t);
  }, [sim]);
  if (!sim) return null;
  const start = state.history[0]?.metrics;
  const openBreakdown = open ? sim.breakdowns[open] : null;

  return (
    <div className={cx('pointer-events-auto', className)}>
      <ul aria-label="City metrics (simulated)" data-tour="metrics" className="panel flex overflow-x-auto p-1 [scrollbar-width:none] max-xl:justify-between">
        {METRICS.map((m) => {
          const value = sim.metrics[m.id];
          const delta = start ? value - start[m.id] : 0;
          const pop = pops.deltas[m.id];
          const moved = Math.abs(delta) >= 0.05;
          return (
            <li key={m.id} className="max-md:min-w-0 max-md:flex-1 md:shrink-0">
              <button
                type="button"
                aria-expanded={open === m.id}
                title={m.label}
                onClick={() => setOpen(open === m.id ? null : m.id)}
                className={cx('flex min-h-12 w-full flex-col justify-center rounded-xl px-1.5 text-left transition-colors hover:bg-ink/[0.07] md:min-w-[5.5rem] md:px-3', open === m.id && 'bg-ink/[0.1]')}
              >
                <span className="flex items-center gap-1 text-[11px] text-muted">
                  <m.icon aria-hidden className="size-3 max-md:hidden" style={{ color: m.color }} />
                  <span className="sr-only">{m.label}: </span>
                  <span aria-hidden>{m.short}</span>
                </span>
                <span className="relative mt-1 flex items-baseline gap-1.5 leading-none">
                  <span className="num text-[15px] font-medium">
                    {formatMetric(value)}
                    <span className="sr-only"> of 100. </span>
                  </span>
                  {pop !== undefined ? (
                    <span key={pops.key} aria-hidden className={cx('num metric-pop text-[11px] font-medium max-md:absolute max-md:bottom-full max-md:left-0 max-md:mb-1 max-md:w-full max-md:bg-surface-1 max-md:leading-4', pop > 0 ? 'text-mint' : 'text-pink')}>
                      {formatDelta(pop)}
                    </span>
                  ) : null}
                  {/* The change since the start; it gives way to the pop while that shows. */}
                  {moved ? (
                    <span className={cx('num text-[11px] max-md:sr-only', delta > 0 ? 'text-mint' : 'text-pink', pop !== undefined && 'sr-only')}>
                      <span aria-hidden className="mr-0.5 text-[8px]">
                        {delta > 0 ? '▲' : '▼'}
                      </span>
                      <span className="sr-only">{delta > 0 ? 'up ' : 'down '}</span>
                      {Math.abs(delta).toFixed(1)}
                      <span className="sr-only"> since the start. </span>
                    </span>
                  ) : null}
                  <span className="sr-only">Show what drives it.</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {openBreakdown ? (
        <div role="region" tabIndex={0} aria-label={`${METRICS.find((m) => m.id === open)?.label} breakdown`} className="panel panel-in mt-2 max-h-[50dvh] overflow-y-auto p-5 md:w-[26rem]">
          <p className="text-sm leading-snug text-ink">{openBreakdown.summary}</p>
          <ul className="mt-2 divide-y divide-line">
            {openBreakdown.components.map((c) => (
              <li key={c.id} className="num flex items-baseline justify-between gap-3 py-1.5 text-[12px]">
                <span className="text-muted">
                  {c.label}
                  <span className="text-faint">
                    {' '}
                    · {formatMetric(c.value)} {c.unit}
                  </span>
                </span>
                <span className={cx('shrink-0 font-medium', c.points > 0 ? 'text-mint' : c.points < 0 ? 'text-pink' : 'text-muted')}>{formatDelta(c.points)} pts</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-snug text-faint">{sim.disclaimer}</p>
        </div>
      ) : null}
    </div>
  );
}
