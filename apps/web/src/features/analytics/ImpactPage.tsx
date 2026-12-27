import { useMemo, useState, type ReactNode } from 'react';
import type { CityReport, GameState, InfrastructureCategory, MetricId, SimulationResult } from '@civis/engine';
import { ChevronDown, FileText, Flag, Map as MapIcon, Table2 } from 'lucide-react';
import { RequireGame } from '../../components/RequireGame.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { SimulationDisclosure, MapAttribution } from '../../components/Attribution.tsx';
import { LinkButton } from '../../design-system/Button.tsx';
import { METRICS } from '../../design-system/metrics.ts';
import { useEngine, useEngineRead } from '../../engine-adapter/engine-context.tsx';
import { Objective } from '../simulator/hud/ObjectivesPanel.tsx';
import { humanize } from '../../scene/feature-index.ts';
import { href } from '../../routes/router.ts';
import { formatDelta, formatMetric, formatPC, formatShare } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { TrendChart, type TrendPoint } from './TrendChart.tsx';

/** Impact dashboard: where the city stands, how it got there, and what it cost. */
export default function ImpactPage() {
  return <RequireGame what="the impact dashboard">{(state) => <Dashboard state={state} />}</RequireGame>;
}

export const CATEGORY_LABEL: Record<InfrastructureCategory, string> = {
  transportation: 'Transport',
  environment: 'Environment',
  'renewable-energy': 'Renewable energy',
  'water-management': 'Water management',
  accessibility: 'Accessibility',
  'public-facilities': 'Public facilities',
};

/** Per-turn series from the engine's snapshots, with the current (unsnapshotted) state last. */
export function seriesFrom(state: GameState, current: (s: GameState['history'][number] | null) => number, now: number): TrendPoint[] {
  const pts: TrendPoint[] = state.history.map((h) => ({ turn: h.turn, value: current(h) }));
  const last = pts[pts.length - 1];
  if (last && last.turn === state.turn) pts[pts.length - 1] = { turn: state.turn, value: now };
  else pts.push({ turn: state.turn, value: now });
  return pts;
}

