import { useEffect, useRef, useState } from 'react';
import type { GameState, MetricId } from '@civis/engine';
import { useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { METRICS } from '../../../design-system/metrics.ts';
import { Meter } from '../../../design-system/controls.tsx';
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
      <ul aria-label="City metrics (simulated)" data-tour="metrics" className="panel flex gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
        {METRICS.map((m) => {
          const value = sim.metrics[m.id];
          const delta = start ? value - start[m.id] : 0;
          return (
            <li key={m.id} className="shrink-0">
              <button
                type="button"
                aria-expanded={open === m.id}
                onClick={() => setOpen(open === m.id ? null : m.id)}
                className={cx('relative flex w-[5.6rem] flex-col gap-1 rounded-lg px-2 py-1.5 text-left hover:bg-white/5', open === m.id && 'bg-white/[0.07]')}
              >
                <span className="flex items-center justify-between gap-1 text-[11px] text-muted">
                  <span className="flex items-center gap-1">
                    <m.icon aria-hidden className="size-3.5" style={{ color: m.color }} />
                    <span className="sr-only">{m.label}: </span>
                    {m.short}
                  </span>
                </span>
                <span className="flex items-baseline gap-1.5">
                  <span className="num text-sm font-semibold leading-none">{formatMetric(value)}<span className="sr-only"> of 100. </span></span>
                  {pops.deltas[m.id] !== undefined ? (
                    <span key={pops.key} aria-hidden className={cx('num metric-pop rounded-full px-1 text-[10px] font-semibold leading-tight', (pops.deltas[m.id] as number) > 0 ? 'bg-mint/20 text-mint' : 'bg-pink/20 text-pink')}>
                      {formatDelta(pops.deltas[m.id] as number)}
                    </span>
                  ) : null}
                  {/* The change since the start; it gives way to the pop while that shows. */}
                  {Math.abs(delta) >= 0.05 ? (
                    <span className={cx('num ml-auto text-[11px] leading-none', delta > 0 ? 'text-mint' : 'text-pink', pops.deltas[m.id] !== undefined && 'sr-only')}>
                      {formatDelta(delta)}
                      <span className="sr-only"> since the start. </span>
                    </span>
                  ) : null}
                  <span className="sr-only">Show what drives it.</span>
                </span>
                <span aria-hidden>
                  <Meter label={m.label} value={value} color={m.color} compact />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {openBreakdown ? (
        <div role="region" tabIndex={0} aria-label={`${METRICS.find((m) => m.id === open)?.label} breakdown`} className="panel mt-2 max-h-[50dvh] overflow-y-auto p-3 md:w-[26rem]">
          <p className="text-[13px] leading-snug text-ink">{openBreakdown.summary}</p>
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
          <p className="mt-2 text-[11px] leading-snug text-faint">{sim.disclaimer}</p>
        </div>
      ) : null}
    </div>
  );
}
