/**
 * Game state: the mutable player layer. It never contains basemap geometry; it references the
 * immutable region by `regionId` + `datasetVersion`. All objects are plain JSON-serializable
 * data and are treated as immutable (every action produces a new state object), which makes
 * undo/redo snapshots cheap and safe.
 */
import type { FlatRing, LocalPoint } from './geometry.ts';

export const GAME_STATE_VERSION = 1 as const;

export type Difficulty = 'beginner' | 'standard' | 'expert';
export type GameMode = 'scenario' | 'sandbox';
export type GameStatus = 'active' | 'completed' | 'failed';

export type MetricId = 'airQuality' | 'mobility' | 'sustainability' | 'floodResilience' | 'accessibility' | 'satisfaction';
export const METRIC_IDS: readonly MetricId[] = ['airQuality', 'mobility', 'sustainability', 'floodResilience', 'accessibility', 'satisfaction'];

export type InfrastructureCategory =
  | 'transportation'
  | 'environment'
  | 'renewable-energy'
  | 'water-management'
  | 'accessibility'
  | 'public-facilities';

/**
 * How an item is placed:
 *  - site: a rotatable footprint inside an editable intervention zone;
 *  - roadside: a small footprint next to an eligible mapped road;
 *  - road-retrofit: applied along a whole mapped road feature (cost per metre);
 *  - building-retrofit: applied to a mapped building's roof (cost per m²);
 *  - facility-retrofit: applied to a mapped facility point (e.g. a bus stop);
 *  - proposed-road: builds one of the scenario's curated proposed road links.
 */
export type PlacementMode = 'site' | 'roadside' | 'road-retrofit' | 'building-retrofit' | 'facility-retrofit' | 'proposed-road';

export interface Placement {
  readonly mode: PlacementMode;
  readonly position: LocalPoint | null;
  readonly rotationDeg: number;
  readonly targetFeatureId: string | null;
  readonly proposedRoadId: string | null;
  readonly zoneId: string | null;
}

export interface BlueprintComponentRef {
  readonly componentId: string;
  readonly count: number;
}

export interface Blueprint {
  readonly id: string;
  readonly name: string;
  /** Increments on every saved edit. */
  readonly version: number;
  readonly baseId: string;
  readonly components: readonly BlueprintComponentRef[];
  readonly createdTurn: number;
  readonly updatedTurn: number;
}

/** Frozen copy of a blueprint (and its computed stats) stored with each constructed instance. */
export interface BlueprintSnapshot {
  readonly blueprintId: string;
  readonly version: number;
  readonly name: string;
  readonly baseId: string;
  readonly components: readonly BlueprintComponentRef[];
  readonly stats: import('../workshop/types.ts').BlueprintStats;
}

export interface PlacedInfrastructure {
  readonly id: string;
  /** Catalog definition id, or "blueprint:<blueprintId>" for workshop creations. */
  readonly definitionId: string;
  readonly name: string;
  readonly category: InfrastructureCategory;
  readonly origin: 'catalog' | 'blueprint';
  readonly blueprint: BlueprintSnapshot | null;
  readonly placement: Placement;
  /** World footprint for site/roadside items (flat ring, CCW), else null. */
  readonly footprint: FlatRing | null;
  /** Metres (road retrofits, new roads), m² (building retrofits) or 1. */
  readonly quantity: number;
  /** Retrofit group shared with conflicting items on the same feature (e.g. 'roof-surface'). */
  readonly exclusiveGroup: string | null;
  readonly upgrades: readonly string[];
  readonly builtTurn: number;
  /** Construction + upgrade spending on this item (planning credits). */
  readonly totalInvested: number;
  readonly assetId: string;
}

export type TransactionKind = 'construction' | 'upgrade' | 'relocation' | 'demolition' | 'refund' | 'maintenance' | 'income' | 'event';

export interface Transaction {
  readonly id: number;
  readonly turn: number;
  readonly kind: TransactionKind;
  /** Signed: negative = spending, positive = income/refund. */
  readonly amount: number;
  readonly balanceAfter: number;
  readonly description: string;
  readonly refId: string | null;
}

export interface ScenarioEventRecord {
  readonly turn: number;
  readonly eventId: string;
  readonly label: string;
  readonly description: string;
  /** Always 'simulated': scenario events are hypothetical. */
  readonly provenance: 'simulated';
  readonly cost: number;
  readonly satisfactionPenalty: number;
}

/** Temporary modifiers created by events (expire after `untilTurn`). */
export interface TemporaryModifier {
  readonly id: string;
  readonly untilTurn: number;
  readonly backgroundPollutionDelta: number;
  readonly demandMultiplier: number;
  /** Multiplier on the design-storm rainfall (heavy-rain events). */
  readonly stormMultiplier: number;
  readonly satisfactionDelta: number;
}

export interface MetricSnapshot {
  readonly turn: number;
  readonly metrics: Readonly<Record<MetricId, number>>;
  readonly balance: number;
  readonly maintenancePerTurn: number;
  readonly energyDemandMWh: number;
  readonly renewableMWh: number;
  readonly infrastructureCount: number;
}

export interface DecisionRecord {
  readonly turn: number;
  readonly action: string;
  readonly infrastructureId: string | null;
  readonly cost: number;
  readonly metricDeltas: Readonly<Partial<Record<MetricId, number>>>;
}

/** A clearly fictional build area added outside the mapped region in sandbox mode. */
export interface ExtensionZone {
  readonly id: string;
  readonly side: 'north' | 'south' | 'east' | 'west';
  readonly depthM: number;
  readonly polygon: FlatRing;
  readonly fictional: true;
}

export interface BudgetState {
  readonly balance: number;
  readonly unlimited: boolean;
  readonly spentConstruction: number;
  readonly spentMaintenance: number;
  readonly refunds: number;
  readonly income: number;
  readonly eventCosts: number;
  /** Lifetime maintenance that could not be paid (never debt — it degrades effects instead). */
  readonly unpaidMaintenance: number;
}

export interface GameState {
  readonly stateVersion: typeof GAME_STATE_VERSION;
  readonly mode: GameMode;
  readonly scenarioId: string | null;
  readonly difficulty: Difficulty;
  readonly regionId: string;
  readonly datasetVersion: string;
  readonly seed: number;
  readonly rngState: number;
  readonly turn: number;
  readonly maxTurns: number | null;
  readonly status: GameStatus;
  readonly budget: BudgetState;
  readonly infrastructure: readonly PlacedInfrastructure[];
  readonly blueprints: readonly Blueprint[];
  readonly extensionZones: readonly ExtensionZone[];
  readonly transactions: readonly Transaction[];
  readonly events: readonly ScenarioEventRecord[];
  readonly modifiers: readonly TemporaryModifier[];
  /** Turns of unpaid maintenance (performance and satisfaction penalties while > 0). */
  readonly maintenanceDeficit: number;
  /** Metric snapshot at game start (index 0) and after every turn. */
  readonly history: readonly MetricSnapshot[];
  readonly decisions: readonly DecisionRecord[];
  readonly counters: { readonly infrastructure: number; readonly blueprint: number; readonly transaction: number };
}
