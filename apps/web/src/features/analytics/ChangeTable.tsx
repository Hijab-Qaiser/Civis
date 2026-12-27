import type { CityReport } from '@civis/engine';
import { METRICS } from '../../design-system/metrics.ts';
import { formatDelta, formatMetric } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';

export const deltaTone = (d: number) => (d > 0.05 ? 'text-mint' : d < -0.05 ? 'text-pink' : 'text-muted');

/** Start and now on one 0–100 track per score, with the numbers beside it. */
export function ChangeTable({ report }: { report: CityReport }) {
  return (
    <table className="num w-full text-[15px]">
      <caption className="sr-only">Simulated scores at the start and now</caption>
      <thead className="text-left text-[12px] text-faint">
        <tr>
          <th scope="col" className="pb-3 font-normal">
            <span className="sr-only">Measure</span>
          </th>
          <th scope="col" className="pb-3 text-right font-normal">
            Start
          </th>
          <th scope="col" className="hidden w-[46%] sm:table-cell">
            <span className="sr-only">Chart</span>
          </th>
          <th scope="col" className="pb-3 text-right font-normal sm:text-left">
            Now
          </th>
          <th scope="col" className="pb-3 text-right font-normal">
            Change
          </th>
        </tr>
      </thead>
      <tbody>
        {METRICS.map((m) => {
          const from = report.initialMetrics[m.id];
          const to = report.finalMetrics[m.id];
          const d = report.metricChange[m.id];
          return (
            <tr key={m.id}>
              <th scope="row" className="py-3 pr-3 text-left font-normal">
                {m.label}
              </th>
              <td className="py-3 text-right text-muted">{formatMetric(from)}</td>
              <td aria-hidden className="hidden px-6 py-3 sm:table-cell">
                <div className="relative h-3">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-ink/10" />
                  <span className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full" style={{ left: `${Math.min(from, to)}%`, width: `${Math.abs(to - from)}%`, background: m.color }} />
                  <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-muted bg-midnight" style={{ left: `${from}%` }} />
                  <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-midnight" style={{ left: `${to}%`, background: m.color }} />
                </div>
              </td>
              <td className="py-3 text-right font-medium sm:text-left">{formatMetric(to)}</td>
              <td className={cx('py-3 text-right', deltaTone(d))}>{formatDelta(d)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