function Section({ title, kicker, children, className, actions }: { title: string; kicker?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section aria-label={title} className={cx('panel p-4 md:p-5', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold">{title}</h2>
          {kicker ? <p className="mt-0.5 text-[12px] text-muted">{kicker}</p> : null}
        </div>
        {actions}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Start vs now on the 0–100 scale: a dumbbell, labelled in text as well. */
function Dumbbell({ from, to, color }: { from: number; to: number; color: string }) {
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  return (
    <div aria-hidden className="relative h-4">
      <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/[0.07]" />
      <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ left: `${a}%`, width: `${Math.max(0.5, b - a)}%`, background: color, opacity: 0.45 }} />
      <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-muted bg-surface-1" style={{ left: `${from}%` }} />
      <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface-1" style={{ left: `${to}%`, background: color }} />
    </div>
  );
}

function MetricCard({ id, sim, start }: { id: MetricId; sim: SimulationResult; start: number }) {
  const m = METRICS.find((x) => x.id === id)!;
  const value = sim.metrics[id];
  const delta = value - start;
  const b = sim.breakdowns[id];
  const up = delta > 0.05;
  const down = delta < -0.05;
  return (
    <li className="rounded-xl border border-line bg-surface-2/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-medium">
          <m.icon aria-hidden className="size-4" style={{ color: m.color }} /> {m.label}
        </p>
        <span className={cx('num rounded-md px-1.5 py-0.5 text-[11px] font-medium', up ? 'bg-mint/15 text-mint' : down ? 'bg-pink/15 text-pink' : 'bg-white/5 text-muted')}>
          {up ? '▲ ' : down ? '▼ ' : ''}
          {formatDelta(delta)}
        </span>
      </div>
      <p className="num mt-1 font-display text-3xl font-semibold tracking-tight">
        {formatMetric(value)}
        <span className="ml-1 text-sm font-normal text-faint">/100</span>
      </p>
      <div className="mt-2">
        <Dumbbell from={start} to={value} color={m.color} />
      </div>
      <p className="num mt-1 flex justify-between text-[11px] text-faint">
        <span>Start {formatMetric(start)}</span>
        <span>Now {formatMetric(value)}</span>
      </p>
      <details className="group mt-2 text-[12px]">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 text-muted hover:text-ink">
          <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180" /> What drives it
        </summary>
        <p className="mt-1 leading-snug text-ink">{b.summary}</p>
        <ul className="mt-1.5 divide-y divide-line">
          {b.components.map((c) => (
            <li key={c.id} className="num flex items-baseline justify-between gap-3 py-1">
              <span className="text-muted">{c.label}</span>
              <span className={cx('shrink-0', c.points > 0 ? 'text-mint' : c.points < 0 ? 'text-pink' : 'text-faint')}>{formatDelta(c.points)} pts</span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Horizontal magnitude bars, one series in one colour, values in text. */
function Bars({ rows, format, color = 'var(--color-lavender)' }: { rows: readonly { label: string; value: number; note?: string }[]; format: (v: number) => string; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="num flex items-baseline justify-between gap-2 text-[12px]">
            <span className="text-muted">
              {r.label}
              {r.note ? <span className="text-faint"> · {r.note}</span> : null}
            </span>
            <span className="text-ink">{format(r.value)}</span>
          </div>
          <div aria-hidden className="mt-1 h-2 rounded-full bg-white/[0.05]">
            <div className="h-2 rounded-full" style={{ width: `${(Math.abs(r.value) / max) * 100}%`, minWidth: r.value ? 4 : 0, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Dashboard({ state }: { state: GameState }) {
  const engine = useEngine();
  const sim = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value : null;
  });
  const report = useEngineRead((e) => {
    const r = e.generateCityReport();
    return r.ok ? r.value : null;
  });
  const objectives = useEngineRead((e) => {
    const r = e.getObjectiveProgress();
    return r.ok ? r.value : [];
  });
  const [table, setTable] = useState(false);
  const scenarioName = useMemo(() => (state.scenarioId ? engine.getAvailableScenarios().find((s) => s.id === state.scenarioId)?.name : null), [engine, state.scenarioId]);

  if (!sim || !report) return null;
  const start = state.history[0]?.metrics ?? sim.metrics;
  const metricSeries = METRICS.map((m) => ({ meta: m, points: seriesFrom(state, (h) => h?.metrics[m.id] ?? 0, sim.metrics[m.id]) }));
  const balanceSeries = seriesFrom(state, (h) => h?.balance ?? 0, state.budget.balance);
  const builtSeries = seriesFrom(state, (h) => h?.infrastructureCount ?? 0, state.infrastructure.length);
  const names = new Map(report.infrastructure.items.map((i) => [i.id, i.name]));
  const met = objectives.filter((o) => o.met).length;
  const title = state.mode === 'sandbox' ? 'Sandbox' : (scenarioName ?? 'Challenge');

  return (
    <main id="main" tabIndex={-1} className="min-h-full pb-16 outline-none">
      <PageHeader
        title="Impact dashboard"
        back="/play"
        backLabel="Back to the city"
        actions={
          <>
            <span className="hidden sm:inline-flex">
              <LinkButton href={href('/play')} size="sm" icon={MapIcon}>
                Back to the city
              </LinkButton>
            </span>
            <LinkButton href={href('/report')} size="sm" variant="primary" icon={FileText}>
              City report
            </LinkButton>
          </>
        }
      />
      <div className="mx-auto mt-6 max-w-7xl space-y-4 px-5 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-lavender">
              {report.region.name}, Lahore · {state.mode === 'scenario' ? `${humanize(state.difficulty)} difficulty` : 'Sandbox'}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold md:text-3xl">{title}</p>
            <p className="num mt-1 text-sm text-muted">
              Turn {state.turn}
              {state.maxTurns !== null ? ` of ${state.maxTurns}` : ''} · {state.infrastructure.length} built · {state.status === 'active' ? 'In progress' : state.status === 'completed' ? 'Completed' : 'Ended'}
            </p>
          </div>
          <dl className="num grid grid-cols-3 gap-2 text-right">
            <Stat label="Score so far" value={`${Math.round(report.score.total)}`} note="of 100" />
            <Stat label="Objectives" value={state.mode === 'sandbox' ? '—' : `${met}/${objectives.length}`} note={state.mode === 'sandbox' ? 'none in sandbox' : 'met'} />
            <Stat label="Budget" value={formatPC(state.budget.balance, { unlimited: state.budget.unlimited })} note={`${formatPC(sim.maintenancePerTurn)} upkeep/turn`} />
          </dl>
        </div>

        <Section title="Current performance" kicker="Six simulated scores, 0–100. The hollow dot is where this city started; the filled dot is now.">
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {METRICS.map((m) => (
              <MetricCard key={m.id} id={m.id} sim={sim} start={start[m.id]} />
            ))}
          </ul>
        </Section>

        <Section
          title="Turn by turn"
          kicker="One chart per measure, same 0–100 scale for the scores. Hover or drag across a chart for exact values."
          actions={
            <button type="button" aria-pressed={table} onClick={() => setTable((t) => !t)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-[12px] text-muted hover:bg-white/5 hover:text-ink aria-pressed:bg-white/[0.08] aria-pressed:text-ink">
              <Table2 aria-hidden className="size-4" /> {table ? 'Show charts' : 'Show as table'}
            </button>
          }
        >
          {table ? (
            <TrendTable state={state} series={[...metricSeries.map((s) => ({ label: s.meta.label, points: s.points, format: formatMetric })), { label: 'Balance', points: balanceSeries, format: (v: number) => formatPC(v) }, { label: 'Built', points: builtSeries, format: (v: number) => `${v}` }]} />
          ) : (
            <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
              {metricSeries.map((s) => (
                <TrendChart key={s.meta.id} label={s.meta.label} points={s.points} color={s.meta.color} format={formatMetric} domain={[0, 100]} />
              ))}
              {!state.budget.unlimited ? <TrendChart label="Budget balance" points={balanceSeries} color="var(--color-lavender)" format={(v) => formatPC(v)} /> : null}
              <TrendChart label="Infrastructure built" points={builtSeries} color="var(--color-lavender)" format={(v) => `${Math.round(v)}`} />
            </div>
          )}
          {state.history.length <= 1 ? <p className="mt-3 text-[12px] text-faint">Trends fill in as you end turns. Changes made this turn show as “now”.</p> : null}
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          {state.mode === 'scenario' ? (
            <Section title="Objectives" kicker={`${met} of ${objectives.length} met. Required objectives decide the outcome; bonus ones add to the score.`}>
              <ul className="space-y-2">
                {objectives.map((o) => (
                  <Objective key={o.id} o={o} />
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Finances" kicker={state.budget.unlimited ? 'The sandbox budget is unlimited; spending is still tracked.' : 'Where the money went, in Planning Credits (PC), a game currency.'}>
            <Bars
              format={(v) => formatPC(v)}
              rows={[
                { label: 'Construction', value: report.finances.constructionSpending },
                { label: 'Upkeep paid', value: report.finances.maintenanceSpending },
                { label: 'Simulated event costs', value: report.finances.eventCosts },
                { label: 'Refunds from demolition', value: report.finances.refunds },
                { label: 'Income received', value: report.finances.income },
              ]}
            />
            {report.finances.unpaidMaintenance > 0 ? <p className="num mt-3 text-[12px] text-pink">Unpaid upkeep: {formatPC(report.finances.unpaidMaintenance)}. Infrastructure works less well until it is paid.</p> : null}
          </Section>

          <Section title="Infrastructure" kicker={`${report.infrastructure.total} built. Effectiveness falls with poor locations, overlap and unpaid upkeep.`}>
            {report.infrastructure.total === 0 ? (
              <p className="text-sm text-muted">Nothing built yet.</p>
            ) : (
              <>
                <Bars
                  format={(v) => `${v}`}
                  color="var(--color-blue)"
                  rows={(Object.entries(report.infrastructure.byCategory) as [InfrastructureCategory, number][]).sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ label: CATEGORY_LABEL[c], value: n }))}
                />
                <h3 className="mt-4 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">How well each item works</h3>
                <ul tabIndex={0} aria-label="How well each item works" className="mt-1 max-h-64 divide-y divide-line overflow-y-auto pr-1">
                  {sim.items.map((it) => (
                    <li key={it.infrastructureId} className="py-1.5 text-[12px]">
                      <div className="num flex justify-between gap-2">
                        <span className="truncate text-ink">{names.get(it.infrastructureId) ?? 'Item'}</span>
                        <span className={cx('shrink-0', it.effectiveness >= 0.9 ? 'text-mint' : it.effectiveness < 0.6 ? 'text-pink' : 'text-ink')}>{formatShare(it.effectiveness)} effective</span>
                      </div>
                      {it.note ? <p className="leading-snug text-faint">{it.note}</p> : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          <Section title="Your designs" kicker="Workshop blueprints saved in this game.">
            {report.customDesigns.length === 0 ? (
              <p className="text-sm text-muted">
                No custom designs yet. Build your own in the{' '}
                <a className="text-lavender underline underline-offset-2" href={href('/workshop')}>
                  Infrastructure Workshop
                </a>
                .
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {report.customDesigns.map((d) => (
                  <li key={`${d.blueprintId}@${d.version}`} className="num flex items-baseline justify-between gap-2 py-2 text-[13px]">
                    <span className="min-w-0 truncate">
                      {d.name} <span className="text-faint">v{d.version}</span>
                    </span>
                    <span className="shrink-0 text-muted">{d.built > 0 ? `${d.built} built · performance ${Math.round(d.performanceScore)}` : 'not built yet'}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Simulated events" kicker="Hypothetical conditions from the scenario, not real events.">
            {state.events.length === 0 ? (
              <p className="text-sm text-muted">No events yet.</p>
            ) : (
              <ol className="space-y-2">
                {[...state.events].reverse().map((ev) => (
                  <li key={`${ev.eventId}@${ev.turn}`} className="rounded-xl border border-line bg-surface-2/60 p-3">
                    <p className="flex items-center gap-1.5 text-[13px] font-medium">
                      <Flag aria-hidden className="size-3.5 text-lavender" /> {ev.label}
                      <span className="num ml-auto text-[11px] font-normal text-faint">Turn {ev.turn}</span>
                    </p>
                    <p className="mt-0.5 text-[12px] leading-snug text-muted">{ev.description}</p>
                    {ev.cost > 0 ? <p className="num mt-1 text-[12px] text-pink">Cost {formatPC(ev.cost)}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="Biggest decisions" kicker="Ranked by how much they moved the scores. Trade-offs show as mixed gains and losses.">
            <Decisions report={report} />
          </Section>
        </div>

        <footer className="flex flex-col gap-3 pt-2 md:flex-row md:items-end md:justify-between">
          <SimulationDisclosure className="max-w-2xl" />
          <MapAttribution />
        </footer>
      </div>
    </main>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="panel min-w-0 px-3 py-2">
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className="truncate font-display text-lg font-semibold">{value}</dd>
      <dd className="truncate text-[11px] text-muted">{note}</dd>
    </div>
  );
}

export function Decisions({ report }: { report: CityReport }) {
  if (report.keyDecisions.length === 0) return <p className="text-sm text-muted">Build something to see how each decision changed the city.</p>;
  return (
    <ol className="space-y-2">
      {report.keyDecisions.map((d, i) => (
        <li key={i} className="rounded-xl border border-line bg-surface-2/60 p-3">
          <p className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className="font-medium">{d.action}</span>
            <span className="num shrink-0 text-[11px] text-faint">
              Turn {d.turn}
              {d.cost > 0 ? ` · ${formatPC(d.cost)}` : ''}
            </span>
          </p>
          <ul className="num mt-1.5 flex flex-wrap gap-1.5">
            {(Object.entries(d.metricDeltas) as [MetricId, number][])
              .filter(([, v]) => Math.abs(v) >= 0.05)
              .map(([k, v]) => (
                <li key={k} className={cx('rounded-md px-1.5 py-0.5 text-[11px]', v > 0 ? 'bg-mint/12 text-mint' : 'bg-pink/12 text-pink')}>
                  {METRICS.find((m) => m.id === k)?.short} {formatDelta(v)}
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function TrendTable({ state, series }: { state: GameState; series: readonly { label: string; points: readonly TrendPoint[]; format: (v: number) => string }[] }) {
  const turns = series[0]?.points.map((p) => p.turn) ?? [];
  return (
    <div className="overflow-x-auto">
      <table className="num w-full min-w-[36rem] text-[12px]">
        <caption className="sr-only">Simulated measures by turn for {state.mode === 'sandbox' ? 'the sandbox' : 'this challenge'}</caption>
        <thead>
          <tr className="text-left text-faint">
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Turn
            </th>
            {series.map((s) => (
              <th key={s.label} scope="col" className="py-1.5 pr-3 text-right font-medium">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {turns.map((t, i) => (
            <tr key={t}>
              <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted">
                {t}
                {i === turns.length - 1 ? ' (now)' : ''}
              </th>
              {series.map((s) => (
                <td key={s.label} className="py-1.5 pr-3 text-right">
                  {s.format(s.points[i]?.value ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
