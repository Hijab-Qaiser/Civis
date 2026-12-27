import { useState } from 'react';
import type { GameState, MetricId, SimulationResult } from '@civis/engine';
import { Table2 } from 'lucide-react';
import { RequireGame } from '../../components/RequireGame.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { Fold } from '../../components/Fold.tsx';
import { SimulationDisclosure, MapAttribution } from '../../components/Attribution.tsx';
import { Button, LinkButton } from '../../design-system/Button.tsx';
import { METRICS } from '../../design-system/metrics.ts';
import { useEngineRead } from '../../engine-adapter/engine-context.tsx';
import { humanize } from '../../scene/feature-index.ts';
import { href } from '../../routes/router.ts';
import { formatDelta, formatMetric, formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { CityPicture } from '../reports/CityPicture.tsx';
import { deltaTone } from './ChangeTable.tsx';
import { DecisionsFold, DesignsFold, FinancesFold, GoalsFold, InfrastructureFold } from './details.tsx';
import { TrendChart, type TrendPoint } from './TrendChart.tsx';

/** Impact dashboard: where the city stands, how it got there, and what it cost. */
export default function ImpactPage() {
  return <RequireGame what="its impact">{(state) => <Dashboard state={state} />}</RequireGame>;
}

/** Per-turn series from the engine's snapshots, with the current (unsnapshotted) state last. */
export function seriesFrom(state: GameState, current: (s: GameState['history'][number] | null) => number, now: number): TrendPoint[] {
  const pts: TrendPoint[] = state.history.map((h) => ({ turn: h.turn, value: current(h) }));
  const last = pts[pts.length - 1];
  if (last && last.turn === state.turn) pts[pts.length - 1] = { turn: state.turn, value: now };
  else pts.push({ turn: state.turn, value: now });
  return pts;
}

/** One score: its value, its change since the start, its history, and what drives it. */
function MetricCell({ id, sim, points }: { id: MetricId; sim: SimulationResult; points: readonly TrendPoint[] }) {
  const m = METRICS.find((x) => x.id === id)!;
  const value = sim.metrics[id];
  const delta = value - (points[0]?.value ?? value);
  const b = sim.breakdowns[id];
  return (
    <li>
      <p className="flex items-center gap-2 text-sm text-muted" title={m.description}>
        <m.icon aria-hidden className="size-4" style={{ color: m.color }} /> <span>{m.label}</span>
      </p>
      <p className="num mt-2 flex items-baseline gap-3">
        <span className="font-display text-5xl font-medium tracking-tight">{formatMetric(value)}</span>
        <span className={cx('text-sm', deltaTone(delta))}>
          {formatDelta(delta)}
          <span className="sr-only"> since the start</span>
        </span>
      </p>
      <TrendChart label={m.label} points={points} color={m.color} format={formatMetric} domain={[0, 100]} caption={false} className="mt-4" />
      <details className="disclosure mt-1 text-[13px] text-muted">
        <summary className="hover:text-ink">What drives it</summary>
        <p className="leading-snug text-ink">{b.summary}</p>
        <ul className="num mt-2 space-y-1.5 pb-2">
          {b.components.map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-3">
              <span>{c.label}</span>
              <span className={cx('shrink-0', deltaTone(c.points))}>{formatDelta(c.points)}</span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

function Dashboard({ state }: { state: GameState }) {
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

  if (!sim || !report) return null;
  const metricSeries = METRICS.map((m) => ({ meta: m, points: seriesFrom(state, (h) => h?.metrics[m.id] ?? 0, sim.metrics[m.id]) }));
  const balanceSeries = seriesFrom(state, (h) => h?.balance ?? 0, state.budget.balance);
  const builtSeries = seriesFrom(state, (h) => h?.infrastructureCount ?? 0, state.infrastructure.length);
  const met = objectives.filter((o) => o.met).length;

  return (
    <main id="main" tabIndex={-1} className="min-h-full pb-16 outline-none">
      <PageHeader
        title="Impact"
        note={
          <p className="num">
            {report.scenario ? `${report.scenario.name}, ${humanize(state.difficulty).toLowerCase()}` : 'Sandbox'} · Turn {state.turn}
            {state.maxTurns !== null ? ` of ${state.maxTurns}` : ''}
          </p>
        }
        back="/play"
        backLabel="Back to the city"
        actions={
          <LinkButton href={href('/report')} size="sm" variant="primary">
            City report
          </LinkButton>
        }
      />
      <div className="mx-auto mt-8 max-w-[1440px] px-5 md:mt-12 md:px-12">
        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[1.7fr_1fr] lg:items-end">
          <CityPicture state={state} regionName={report.region.name} className="aspect-[4/3] md:aspect-[2/1]" />
          <dl className="grid grid-cols-3 gap-x-5 gap-y-7 lg:grid-cols-1">
            <Stat label="Score" value={`${Math.round(report.score.total)}`} note="of 100" />
            {state.mode === 'scenario' ? <Stat label="Goals" value={`${met}`} note={`of ${objectives.length} met`} /> : <Stat label="Built" value={`${state.infrastructure.length}`} />}
            <Stat label="Budget" value={state.budget.unlimited ? '∞' : Math.round(state.budget.balance).toLocaleString('en')} note={`PC, −${Math.round(sim.maintenancePerTurn)} a turn`} />
          </dl>
        </div>

        <section aria-label="Scores" className="mt-16 md:mt-24">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl md:text-3xl">Turn by turn</h2>
            <Button size="sm" variant="ghost" icon={Table2} aria-pressed={table} onClick={() => setTable((t) => !t)} className="-mr-3">
              {table ? 'Show charts' : 'Show table'}
            </Button>
          </div>
          {table ? (
            <TrendTable state={state} series={[...metricSeries.map((s) => ({ label: s.meta.label, points: s.points, format: formatMetric })), { label: 'Balance', points: balanceSeries, format: (v: number) => formatPC(v) }, { label: 'Built', points: builtSeries, format: (v: number) => `${v}` }]} />
          ) : (
            <>
              <ul className="mt-8 grid gap-x-12 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
                {metricSeries.map((s) => (
                  <MetricCell key={s.meta.id} id={s.meta.id} sim={sim} points={s.points} />
                ))}
              </ul>
              <div className="mt-10 grid gap-x-12 gap-y-8 border-t border-line pt-10 sm:grid-cols-2">
                {!state.budget.unlimited ? <TrendChart label="Budget" points={balanceSeries} color="var(--color-lavender)" format={(v) => formatPC(v)} /> : null}
                <TrendChart label="Built" points={builtSeries} color="var(--color-lavender)" format={(v) => `${Math.round(v)}`} />
              </div>
            </>
          )}
        </section>

        <div className="mt-16 grid items-start gap-x-12 md:mt-24 lg:grid-cols-2">
          <div>
            <GoalsFold objectives={objectives} />
            <FinancesFold report={report} />
            <InfrastructureFold report={report} sim={sim} />
          </div>
          <div>
            <DecisionsFold report={report} />
            <DesignsFold report={report} />
            <Fold title="Simulated events" value={state.events.length}>
              {state.events.length === 0 ? (
                <p className="text-sm text-muted">None yet.</p>
              ) : (
                <ol className="space-y-5">
                  {[...state.events].reverse().map((ev) => (
                    <li key={`${ev.eventId}@${ev.turn}`} className="text-sm">
                      <p className="num flex justify-between gap-3 font-medium">
                        {ev.label}
                        <span className="shrink-0 text-[13px] font-normal text-faint">
                          Turn {ev.turn}
                          {ev.cost > 0 ? ` · ${formatPC(ev.cost)}` : ''}
                        </span>
                      </p>
                      <p className="mt-1 text-[13px] leading-snug text-muted">{ev.description}</p>
                    </li>
                  ))}
                </ol>
              )}
            </Fold>
          </div>
        </div>

        <footer className="mt-16 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <SimulationDisclosure className="max-w-lg" />
          <MapAttribution className="-ml-1.5 self-start md:self-auto" />
        </footer>
      </div>
    </main>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="num mt-1 font-display text-[clamp(1.7rem,4.2vw,3.75rem)] font-medium leading-none tracking-tight">{value}</dd>
      {note ? <dd className="num mt-1.5 text-[13px] text-faint">{note}</dd> : null}
    </div>
  );
}

function TrendTable({ state, series }: { state: GameState; series: readonly { label: string; points: readonly TrendPoint[]; format: (v: number) => string }[] }) {
  const turns = series[0]?.points.map((p) => p.turn) ?? [];
  return (
    <div className="mt-6 overflow-x-auto" tabIndex={0} role="group" aria-label="Table of scores">
      <table className="num w-full min-w-[44rem] text-[13px]">
        <caption className="sr-only">Simulated measures by turn for {state.mode === 'sandbox' ? 'the sandbox' : 'this challenge'}</caption>
        <thead>
          <tr className="text-left text-faint">
            <th scope="col" className="py-2 pr-3 font-normal">
              Turn
            </th>
            {series.map((s) => (
              <th key={s.label} scope="col" className="py-2 pr-3 text-right font-normal">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {turns.map((t, i) => (
            <tr key={t}>
              <th scope="row" className="py-2.5 pr-3 text-left font-normal text-muted">
                {t}
                {i === turns.length - 1 ? ' (now)' : ''}
              </th>
              {series.map((s) => (
                <td key={s.label} className="py-2.5 pr-3 text-right">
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
