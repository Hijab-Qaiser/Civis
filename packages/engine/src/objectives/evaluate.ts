/**
 * Objective evaluation: progress for every objective of a scenario at the chosen difficulty.
 */
import type { ObjectiveCondition, ObjectiveDefinition, ScenarioDefinition } from '../scenarios/types.ts';
import type { SimulationResult } from '../simulation/types.ts';
import type { Difficulty, GameState, PlacedInfrastructure } from '../types/game.ts';

export interface ConditionProgress {
  readonly type: ObjectiveCondition['type'];
  readonly met: boolean;
  /** True when the condition can no longer be met (e.g. a spending limit was exceeded). */
  readonly failed: boolean;
  /** 0..1 */
  readonly progress: number;
  readonly current: number;
  readonly target: number;
  readonly unit: string;
  readonly label: string;
  readonly children: readonly ConditionProgress[];
}

export interface ObjectiveProgress {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly required: boolean;
  readonly met: boolean;
  readonly failed: boolean;
  readonly progress: number;
  readonly condition: ConditionProgress;
}

const METRIC_LABEL: Record<string, string> = {
  airQuality: 'Air quality',
  mobility: 'Mobility',
  sustainability: 'Sustainability',
  floodResilience: 'Flood resilience',
  accessibility: 'Accessibility',
  satisfaction: 'Satisfaction',
};

const r2 = (n: number) => Math.round(n * 100) / 100;

function matches(item: PlacedInfrastructure, categories?: readonly string[], ids?: readonly string[]): boolean {
  if (categories && categories.length > 0 && !categories.includes(item.category)) return false;
  if (ids && ids.length > 0 && !ids.includes(item.definitionId)) return false;
  return true;
}

/** What a condition asks for at one difficulty, without any game state (target, unit and label). */
export interface ConditionPreview {
  readonly type: ObjectiveCondition['type'];
  readonly target: number;
  readonly unit: string;
  readonly label: string;
  readonly children: readonly ConditionPreview[];
}

/**
 * Describes a condition at a difficulty. `evaluateCondition` uses the same description, so a
 * preview shown before a game starts always matches the in-game objective.
 */
export function describeCondition(c: ObjectiveCondition, d: Difficulty): ConditionPreview {
  const leaf = (target: number, unit: string, label: string): ConditionPreview => ({ type: c.type, target: r2(target), unit, label, children: [] });
  switch (c.type) {
    case 'metric-at-least': {
      const t = c.target[d];
      return leaf(t, 'points', `${METRIC_LABEL[c.metric] ?? c.metric} ≥ ${t}`);
    }
    case 'max-expenditure': {
      const limit = c.limit[d];
      return leaf(limit, 'PC', `Spending ≤ ${limit} PC`);
    }
    case 'build-count': {
      const t = c.count[d];
      return leaf(t, 'items', `Build ${t} × ${c.categories?.join('/') ?? c.definitionIds?.join('/') ?? 'any'}`);
    }
    case 'workshop-built': {
      const t = c.count[d];
      return leaf(t, 'items', `Build ${t} workshop creation${t === 1 ? '' : 's'}`);
    }
    case 'hotspot-exposure-at-most': {
      const limit = c.limit[d];
      return leaf(limit, 'share', `Worst hotspot exposure ≤ ${Math.round(limit * 100)}%`);
    }
    case 'all': {
      const children = c.conditions.map((x) => describeCondition(x, d));
      return { type: 'all', target: children.length, unit: 'conditions', label: 'All of', children };
    }
  }
}

export function evaluateCondition(c: ObjectiveCondition, d: Difficulty, state: GameState, sim: SimulationResult): ConditionProgress {
  const desc = describeCondition(c, d);
  const leaf = (met: boolean, failed: boolean, progress: number, current: number): ConditionProgress => ({
    type: c.type,
    met,
    failed,
    progress: r2(Math.min(1, Math.max(0, progress))),
    current: r2(current),
    target: desc.target,
    unit: desc.unit,
    label: desc.label,
    children: [],
  });
  switch (c.type) {
    case 'metric-at-least': {
      const v = sim.metrics[c.metric];
      const t = c.target[d];
      return leaf(v >= t, false, t > 0 ? v / t : 1, v);
    }
    case 'max-expenditure': {
      const spent = state.budget.spentConstruction;
      const within = spent <= c.limit[d] + 1e-9;
      return leaf(within, !within, within ? 1 : 0, spent);
    }
    case 'build-count': {
      const n = state.infrastructure.filter((i) => matches(i, c.categories, c.definitionIds)).length;
      const t = c.count[d];
      return leaf(n >= t, false, t > 0 ? n / t : 1, n);
    }
    case 'workshop-built': {
      const n = state.infrastructure.filter((i) => i.origin === 'blueprint' && matches(i, c.categories)).length;
      const t = c.count[d];
      return leaf(n >= t, false, t > 0 ? n / t : 1, n);
    }
    case 'hotspot-exposure-at-most': {
      const worst = sim.floodHotspots.reduce((m, h) => Math.max(m, h.exposure), 0);
      const limit = c.limit[d];
      const met = worst <= limit + 1e-9;
      return leaf(met, false, met ? 1 : limit / Math.max(worst, 1e-9), worst);
    }
    case 'all': {
      const children = c.conditions.map((x) => evaluateCondition(x, d, state, sim));
      const progress = children.length ? children.reduce((s, x) => s + x.progress, 0) / children.length : 1;
      return { type: 'all', met: children.every((x) => x.met), failed: children.some((x) => x.failed), progress: r2(progress), current: children.filter((x) => x.met).length, target: desc.target, unit: desc.unit, label: desc.label, children };
    }
  }
}

/** One objective as it applies at each difficulty, for showing before a game starts. */
export interface ObjectivePreview {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly required: boolean;
  readonly byDifficulty: Readonly<Record<Difficulty, ConditionPreview>>;
}

export function previewObjective(o: ObjectiveDefinition): ObjectivePreview {
  return {
    id: o.id,
    title: o.title,
    description: o.description,
    required: o.required,
    byDifficulty: {
      beginner: describeCondition(o.condition, 'beginner'),
      standard: describeCondition(o.condition, 'standard'),
      expert: describeCondition(o.condition, 'expert'),
    },
  };
}

export function evaluateObjective(o: ObjectiveDefinition, d: Difficulty, state: GameState, sim: SimulationResult): ObjectiveProgress {
  const condition = evaluateCondition(o.condition, d, state, sim);
  return { id: o.id, title: o.title, description: o.description, required: o.required, met: condition.met, failed: condition.failed, progress: condition.progress, condition };
}

export function evaluateObjectives(scenario: ScenarioDefinition | null, d: Difficulty, state: GameState, sim: SimulationResult): ObjectiveProgress[] {
  return scenario ? scenario.objectives.map((o) => evaluateObjective(o, d, state, sim)) : [];
}

/** Completion when every required objective is met; failure when one can no longer be met. */
export function completionStatus(progress: readonly ObjectiveProgress[]): 'completed' | 'failed' | 'active' {
  const required = progress.filter((p) => p.required);
  if (required.length === 0) return 'active';
  if (required.some((p) => p.failed)) return 'failed';
  return required.every((p) => p.met) ? 'completed' : 'active';
}
