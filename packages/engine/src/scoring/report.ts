/**
 * City report: a serializable summary of a game for the results screen and share card.
 */
import { simulate, type GameEnvironment } from '../game/environment.ts';
import { evaluateObjectives, type ObjectiveProgress } from '../objectives/evaluate.ts';
import { SIMULATION_DISCLAIMER } from '../simulation/types.ts';
import { METRIC_IDS, type Difficulty, type GameState, type InfrastructureCategory, type MetricId } from '../types/game.ts';
import { computeScore, DEFAULT_SCORING_RULES, evaluateAchievements, DEFAULT_ACHIEVEMENTS, type AchievementDefinition, type EarnedAchievement, type ScoreResult, type ScoringRules } from './score.ts';

export const REPORT_DISCLAIMER =
  `Civis is an educational game, not a planning tool. Roads and buildings come from OpenStreetMap; heights may be estimated; intervention zones and proposed links are fictional; all traffic, pollution, rainfall, flooding, costs and outcomes are simulated from hypothetical assumptions. ${SIMULATION_DISCLAIMER}`;

export interface KeyDecision {
  readonly turn: number;
  readonly action: string;
  readonly cost: number;
  readonly metricDeltas: Readonly<Partial<Record<MetricId, number>>>;
  /** Sum of absolute metric changes, used to rank decisions. */
  readonly impact: number;
}

