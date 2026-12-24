/**
 * Scenario configuration types. Scenarios are plain data (see default-scenarios.ts): regions,
 * hypothetical baselines, budgets, objectives, events and available items can all be edited
 * without changing engine code.
 */
import type { InfrastructureCategory, MetricId, Difficulty } from '../types/game.ts';
import type { SimulationAssumptions } from '../simulation/types.ts';

export type PerDifficulty<T> = Readonly<Record<Difficulty, T>>;

export type ObjectiveCondition =
  /** A metric must reach at least the target (0..100). */
  | { readonly type: 'metric-at-least'; readonly metric: MetricId; readonly target: PerDifficulty<number> }
  /** Total construction + upgrade spending (net of same-turn refunds) must stay within a limit. */
  | { readonly type: 'max-expenditure'; readonly limit: PerDifficulty<number> }
  /** Build at least `count` items, optionally restricted to categories and/or definition ids. */
  | {
      readonly type: 'build-count';
      readonly count: PerDifficulty<number>;
      readonly categories?: readonly InfrastructureCategory[];
      readonly definitionIds?: readonly string[];
    }
  /** Place at least `count` workshop creations (optionally of given categories). */
  | { readonly type: 'workshop-built'; readonly count: PerDifficulty<number>; readonly categories?: readonly InfrastructureCategory[] }
  /** Every simulated flood hotspot must have exposure at or below the limit (0..1). */
  | { readonly type: 'hotspot-exposure-at-most'; readonly limit: PerDifficulty<number> }
  /** All nested conditions must hold. */
  | { readonly type: 'all'; readonly conditions: readonly ObjectiveCondition[] };

export interface ObjectiveDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Required objectives decide completion; optional ones only add to the score. */
  readonly required: boolean;
  readonly condition: ObjectiveCondition;
}

/** A hypothetical, seeded scenario event rolled at the start of a turn. */
export interface EventDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** Chance per turn (0..1), from `fromTurn` onwards. */
  readonly probability: number;
  readonly fromTurn: number;
  /** Turns the modifiers last (1 = this turn only). */
  readonly durationTurns: number;
  /** Immediate cost in planning credits (capped at the available balance). */
  readonly cost: number;
  readonly backgroundPollutionDelta: number;
  readonly demandMultiplier: number;
  readonly stormMultiplier: number;
  readonly satisfactionDelta: number;
}

export interface ScenarioDefinition {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly regionId: string;
  /** Dataset version the scenario was balanced against. */
  readonly datasetVersion: string;
  readonly focusMetrics: readonly MetricId[];
  /** Hypothetical baselines — all values are gameplay assumptions. */
  readonly assumptions: SimulationAssumptions;
  readonly assumptionNotes: readonly string[];
  readonly startingBudget: PerDifficulty<number>;
  /** Planning credits granted each turn, before the satisfaction adjustment. */
  readonly incomePerTurn: number;
  readonly maxTurns: PerDifficulty<number>;
  /** Catalog ids available; 'all' for everything. */
  readonly availableItems: readonly string[] | 'all';
  readonly workshopEnabled: boolean;
  readonly objectives: readonly ObjectiveDefinition[];
  readonly events: readonly EventDefinition[];
  readonly challenges: readonly string[];
  /** Weights of the focus metrics in the score (normalized automatically). */
  readonly scoreWeights: Readonly<Partial<Record<MetricId, number>>>;
}

export interface DifficultySettings {
  readonly label: string;
  readonly maintenanceMultiplier: number;
  readonly incomeMultiplier: number;
  /** Event probability multiplier. */
  readonly eventMultiplier: number;
}

export const DIFFICULTY_SETTINGS: Readonly<Record<Difficulty, DifficultySettings>> = {
  beginner: { label: 'Beginner', maintenanceMultiplier: 0.75, incomeMultiplier: 1.2, eventMultiplier: 0.5 },
  standard: { label: 'Standard', maintenanceMultiplier: 1, incomeMultiplier: 1, eventMultiplier: 1 },
  expert: { label: 'Expert', maintenanceMultiplier: 1.25, incomeMultiplier: 0.85, eventMultiplier: 1.3 },
};

/** Economic rules shared by all modes. */
export interface EconomyRules {
  /** Demolishing an item built in an earlier turn costs this share of its investment. */
  readonly demolitionFeeRate: number;
  /** Moving an item built in an earlier turn costs this share of its construction cost. */
  readonly relocationFeeRate: number;
  /** Income multiplier range driven by satisfaction: min at 0, max at 100. */
  readonly incomeSatisfactionMin: number;
  readonly incomeSatisfactionMax: number;
  /** Oldest transactions beyond this are dropped (totals are kept in BudgetState). */
  readonly maxTransactions: number;
}

export const DEFAULT_ECONOMY_RULES: EconomyRules = {
  demolitionFeeRate: 0.1,
  relocationFeeRate: 0.15,
  incomeSatisfactionMin: 0.85,
  incomeSatisfactionMax: 1.15,
  maxTransactions: 2000,
};
