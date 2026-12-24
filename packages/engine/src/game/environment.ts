/**
 * The immutable context a game is played in: region, curated sites, catalogs and rules.
 * Game states never contain any of this; they reference it by region id and dataset version.
 */
import type { InfrastructureDefinition } from '../catalog/types.ts';
import type { ItemRegistry } from '../infrastructure/item-model.ts';
import { computeSimulation } from '../simulation/metrics.ts';
import { DEFAULT_SIMULATION_RULES, type SimulationRules } from '../simulation/rules.ts';
import type { SimulationAssumptions, SimulationResult } from '../simulation/types.ts';
import { DEFAULT_ECONOMY_RULES, DIFFICULTY_SETTINGS, type DifficultySettings, type EconomyRules, type ScenarioDefinition } from '../scenarios/types.ts';
import type { Difficulty, GameState } from '../types/game.ts';
import type { WorkshopCatalog } from '../workshop/blueprint.ts';
import type { RegionContext } from '../world/region-context.ts';
import type { RegionSites } from '../world/sites.ts';

export interface GameEnvironment {
  readonly ctx: RegionContext;
  readonly sites: RegionSites;
  readonly registry: ItemRegistry;
  readonly workshop: WorkshopCatalog;
  /** Null in sandbox mode. */
  readonly scenario: ScenarioDefinition | null;
  readonly assumptions: SimulationAssumptions;
  readonly difficulty: Difficulty;
  readonly difficultySettings: DifficultySettings;
  readonly economy: EconomyRules;
  readonly simulationRules: SimulationRules;
  /** Sandbox income per turn (scenarios use scenario.incomePerTurn). */
  readonly sandboxIncomePerTurn: number;
}

export function createEnvironment(args: {
  ctx: RegionContext;
  sites: RegionSites;
  registry: ItemRegistry;
  workshop: WorkshopCatalog;
  scenario: ScenarioDefinition | null;
  assumptions: SimulationAssumptions;
  difficulty: Difficulty;
  economy?: EconomyRules;
  simulationRules?: SimulationRules;
  sandboxIncomePerTurn?: number;
}): GameEnvironment {
  return {
    ctx: args.ctx,
    sites: args.sites,
    registry: args.registry,
    workshop: args.workshop,
    scenario: args.scenario,
    assumptions: args.assumptions,
    difficulty: args.difficulty,
    difficultySettings: DIFFICULTY_SETTINGS[args.difficulty],
    economy: args.economy ?? DEFAULT_ECONOMY_RULES,
    simulationRules: args.simulationRules ?? DEFAULT_SIMULATION_RULES,
    sandboxIncomePerTurn: args.sandboxIncomePerTurn ?? 500,
  };
}

/** Is a catalog item available in this game (scenario list; everything in sandbox)? */
export function isAvailable(env: GameEnvironment, def: InfrastructureDefinition): boolean {
  const list = env.scenario?.availableItems ?? 'all';
  return list === 'all' || list.includes(def.id);
}

export function activeModifiers(state: GameState) {
  return state.modifiers.filter((m) => m.untilTurn >= state.turn);
}

const simCache = new WeakMap<GameState, SimulationResult>();

/** Metrics for a state (memoized per immutable state object). */
export function simulate(env: GameEnvironment, state: GameState): SimulationResult {
  const cached = simCache.get(state);
  if (cached) return cached;
  const result = computeSimulation({
    ctx: env.ctx,
    sites: env.sites,
    registry: env.registry,
    assumptions: env.assumptions,
    infrastructure: state.infrastructure,
    modifiers: activeModifiers(state),
    maintenanceDeficit: state.maintenanceDeficit,
    turn: state.turn,
    maintenanceMultiplier: env.difficultySettings.maintenanceMultiplier,
    rules: env.simulationRules,
  });
  simCache.set(state, result);
  return result;
}