export interface CityReport {
  readonly reportVersion: 1;
  readonly region: {
    readonly id: string;
    readonly name: string;
    readonly datasetVersion: string;
    readonly source: string;
    readonly sourceUrl: string;
    readonly mapDataDate: string | null;
    readonly attribution: string;
    readonly attributionUrl: string;
    readonly license: string;
    readonly licenseUrl: string;
  };
  readonly disclaimer: string;
  readonly mode: GameState['mode'];
  readonly scenario: { readonly id: string; readonly name: string } | null;
  readonly difficulty: Difficulty;
  readonly turn: number;
  readonly status: GameState['status'];
  readonly score: ScoreResult;
  readonly initialMetrics: Readonly<Record<MetricId, number>>;
  readonly finalMetrics: Readonly<Record<MetricId, number>>;
  readonly metricChange: Readonly<Record<MetricId, number>>;
  readonly objectives: readonly ObjectiveProgress[];
  readonly completedObjectives: readonly string[];
  readonly infrastructure: {
    readonly total: number;
    readonly byCategory: Readonly<Partial<Record<InfrastructureCategory, number>>>;
    readonly items: readonly { readonly id: string; readonly name: string; readonly category: InfrastructureCategory; readonly origin: 'catalog' | 'blueprint'; readonly builtTurn: number }[];
  };
  readonly customDesigns: readonly { readonly blueprintId: string; readonly name: string; readonly version: number; readonly built: number; readonly constructionCost: number; readonly performanceScore: number }[];
  readonly finances: {
    readonly constructionSpending: number;
    readonly maintenanceSpending: number;
    readonly eventCosts: number;
    readonly refunds: number;
    readonly income: number;
    readonly remainingBudget: number | null;
    readonly unpaidMaintenance: number;
  };
  readonly achievements: readonly EarnedAchievement[];
  readonly keyDecisions: readonly KeyDecision[];
  /** Compact data for a shareable card. */
  readonly shareCard: {
    readonly title: string;
    readonly subtitle: string;
    readonly score: number;
    readonly badges: readonly string[];
    readonly highlights: readonly { readonly metric: MetricId; readonly from: number; readonly to: number }[];
    readonly attribution: string;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function generateCityReport(env: GameEnvironment, state: GameState, opts: { scoring?: ScoringRules; achievements?: readonly AchievementDefinition[] } = {}): CityReport {
  const sim = simulate(env, state);
  const objectives = evaluateObjectives(env.scenario, env.difficulty, state, sim);
  const score = computeScore(env.scenario, state, sim, objectives, opts.scoring ?? DEFAULT_SCORING_RULES);
  const initial = state.history[0]?.metrics ?? sim.metrics;
  const change = Object.fromEntries(METRIC_IDS.map((m) => [m, r1(sim.metrics[m] - initial[m])])) as Record<MetricId, number>;
  const achievements = evaluateAchievements({ state, sim, initialMetrics: initial }, opts.achievements ?? DEFAULT_ACHIEVEMENTS);
  const byCategory: Partial<Record<InfrastructureCategory, number>> = {};
  for (const i of state.infrastructure) byCategory[i.category] = (byCategory[i.category] ?? 0) + 1;

  const designs = new Map<string, { blueprintId: string; name: string; version: number; built: number; constructionCost: number; performanceScore: number }>();
  for (const i of state.infrastructure) {
    const b = i.blueprint;
    if (!b) continue;
    const key = `${b.blueprintId}@${b.version}`;
    const d = designs.get(key);
    if (d) d.built++;
    else designs.set(key, { blueprintId: b.blueprintId, name: b.name, version: b.version, built: 1, constructionCost: b.stats.constructionCost, performanceScore: b.stats.performanceScore });
  }
  for (const bp of state.blueprints) {
    if (![...designs.values()].some((d) => d.blueprintId === bp.id)) {
      designs.set(`${bp.id}@${bp.version}`, { blueprintId: bp.id, name: bp.name, version: bp.version, built: 0, constructionCost: 0, performanceScore: 0 });
    }
  }

  const keyDecisions: KeyDecision[] = state.decisions
    .filter((d) => !d.action.startsWith('Advanced to turn'))
    .map((d) => ({ turn: d.turn, action: d.action, cost: d.cost, metricDeltas: d.metricDeltas, impact: r1(Object.values(d.metricDeltas).reduce((s, v) => s + Math.abs(v ?? 0), 0)) }))
    .sort((a, b) => b.impact - a.impact || a.turn - b.turn)
    .slice(0, 5);

  const m = env.ctx.manifest;
  const regionName = env.ctx.entry.name;
  const highlights = [...METRIC_IDS]
    .sort((a, b) => Math.abs(change[b]) - Math.abs(change[a]))
    .slice(0, 3)
    .map((metric) => ({ metric, from: initial[metric], to: sim.metrics[metric] }));

  return {
    reportVersion: 1,
    region: {
      id: env.ctx.region.regionId,
      name: regionName,
      datasetVersion: env.ctx.region.datasetVersion,
      source: m.source.name,
      sourceUrl: m.source.url,
      mapDataDate: m.source.osmDataTimestamp,
      attribution: m.license.attribution,
      attributionUrl: m.license.attributionUrl,
      license: m.license.name,
      licenseUrl: m.license.url,
    },
    disclaimer: REPORT_DISCLAIMER,
    mode: state.mode,
    scenario: env.scenario ? { id: env.scenario.id, name: env.scenario.name } : null,
    difficulty: state.difficulty,
    turn: state.turn,
    status: state.status,
    score,
    initialMetrics: initial,
    finalMetrics: sim.metrics,
    metricChange: change,
    objectives,
    completedObjectives: objectives.filter((o) => o.met).map((o) => o.id),
    infrastructure: {
      total: state.infrastructure.length,
      byCategory,
      items: state.infrastructure.map((i) => ({ id: i.id, name: i.name, category: i.category, origin: i.origin, builtTurn: i.builtTurn })),
    },
    customDesigns: [...designs.values()],
    finances: {
      constructionSpending: state.budget.spentConstruction,
      maintenanceSpending: state.budget.spentMaintenance,
      eventCosts: state.budget.eventCosts,
      refunds: state.budget.refunds,
      income: state.budget.income,
      remainingBudget: state.budget.unlimited ? null : state.budget.balance,
      unpaidMaintenance: state.budget.unpaidMaintenance,
    },
    achievements,
    keyDecisions,
    shareCard: {
      title: env.scenario ? `${env.scenario.name} — ${regionName}` : `Sandbox — ${regionName}`,
      subtitle: `${state.status === 'completed' ? 'Completed' : state.status === 'failed' ? 'Ended' : 'In progress'} · turn ${state.turn} · ${state.difficulty}`,
      score: score.total,
      badges: achievements.map((a) => a.name),
      highlights,
      attribution: `Map data ${m.license.attribution} (ODbL). Simulated outcomes.`,
    },
  };
}
