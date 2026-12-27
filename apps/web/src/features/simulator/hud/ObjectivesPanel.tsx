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
        <Meter label={c.label} value={c.progress * 100} color={c.met ? 'var(--color-mint)' : c.failed ? 'var(--color-pink)' : 'var(--color-ink)'} compact valueText={`${formatConditionValue(c.current, c.unit)} of ${formatConditionValue(c.target, c.unit)}${c.met ? ', met' : c.failed ? ', can no longer be met' : ''}`} />
      </div>
    </li>
  );
}

export function Objective({ o }: { o: ObjectiveProgress }) {
  const Icon = o.met ? CheckCircle2 : o.failed ? XCircle : Circle;
  const conditions = o.condition.children.length > 0 ? o.condition.children : [o.condition];
  return (
    <li title={o.description}>
      <p className="flex items-center gap-2 text-sm font-medium">
        <Icon aria-hidden className={cx('size-4 shrink-0', o.met ? 'text-mint' : o.failed ? 'text-pink' : 'text-faint')} />
        {o.title}
        <span className="sr-only">
          {o.required ? ', required' : ', bonus'}
          {o.met ? ', met' : o.failed ? ', failed' : ', in progress'}. {o.description}
        </span>
      </p>
      <ul className="pl-6">
        {conditions.map((c, i) => (
          <ConditionLine key={i} c={c} />
        ))}
      </ul>
    </li>
  );
}

/** Required goals first, then bonus ones. */
export function ObjectiveGroups({ objectives }: { objectives: readonly ObjectiveProgress[] }) {
  return (
    <>
      {(['Required', 'Bonus'] as const).map((group) => {
        const list = objectives.filter((o) => o.required === (group === 'Required'));
        if (list.length === 0) return null;
        return (
          <div key={group} className="mt-5 first:mt-0">
            <h3 className="text-[12px] text-faint">{group}</h3>
            <ul aria-label={`${group} goals`} className="mt-2.5 space-y-4">
              {list.map((o) => (
                <Objective key={o.id} o={o} />
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

export function ObjectivesPanel({ state, className }: { state: GameState; className?: string }) {
  const engine = useEngine();
  const objectives = useEngineRead((e) => {
    const r = e.getObjectiveProgress();
    return r.ok ? r.value : [];
  });
  const scenario = state.scenarioId ? engine.getAvailableScenarios().find((s) => s.id === state.scenarioId) : null;
  const left = state.maxTurns !== null ? state.maxTurns - state.turn : null;
  return (
    <section aria-label="Objectives" className={className}>
      <h2 className="text-lg">Goals</h2>
      {state.mode === 'sandbox' ? (
        <p className="mt-1 text-sm text-muted">No goals here. Build freely.</p>
      ) : (
        <>
          {left !== null ? <p className="num mt-0.5 text-[13px] text-muted">{left === 1 ? 'Last turn' : `${left} turns left`}</p> : null}
          <div tabIndex={0} role="group" aria-label="Goal list" className="mt-5 min-h-0 flex-1 overflow-y-auto pr-1">
            <ObjectiveGroups objectives={objectives} />
          </div>
        </>
      )}
      {scenario ? (
        <details className="disclosure mt-3 border-t border-line text-[13px] text-muted">
          <summary className="hover:text-ink">Assumptions</summary>
          <ul className="max-h-40 space-y-1.5 overflow-y-auto pb-2 text-faint">
            {scenario.assumptionNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
