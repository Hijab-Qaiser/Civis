/** The detail behind the numbers, shared by the dashboard and the report. */
import type { CityReport, InfrastructureCategory, MetricId, ObjectiveProgress, SimulationResult } from '@civis/engine';
import { Fold } from '../../components/Fold.tsx';
import { METRIC_BY_ID } from '../../design-system/metrics.ts';
import { formatDelta, formatPC, formatShare } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { ObjectiveGroups } from '../simulator/hud/ObjectivesPanel.tsx';
import { deltaTone } from './ChangeTable.tsx';

const CATEGORY_LABEL: Record<InfrastructureCategory, string> = {
  transportation: 'Transport',
  environment: 'Environment',
  'renewable-energy': 'Energy',
  'water-management': 'Water',
  accessibility: 'Accessibility',
  'public-facilities': 'Facilities',
};

/** Horizontal magnitude bars: one series, one colour, values in text. */
function Bars({ rows, format, color = 'var(--color-lavender)' }: { rows: readonly { label: string; value: number }[]; format: (v: number) => string; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="num flex items-baseline justify-between gap-2 text-sm">
            <span className="text-muted">{r.label}</span>
            <span>{format(r.value)}</span>
          </div>
          <div aria-hidden className="mt-1.5 h-1">
            <div className="h-1 rounded-full" style={{ width: `${(Math.abs(r.value) / max) * 100}%`, minWidth: r.value ? 4 : 0, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function GoalsFold({ objectives, open }: { objectives: readonly ObjectiveProgress[]; open?: boolean }) {
  if (objectives.length === 0) return null;
  return (
    <Fold title="Goals" value={`${objectives.filter((o) => o.met).length} of ${objectives.length} met`} {...(open ? { open } : {})}>
      <ObjectiveGroups objectives={objectives} />
    </Fold>
  );
}

export function FinancesFold({ report }: { report: CityReport }) {
  const f = report.finances;
  return (
    <Fold title="Finances" value={`${formatPC(f.constructionSpending + f.maintenanceSpending + f.eventCosts)} spent`}>
      <Bars
        format={(v) => formatPC(v)}
        rows={[
          { label: 'Construction', value: f.constructionSpending },
          { label: 'Upkeep', value: f.maintenanceSpending },
          { label: 'Events', value: f.eventCosts },
          { label: 'Refunds', value: f.refunds },
          { label: 'Income', value: f.income },
        ]}
      />
      <p className="num mt-4 flex justify-between text-sm">
        <span className="text-muted">Remaining</span>
        <span className="font-medium">{f.remainingBudget === null ? 'Unlimited' : formatPC(f.remainingBudget)}</span>
      </p>
      {f.unpaidMaintenance > 0 ? <p className="num mt-3 text-[13px] text-pink">{formatPC(f.unpaidMaintenance)} upkeep unpaid. Buildings work less well until it is paid.</p> : null}
      <p className="mt-3 text-[12px] text-faint">PC are Planning Credits, a game currency.</p>
    </Fold>
  );
}

export function InfrastructureFold({ report, sim }: { report: CityReport; sim: SimulationResult | null }) {
  const effect = new Map(sim?.items.map((i) => [i.infrastructureId, i]));
  return (
    <Fold title="Infrastructure" value={`${report.infrastructure.total} built`}>
      {report.infrastructure.total === 0 ? (
        <p className="text-sm text-muted">Nothing built yet.</p>
      ) : (
        <>
          <Bars
            format={(v) => `${v}`}
            color="var(--color-blue)"
            rows={(Object.entries(report.infrastructure.byCategory) as [InfrastructureCategory, number][]).sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ label: CATEGORY_LABEL[c], value: n }))}
          />
          <ul tabIndex={0} aria-label="Everything built" className="mt-6 max-h-72 space-y-2.5 overflow-y-auto pr-2 text-sm">
            {report.infrastructure.items.map((i) => {
              const e = effect.get(i.id);
              return (
                <li key={i.id}>
                  <p className="num flex justify-between gap-3">
                    <span className="truncate">
                      {i.name}
                      {i.origin === 'blueprint' ? <span className="text-lavender"> · yours</span> : null}
                      <span className="text-faint"> · turn {i.builtTurn}</span>
                    </span>
                    {e ? <span className={cx('shrink-0', e.effectiveness >= 0.9 ? 'text-mint' : e.effectiveness < 0.6 ? 'text-pink' : 'text-ink')}>{formatShare(e.effectiveness)} effective</span> : null}
                  </p>
                  {e?.note ? <p className="text-[13px] leading-snug text-faint">{e.note}</p> : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Fold>
  );
}

export function DesignsFold({ report }: { report: CityReport }) {
  if (report.customDesigns.length === 0) return null;
  return (
    <Fold title="Your designs" value={report.customDesigns.length}>
      <ul className="space-y-2.5 text-sm">
        {report.customDesigns.map((d) => (
          <li key={`${d.blueprintId}@${d.version}`} className="num flex justify-between gap-3">
            <span className="min-w-0 truncate">
              {d.name} <span className="text-faint">v{d.version}</span>
            </span>
            <span className="shrink-0 text-muted">{d.built ? `${d.built} built · ${formatPC(d.constructionCost)} each · performance ${Math.round(d.performanceScore)}` : 'Not built'}</span>
          </li>
        ))}
      </ul>
    </Fold>
  );
}

export function DecisionsFold({ report }: { report: CityReport }) {
  if (report.keyDecisions.length === 0) return null;
  return (
    <Fold title="Key decisions" value={report.keyDecisions.length}>
      <ol className="space-y-5">
        {report.keyDecisions.map((d, i) => (
          <li key={i}>
            <p className="num flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{d.action}</span>
              <span className="shrink-0 text-[13px] text-faint">
                Turn {d.turn}
                {d.cost > 0 ? ` · ${formatPC(d.cost)}` : ''}
              </span>
            </p>
            <ul className="num mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {(Object.entries(d.metricDeltas) as [MetricId, number][])
                .filter(([, v]) => Math.abs(v) >= 0.05)
                .map(([k, v]) => (
                  <li key={k} className="text-muted">
                    {METRIC_BY_ID[k].label} <span className={deltaTone(v)}>{formatDelta(v)}</span>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ol>
    </Fold>
  );
}
