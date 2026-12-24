/**
 * Transparent scoring and achievements. Weights and thresholds are editable data.
 */
import type { ObjectiveProgress } from '../objectives/evaluate.ts';
import type { ScenarioDefinition } from '../scenarios/types.ts';
import type { SimulationResult } from '../simulation/types.ts';
import { METRIC_IDS, type GameState, type MetricId } from '../types/game.ts';

export interface ScoringRules {
  /** Points (out of 100) for final metrics, objectives and budget management. */
  readonly metricPoints: number;
  readonly objectivePoints: number;
  readonly budgetPoints: number;
  /** Share of objective points from required (vs optional) objectives. */
  readonly requiredObjectiveShare: number;
  /** Budget points lost per turn of unpaid maintenance. */
  readonly deficitPenaltyPerTurn: number;
}

export const DEFAULT_SCORING_RULES: ScoringRules = {
  metricPoints: 60,
  objectivePoints: 25,
  budgetPoints: 15,
  requiredObjectiveShare: 0.75,
  deficitPenaltyPerTurn: 3,
};

export interface ScoreComponent {
  readonly id: 'metrics' | 'objectives' | 'budget';
  readonly label: string;
  readonly points: number;
  readonly maxPoints: number;
  readonly detail: string;
}

export interface ScoreResult {
  /** 0..100 */
  readonly total: number;
  readonly components: readonly ScoreComponent[];
  readonly metricWeights: Readonly<Partial<Record<MetricId, number>>>;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function computeScore(scenario: ScenarioDefinition | null, state: GameState, sim: SimulationResult, objectives: readonly ObjectiveProgress[], rules: ScoringRules = DEFAULT_SCORING_RULES): ScoreResult {
  // Metrics: weighted final values (scenario focus weights; equal weights in sandbox).
  const raw = scenario?.scoreWeights ?? Object.fromEntries(METRIC_IDS.map((m) => [m, 1]));
  const sum = Object.values(raw).reduce((s, w) => s + (w ?? 0), 0) || 1;
  const weights: Partial<Record<MetricId, number>> = {};
  let metricScore = 0;
  for (const m of METRIC_IDS) {
    const w = (raw[m] ?? 0) / sum;
    if (w <= 0) continue;
    weights[m] = Math.round(w * 1000) / 1000;
    metricScore += w * (sim.metrics[m] / 100);
  }
  const metricPts = rules.metricPoints * metricScore;

  // Objectives: required and optional shares (sandbox: objective points go to metrics).
  let objectivePts = 0;
  let objectiveDetail = 'No objectives in sandbox mode';
  const required = objectives.filter((o) => o.required);
  const optional = objectives.filter((o) => !o.required);
  if (objectives.length > 0) {
    const reqShare = required.length ? required.filter((o) => o.met).length / required.length : 1;
    const optShare = optional.length ? optional.filter((o) => o.met).length / optional.length : reqShare;
    objectivePts = rules.objectivePoints * (rules.requiredObjectiveShare * reqShare + (1 - rules.requiredObjectiveShare) * optShare);
    objectiveDetail = `${required.filter((o) => o.met).length}/${required.length} required, ${optional.filter((o) => o.met).length}/${optional.length} bonus`;
  }

  // Budget: share of available funds left unspent on capital, minus unpaid maintenance.
  let budgetPts: number;
  let budgetDetail: string;
  if (state.budget.unlimited) {
    budgetPts = rules.budgetPoints / 2;
    budgetDetail = 'Unlimited budget (sandbox): half points';
  } else {
    const available = (state.history[0]?.balance ?? 0) + state.budget.income;
    const efficiency = available > 0 ? Math.max(0, 1 - state.budget.spentConstruction / available) : 0;
    const deficitTurns = state.budget.unpaidMaintenance > 0 ? Math.max(1, state.maintenanceDeficit) : 0;
    budgetPts = Math.max(0, rules.budgetPoints * (0.5 + 0.5 * efficiency) - rules.deficitPenaltyPerTurn * deficitTurns);
    budgetDetail = `${Math.round(efficiency * 100)}% of available funds unspent${deficitTurns ? '; maintenance went unpaid' : ''}`;
  }

  const metricMax = objectives.length > 0 ? rules.metricPoints : rules.metricPoints + rules.objectivePoints;
  const metricPoints = objectives.length > 0 ? metricPts : metricScore * metricMax;
  const total = Math.max(0, Math.min(100, metricPoints + objectivePts + budgetPts));
  return {
    total: Math.round(total),
    components: [
      { id: 'metrics', label: 'City metrics', points: r1(metricPoints), maxPoints: metricMax, detail: 'Weighted final metric values' },
      { id: 'objectives', label: 'Objectives', points: r1(objectivePts), maxPoints: objectives.length > 0 ? rules.objectivePoints : 0, detail: objectiveDetail },
      { id: 'budget', label: 'Budget management', points: r1(budgetPts), maxPoints: rules.budgetPoints, detail: budgetDetail },
    ],
    metricWeights: weights,
  };
}

// ---------------------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------------------

export interface AchievementContext {
  readonly state: GameState;
  readonly sim: SimulationResult;
  readonly initialMetrics: Readonly<Record<MetricId, number>>;
}

export interface AchievementDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly test: (c: AchievementContext) => boolean;
}

