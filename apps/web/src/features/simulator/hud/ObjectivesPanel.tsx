import type { ConditionProgress, GameState, ObjectiveProgress } from '@civis/engine';
import { CheckCircle2, Circle, XCircle } from 'lucide-react';
import { useEngine, useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { Meter } from '../../../design-system/controls.tsx';
import { formatConditionValue } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';

function ConditionLine({ c }: { c: ConditionProgress }) {
  return (
    <li className="mt-1.5">
      <div className="num flex items-baseline justify-between gap-2 text-[12px]">
        <span className={cx(c.met ? 'text-mint' : c.failed ? 'text-pink' : 'text-muted')}>{c.label}</span>
        <span className="shrink-0 text-faint">
          {formatConditionValue(c.current, c.unit)} / {formatConditionValue(c.target, c.unit)}
        </span>
      </div>
      <div className="mt-1">
        <Meter label={c.label} value={c.progress * 100} color={c.met ? 'var(--color-mint)' : c.failed ? 'var(--color-pink)' : 'var(--color-blue)'} compact valueText={`${formatConditionValue(c.current, c.unit)} of ${formatConditionValue(c.target, c.unit)}${c.met ? ', met' : c.failed ? ', can no longer be met' : ''}`} />
      </div>
    </li>
  );
}

export function Objective({ o }: { o: ObjectiveProgress }) {
  const Icon = o.met ? CheckCircle2 : o.failed ? XCircle : Circle;
  const conditions = o.condition.children.length > 0 ? o.condition.children : [o.condition];
  return (
    <li className="rounded-xl border border-line bg-surface-2 p-3">
      <div className="flex items-start gap-2">
        <Icon aria-hidden className={cx('mt-0.5 size-4 shrink-0', o.met ? 'text-mint' : o.failed ? 'text-pink' : 'text-faint')} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {o.title} <span className="text-[11px] font-normal text-faint">{o.required ? 'Required' : 'Bonus'}</span>
            <span className="sr-only">{o.met ? ', met' : o.failed ? ', failed' : ', in progress'}</span>
          </p>
          <p className="mt-0.5 text-[12px] leading-snug text-muted">{o.description}</p>
          <ul>
            {conditions.map((c, i) => (
              <ConditionLine key={i} c={c} />
            ))}
          </ul>
        </div>
      </div>
    </li>
  );
}

export function ObjectivesPanel({ state, className }: { state: GameState; className?: string }) {
  const engine = useEngine();
  const objectives = useEngineRead((e) => {
    const r = e.getObjectiveProgress();
    return r.ok ? r.value : [];
  });
  const scenario = state.scenarioId ? engine.getAvailableScenarios().find((s) => s.id === state.scenarioId) : null;
  return (
    <section aria-label="Objectives" className={className}>
      <h2 className="text-sm font-semibold">Objectives</h2>
      {state.mode === 'sandbox' ? (
        <p className="mt-2 text-sm text-muted">The sandbox has no objectives or turn limit. Build freely and watch the simulated metrics.</p>
      ) : (
        <>
          <p className="num mt-0.5 text-[12px] text-muted">
            Turn {state.turn}
            {state.maxTurns !== null ? ` of ${state.maxTurns}` : ''}. Meet every required objective before the last turn.
          </p>
          <ul tabIndex={0} aria-label="Objective list" className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {objectives.map((o) => (
              <Objective key={o.id} o={o} />
            ))}
          </ul>
        </>
      )}
      {scenario ? (
        <details className="mt-3 text-[12px] text-muted">
          <summary className="min-h-9 cursor-pointer py-2 text-ink">About this scenario’s assumptions</summary>
          <ul className="list-disc space-y-1 pl-4">
            {scenario.assumptionNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