const count = (s: GameState, pred: (i: GameState['infrastructure'][number]) => boolean) => s.infrastructure.filter(pred).length;

export const DEFAULT_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    id: 'green-visionary',
    name: 'Green Visionary',
    description: 'Reach sustainability 60+ with at least three green or renewable projects.',
    test: ({ state, sim }) => sim.metrics.sustainability >= 60 && count(state, (i) => i.category === 'environment' || i.category === 'renewable-energy') >= 3,
  },
  {
    id: 'transit-innovator',
    name: 'Transit Innovator',
    description: 'Raise mobility by 10+ points with at least two transport projects, one of them electric or custom-designed.',
    test: ({ state, sim, initialMetrics }) =>
      sim.metrics.mobility - initialMetrics.mobility >= 10 &&
      count(state, (i) => i.category === 'transportation') >= 2 &&
      count(state, (i) => i.category === 'transportation' && (i.origin === 'blueprint' || i.definitionId === 'electric-bus-depot')) >= 1,
  },
  {
    id: 'flood-guardian',
    name: 'Flood Guardian',
    description: 'Reach flood resilience 75+ with no simulated hotspot above 25% exposure.',
    test: ({ sim }) => sim.metrics.floodResilience >= 75 && sim.floodHotspots.every((h) => h.exposure <= 0.25),
  },
  {
    id: 'accessibility-champion',
    name: 'Accessibility Champion',
    description: 'Reach accessibility 60+ with at least two accessibility projects.',
    test: ({ state, sim }) => sim.metrics.accessibility >= 60 && count(state, (i) => i.category === 'accessibility' || (i.origin === 'blueprint' && (i.blueprint?.stats.accessibilityScore ?? 0) >= 70)) >= 2,
  },
  {
    id: 'budget-master',
    name: 'Budget Master',
    description: 'Finish with every bill paid while spending at most 75% of the funds available.',
    test: ({ state }) => {
      if (state.budget.unlimited || state.turn === 0) return false;
      const available = (state.history[0]?.balance ?? 0) + state.budget.income;
      return state.budget.unpaidMaintenance === 0 && state.budget.spentConstruction <= 0.75 * available && state.infrastructure.length > 0;
    },
  },
  {
    id: 'infrastructure-architect',
    name: 'Infrastructure Architect',
    description: 'Build two workshop creations, or one rated 70+ for performance.',
    test: ({ state }) => count(state, (i) => i.origin === 'blueprint') >= 2 || count(state, (i) => (i.blueprint?.stats.performanceScore ?? 0) >= 70) >= 1,
  },
];

export interface EarnedAchievement {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export function evaluateAchievements(ctx: AchievementContext, defs: readonly AchievementDefinition[] = DEFAULT_ACHIEVEMENTS): EarnedAchievement[] {
  return defs.filter((d) => d.test(ctx)).map(({ id, name, description }) => ({ id, name, description }));
}
