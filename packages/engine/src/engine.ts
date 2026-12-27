/**
 * CivisEngine — the public, framework-independent facade used by the frontend.
 *
 * Every gameplay method returns a Result: `{ ok: true, value }` or `{ ok: false, errors }` with
 * structured EngineErrors. Invalid input never throws and never changes state. Only region
 * loading and game creation are asynchronous (they may fetch region data).
 */
import { DEFAULT_CATALOG, catalogById } from './catalog/default-catalog.ts';
import type { InfrastructureDefinition } from './catalog/types.ts';
import { engineError, fail, ok, type Result } from './core/errors.ts';
import { rngNext } from './core/rng.ts';
import * as actions from './game/actions.ts';
import { createEnvironment, isAvailable, simulate, type GameEnvironment } from './game/environment.ts';
import { pointInMultiPolygon, ringOverlapsMultiPolygon } from './geography/geometry.ts';
import type { ItemRegistry } from './infrastructure/item-model.ts';
import { ActionHistory, DEFAULT_HISTORY_LIMIT } from './history/history.ts';
import { evaluateObjectives, previewObjective, type ObjectivePreview, type ObjectiveProgress } from './objectives/evaluate.ts';
import { AUTOSAVE_SLOT, buildSaveFile, deleteSlot, listSlots, parseSave, readSlot, serializeSave, writeSlot, type DatasetMigration, type SaveFile, type SaveSettings, type SaveSlotInfo, type StorageAdapter } from './persistence/saves.ts';
import { bundledSites } from './scenarios/bundled-sites.ts';
import { DEFAULT_SCENARIOS } from './scenarios/default-scenarios.ts';
import type { ObjectiveDefinition, ScenarioDefinition } from './scenarios/types.ts';
import { generateCityReport, type CityReport } from './scoring/report.ts';
import { cellsNear } from './simulation/spatial.ts';
import { itemGeometry } from './simulation/metrics.ts';
import type { SimulationAssumptions, SimulationResult } from './simulation/types.ts';
import type { Bounds2, LonLat, LocalPoint } from './types/geometry.ts';
import type { Blueprint, BlueprintComponentRef, Difficulty, ExtensionZone, GameState, MetricId } from './types/game.ts';
import type { DatasetManifest, ManifestRegion, RegionFile } from './types/region.ts';
import { calculateBlueprintStats, createWorkshopCatalog, type WorkshopCatalog } from './workshop/blueprint.ts';
import { DEFAULT_WORKSHOP_BASES, DEFAULT_WORKSHOP_COMPONENTS } from './workshop/default-components.ts';
import * as workshopOps from './workshop/operations.ts';
import type { BlueprintIssue, BlueprintStats, WorkshopBaseDefinition, WorkshopComponentDefinition } from './workshop/types.ts';
import { buildRegionContext, RegionDataError, type MappedFeature, type RegionContext } from './world/region-context.ts';
import type { RegionSource } from './world/region-source.ts';
import { floodHotspots } from './simulation/spatial.ts';
import type { InterventionZone, ProposedRoad, RegionSites } from './world/sites.ts';

export const ENGINE_VERSION = '1.0.0';

// ---------------------------------------------------------------------------------------
// Public request / response types
// ---------------------------------------------------------------------------------------

export type GameConfig =
  | { readonly mode: 'scenario'; readonly scenarioId: string; readonly difficulty?: Difficulty; readonly seed?: number }
  | {
      readonly mode: 'sandbox';
      readonly regionId: string;
      readonly difficulty?: Difficulty;
      readonly unlimitedBudget?: boolean;
      /** Ignored when unlimitedBudget is true. Default 30 000 PC. */
      readonly startingBudget?: number;
      readonly seed?: number;
    };

export interface PlacementRequestInput {
  /** Catalog definition id (omit when placing a blueprint). */
  readonly definitionId?: string;
  /** Saved blueprint id (workshop creations). */
  readonly blueprintId?: string;
  readonly position?: LocalPoint;
  readonly rotationDeg?: number;
  readonly targetFeatureId?: string;
  readonly proposedRoadId?: string;
}

export interface ActionResponse {
  readonly state: GameState;
  readonly metrics: Readonly<Record<MetricId, number>>;
  readonly infrastructureId: string | null;
  /** PC spent (positive) or refunded (negative). */
  readonly cost: number;
}

export interface PlacementPreview {
  readonly valid: true;
  readonly footprint: readonly number[] | null;
  readonly rotationDeg: number;
  readonly zoneId: string | null;
  readonly targetFeatureId: string | null;
  readonly quantity: number;
  readonly constructionCost: number;
  readonly maintenancePerTurn: number;
  readonly affordable: boolean;
  /** Predicted change of each metric if built now (simulated). */
  readonly predictedMetricChange: Readonly<Partial<Record<MetricId, number>>>;
  readonly inExtensionZone: boolean;
}

export interface CatalogEntry {
  readonly definition: InfrastructureDefinition;
  /** Allowed in the current scenario. */
  readonly availableInScenario: boolean;
  /** Number of eligible sites/targets in the current region (zones, roads, roofs, facilities, links). */
  readonly eligibleTargets: number;
  readonly unavailableReason: string | null;
}

/** A scenario as listed by `getAvailableScenarios()`. Every value is a hypothetical gameplay assumption. */
export interface ScenarioSummary {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly regionId: string;
  readonly focusMetrics: readonly MetricId[];
  readonly assumptions: SimulationAssumptions;
  readonly assumptionNotes: readonly string[];
  readonly startingBudget: ScenarioDefinition['startingBudget'];
  /** Planning credits per turn before the satisfaction and difficulty adjustments. */
  readonly incomePerTurn: number;
  readonly maxTurns: ScenarioDefinition['maxTurns'];
  readonly challenges: readonly string[];
  readonly workshopEnabled: boolean;
  /** Objectives with targets, units and labels resolved for each difficulty. */
  readonly objectives: readonly ObjectivePreview[];
}

export interface RegionSummary {
  readonly regionId: string;
  readonly name: string;
  readonly description: string;
  readonly intendedScenario: string;
  readonly sizeM: number;
  readonly lonLatBounds: ManifestRegion['lonLatBounds'];
  readonly bytes: number;
  readonly gzipBytes: number;
  readonly stats: ManifestRegion['stats'];
  readonly knownGaps: readonly string[];
  readonly loaded: boolean;
}

export interface MapAttribution {
  readonly text: string;
  readonly url: string;
  readonly license: string;
  readonly licenseUrl: string;
  readonly source: string;
  readonly mapDataDate: string | null;
  readonly datasetVersion: string;
}

/** Everything the 3D frontend needs to render a region. */
export interface RegionRenderData {
  readonly region: RegionFile;
  readonly zones: readonly InterventionZone[];
  readonly proposedRoads: readonly ProposedRoad[];
  readonly floodHotspots: readonly { readonly id: string; readonly x: number; readonly z: number; readonly radiusM: number; readonly provenance: 'simulated' }[];
  readonly camera: { readonly bounds: Bounds2; readonly target: LocalPoint; readonly suggestedDistanceM: number; readonly northDirection: 'negative-z' };
  readonly attribution: MapAttribution;
  readonly coordinateSystem: { readonly units: 'metres'; readonly axes: 'x=east, y=up, z=south (north is -z)'; readonly crs: RegionFile['crs'] };
}

export interface EditableZones {
  readonly zones: readonly InterventionZone[];
  readonly extensionZones: readonly ExtensionZone[];
  readonly proposedRoads: readonly (ProposedRoad & { readonly built: boolean })[];
  readonly restricted: RegionSites['restricted'];
}

export interface ChangeSet {
  /** Mapped features with player retrofits (original geometry is unchanged). */
  readonly modifiedFeatures: readonly { readonly featureId: string; readonly kind: string; readonly infrastructureIds: readonly string[] }[];
  /** New game assets with geometry for rendering. */
  readonly newAssets: readonly {
    readonly id: string;
    readonly assetId: string;
    readonly name: string;
    readonly origin: 'catalog' | 'blueprint';
    readonly mode: string;
    readonly position: LocalPoint | null;
    readonly rotationDeg: number;
    readonly footprint: readonly number[] | null;
    readonly line: readonly number[] | null;
    readonly fictionalLocation: boolean;
  }[];
  /** Simulation cells touched by new assets (footprints, lines and retrofitted features). */
  readonly changedCells: readonly number[];
}

export interface BlueprintDraftInput {
  readonly name: string;
  readonly baseId: string;
  readonly components: readonly BlueprintComponentRef[];
}

export interface EngineOptions {
  readonly regionSource: RegionSource;
  readonly catalog?: readonly InfrastructureDefinition[];
  readonly workshopBases?: readonly WorkshopBaseDefinition[];
  readonly workshopComponents?: readonly WorkshopComponentDefinition[];
  readonly scenarios?: readonly ScenarioDefinition[];
  /** Curated sites per region (defaults to the bundled ones). */
  readonly sites?: ReadonlyMap<string, RegionSites>;
  readonly storage?: StorageAdapter;
  /** 'turn' (default) autosaves after each turn; 'action' after every change; 'off' never. */
  readonly autosave?: 'turn' | 'action' | 'off';
  readonly historyLimit?: number;
  /** Milliseconds since the epoch (injectable for deterministic tests). */
  readonly clock?: () => number;
  readonly datasetMigrations?: readonly DatasetMigration[];
  /** Number of loaded regions kept in memory (default 1: lazy, one region at a time). */
  readonly regionCacheSize?: number;
}

type Listener = (state: GameState | null) => void;

interface ActiveGame {
  env: GameEnvironment;
  state: GameState;
  settings: SaveSettings;
  config: GameConfig;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class CivisEngine {
  private readonly source: RegionSource;
  private readonly registry: ItemRegistry;
  private readonly catalogList: readonly InfrastructureDefinition[];
  private readonly workshop: WorkshopCatalog;
  private readonly scenarios: readonly ScenarioDefinition[];
  private readonly sites: ReadonlyMap<string, RegionSites>;
  private readonly storage: StorageAdapter | null;
  private readonly autosaveMode: 'turn' | 'action' | 'off';
  private readonly clock: () => number;
  private readonly datasetMigrations: readonly DatasetMigration[];
  private readonly regionCacheSize: number;
  private readonly history: ActionHistory;
  private manifest: DatasetManifest | null = null;
  private readonly contexts = new Map<string, RegionContext>();
  private game: ActiveGame | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(options: EngineOptions) {
    this.source = options.regionSource;
    this.catalogList = options.catalog ?? DEFAULT_CATALOG;
    this.registry = { catalog: catalogById(this.catalogList) };
    this.workshop = createWorkshopCatalog(options.workshopBases ?? DEFAULT_WORKSHOP_BASES, options.workshopComponents ?? DEFAULT_WORKSHOP_COMPONENTS);
    this.scenarios = options.scenarios ?? DEFAULT_SCENARIOS;
    this.sites = options.sites ?? bundledSites();
    this.storage = options.storage ?? null;
    this.autosaveMode = options.autosave ?? 'turn';
    this.clock = options.clock ?? (() => Date.now());
    this.datasetMigrations = options.datasetMigrations ?? [];
    this.regionCacheSize = Math.max(1, options.regionCacheSize ?? 1);
    this.history = new ActionHistory(options.historyLimit ?? DEFAULT_HISTORY_LIMIT);
  }

  // ===================================================================================
  // Regions and geography
  // ===================================================================================

  /** Loads (once) and returns the dataset manifest. */
  async loadManifest(): Promise<Result<DatasetManifest>> {
    if (this.manifest) return ok(this.manifest);
    try {
      this.manifest = await this.source.loadManifest();
      return ok(this.manifest);
    } catch (e) {
      return fail(engineError('REGION_DATA_INVALID', `Could not load the map manifest: ${e instanceof Error ? e.message : String(e)}`));
    }
  }

  /** Regions in the bundled dataset (requires loadManifest() or a prior loadRegion()). */
  getAvailableRegions(): Result<RegionSummary[]> {
    if (!this.manifest) return fail(engineError('REGION_NOT_LOADED', 'Call loadManifest() first.'));
    return ok(this.manifest.regions.map((r) => ({
      regionId: r.regionId,
      name: r.name,
      description: r.description,
      intendedScenario: r.intendedScenario,
      sizeM: r.sizeM,
      lonLatBounds: r.lonLatBounds,
      bytes: r.bytes,
      gzipBytes: r.gzipBytes,
      stats: r.stats,
      knownGaps: r.knownGaps,
      loaded: this.contexts.has(r.regionId),
    })));
  }

  /** Loads and validates a region (lazy; keeps at most `regionCacheSize` regions in memory). */
  async loadRegion(regionId: string): Promise<Result<RegionSummary>> {
    const m = await this.loadManifest();
    if (!m.ok) return m;
    const entry = m.value.regions.find((r) => r.regionId === regionId);
    if (!entry) return fail(engineError('UNKNOWN_REGION', `Unknown region "${String(regionId)}".`, { field: 'regionId' }));
    if (!this.contexts.has(regionId)) {
      if (!this.sites.has(regionId)) return fail(engineError('REGION_DATA_INVALID', `No intervention sites are defined for ${regionId}.`));
      let file: RegionFile;
      try {
        file = await this.source.loadRegionFile(entry);
      } catch (e) {
        return fail(engineError('REGION_DATA_INVALID', `Could not load region ${regionId}: ${e instanceof Error ? e.message : String(e)}`));
      }
      try {
        const ctx = buildRegionContext(m.value, file, this.clock);
        const sites = this.sites.get(regionId) as RegionSites;
        if (sites.datasetVersion !== m.value.datasetVersion) return fail(engineError('REGION_DATA_INVALID', `Sites for ${regionId} were made for ${sites.datasetVersion}.`));
        this.contexts.set(regionId, ctx);
      } catch (e) {
        if (e instanceof RegionDataError) return fail(engineError('REGION_DATA_INVALID', e.message, { details: { issues: e.issues.length } }));
        throw e;
      }
      this.evictRegions(regionId);
    }
    const summary = this.getAvailableRegions();
    if (!summary.ok) return summary;
    return ok(summary.value.find((r) => r.regionId === regionId) as RegionSummary);
  }

  private evictRegions(keep: string): void {
    const active = this.game?.env.ctx.region.regionId;
    for (const id of [...this.contexts.keys()]) {
      if (this.contexts.size <= this.regionCacheSize) break;
      if (id !== keep && id !== active) this.contexts.delete(id);
    }
  }

  private context(regionId?: string): Result<RegionContext> {
    const id = regionId ?? this.game?.env.ctx.region.regionId;
    if (!id) return fail(engineError('REGION_NOT_LOADED', 'No region is loaded.'));
    const ctx = this.contexts.get(id);
    return ctx ? ok(ctx) : fail(engineError('REGION_NOT_LOADED', `Region ${id} is not loaded; call loadRegion("${id}").`));
  }

  /** Manifest entry, CRS, bounds, statistics and known data gaps of a loaded region (default: the active one). */
  getRegionMetadata(regionId?: string): Result<{ entry: ManifestRegion; crs: RegionFile['crs']; bounds: RegionFile['bounds']; contentBounds: Bounds2; stats: RegionFile['stats']; knownGaps: readonly string[] }> {
    const c = this.context(regionId);
    if (!c.ok) return c;
    const r = c.value.region;
    return ok({ entry: c.value.entry, crs: r.crs, bounds: r.bounds, contentBounds: r.contentBounds, stats: r.stats, knownGaps: c.value.entry.knownGaps });
  }

  /** Full render data for the 3D frontend: mapped geometry plus the fictional overlays. */
  getRegionGeometry(regionId?: string): Result<RegionRenderData> {
    const c = this.context(regionId);
    if (!c.ok) return c;
    const ctx = c.value;
    const sites = this.sites.get(ctx.region.regionId) as RegionSites;
    const scenario = this.scenarios.find((s) => s.regionId === ctx.region.regionId);
    const hs = floodHotspots(ctx, (this.game?.env.ctx === ctx ? this.game.env.assumptions : scenario?.assumptions)?.floodHotspots ?? 3);
    const b = ctx.region.bounds.local;
    const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    return ok({
      region: ctx.region,
      zones: sites.zones,
      proposedRoads: sites.proposedRoads,
      floodHotspots: hs.map((h) => ({ id: h.id, x: h.x, z: h.z, radiusM: h.radiusM, provenance: 'simulated' as const })),
      camera: { bounds: b, target: { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }, suggestedDistanceM: Math.round(size * 0.9), northDirection: 'negative-z' },
      attribution: this.attributionFor(ctx),
      coordinateSystem: { units: 'metres', axes: 'x=east, y=up, z=south (north is -z)', crs: ctx.region.crs },
    });
  }

  private attributionFor(ctx: RegionContext): MapAttribution {
    const m = ctx.manifest;
    return { text: m.license.attribution, url: m.license.attributionUrl, license: m.license.name, licenseUrl: m.license.url, source: m.source.name, mapDataDate: m.source.osmDataTimestamp, datasetVersion: m.datasetVersion };
  }

  /** Attribution and licence of the map data; must be shown on every screen that shows the map. */
  getMapAttribution(): Result<MapAttribution> {
    if (!this.manifest) return fail(engineError('REGION_NOT_LOADED', 'Call loadManifest() first.'));
    const m = this.manifest;
    return ok({ text: m.license.attribution, url: m.license.attributionUrl, license: m.license.name, licenseUrl: m.license.url, source: m.source.name, mapDataDate: m.source.osmDataTimestamp, datasetVersion: m.datasetVersion });
  }

  /** WGS84 [lon, lat] → local metres of the current (or given) region. */
  toLocalCoordinates(lonLat: LonLat, regionId?: string): Result<LocalPoint> {
    const c = this.context(regionId);
    if (!c.ok) return c;
    try {
      return ok(c.value.projection.toLocal(lonLat));
    } catch (e) {
      return fail(engineError('INVALID_INPUT', e instanceof Error ? e.message : String(e), { field: 'lonLat' }));
    }
  }

  /** Local metres → WGS84 [lon, lat]. */
  toGeographicCoordinates(point: LocalPoint, regionId?: string): Result<LonLat> {
    const c = this.context(regionId);
    if (!c.ok) return c;
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return fail(engineError('INVALID_INPUT', 'point must have finite x and z.', { field: 'point' }));
    try {
      return ok(c.value.projection.toGeographic(point));
    } catch (e) {
      return fail(engineError('INVALID_INPUT', e instanceof Error ? e.message : String(e), { field: 'point' }));
    }
  }

  /** Mapped features whose bounding boxes intersect `bounds` (optionally of given kinds). */
  queryFeatures(bounds: Bounds2, kinds?: readonly MappedFeature['kind'][], regionId?: string): Result<MappedFeature[]> {
    const c = this.context(regionId);
    if (!c.ok) return c;
    if (!bounds || ![bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ].every(Number.isFinite) || bounds.minX > bounds.maxX || bounds.minZ > bounds.maxZ) {
      return fail(engineError('INVALID_INPUT', 'bounds must be {minX, minZ, maxX, maxZ} with min ≤ max.', { field: 'bounds' }));
    }
    const ctx = c.value;
    const want = (k: MappedFeature['kind']) => !kinds || kinds.length === 0 || kinds.includes(k);
    const out: MappedFeature[] = [];
    const seen = new Set<string>();
    const push = (f: MappedFeature) => {
      if (!seen.has(f.id) && want(f.kind)) {
        seen.add(f.id);
        out.push(f);
      }
    };
    for (const f of ctx.buildingIndex.query(bounds)) push(f);
    for (const f of ctx.roadIndex.query(bounds)) push(f);
    for (const f of ctx.areaIndex.query(bounds)) push(f);
    for (const f of ctx.poiIndex.query(bounds)) push(f);
    for (const f of [...ctx.region.waterways, ...ctx.region.railways]) {
      if (f.bbox.maxX >= bounds.minX && f.bbox.minX <= bounds.maxX && f.bbox.maxZ >= bounds.minZ && f.bbox.minZ <= bounds.maxZ) push(f);
    }
    return ok(out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
  }

  /** Mapped feature at a point (buildings first), for picking. */
  featureAt(point: LocalPoint): Result<MappedFeature | null> {
    const c = this.context();
    if (!c.ok) return c;
    const box = { minX: point.x, minZ: point.z, maxX: point.x, maxZ: point.z };
    const b = c.value.buildingIndex.query(box).find((f) => pointInMultiPolygon(point.x, point.z, f.polygons));
    return ok(b ?? null);
  }

  /**
   * The scenarios with their hypothetical assumptions, budgets, income, turn limits and
   * objectives (resolved for every difficulty), so a selection screen can show them before a game
   * starts. Objective labels are the same ones `getObjectiveProgress()` reports in-game. Each call
   * returns fresh copies.
   */
  getAvailableScenarios(): ScenarioSummary[] {
    return this.scenarios.map((s) => ({
      id: s.id,
      name: s.name,
      tagline: s.tagline,
      description: s.description,
      regionId: s.regionId,
      focusMetrics: [...s.focusMetrics],
      assumptions: { ...s.assumptions },
      assumptionNotes: [...s.assumptionNotes],
      startingBudget: { ...s.startingBudget },
      incomePerTurn: s.incomePerTurn,
      maxTurns: { ...s.maxTurns },
      challenges: [...s.challenges],
      workshopEnabled: s.workshopEnabled,
      objectives: s.objectives.map(previewObjective),
    }));
  }

  // ===================================================================================
  // Games
  // ===================================================================================

  /** Starts a new scenario or sandbox game (loads the region if needed). Clears undo history. */
  async createGame(config: GameConfig): Promise<Result<GameState>> {
    if (!config || (config.mode !== 'scenario' && config.mode !== 'sandbox')) return fail(engineError('INVALID_INPUT', 'config.mode must be "scenario" or "sandbox".', { field: 'mode' }));
    const difficulty = config.difficulty ?? 'standard';
    if (!['beginner', 'standard', 'expert'].includes(difficulty)) return fail(engineError('INVALID_INPUT', 'difficulty must be beginner, standard or expert.', { field: 'difficulty' }));
    let scenario: ScenarioDefinition | null = null;
    let regionId: string;
    if (config.mode === 'scenario') {
      scenario = this.scenarios.find((s) => s.id === config.scenarioId) ?? null;
      if (!scenario) return fail(engineError('UNKNOWN_SCENARIO', `Unknown scenario "${String(config.scenarioId)}".`, { field: 'scenarioId' }));
      regionId = scenario.regionId;
    } else {
      regionId = config.regionId;
    }
    const loaded = await this.loadRegion(regionId);
    if (!loaded.ok) return loaded;
    const ctx = this.contexts.get(regionId) as RegionContext;
    if (scenario && scenario.datasetVersion !== ctx.region.datasetVersion) {
      return fail(engineError('SCENARIO_REGION_MISMATCH', `Scenario ${scenario.id} was balanced for ${scenario.datasetVersion}, but the map is ${ctx.region.datasetVersion}.`));
    }
    let unlimited = false;
    let startingBudget: number;
    if (config.mode === 'sandbox') {
      unlimited = config.unlimitedBudget ?? false;
      startingBudget = config.startingBudget ?? 30000;
      if (!Number.isFinite(startingBudget) || startingBudget < 0 || startingBudget > 1e9) return fail(engineError('INVALID_INPUT', 'startingBudget must be between 0 and 1 000 000 000.', { field: 'startingBudget' }));
    } else {
      startingBudget = (scenario as ScenarioDefinition).startingBudget[difficulty];
    }
    const seed = config.seed !== undefined && Number.isFinite(config.seed) ? Math.trunc(config.seed) >>> 0 : hashSeed(`${config.mode}:${scenario?.id ?? regionId}:${difficulty}`);
    const env = this.environmentFor(ctx, scenario, difficulty);
    const state = actions.newGameState(env, {
      mode: config.mode,
      seed,
      startingBudget,
      unlimitedBudget: unlimited,
      maxTurns: scenario ? scenario.maxTurns[difficulty] : null,
    });
    const settings: SaveSettings = { mode: config.mode, scenarioId: scenario?.id ?? null, regionId, difficulty, unlimitedBudget: unlimited };
    this.game = { env, state, settings, config };
    this.history.clear();
    this.evictRegions(regionId);
    this.emit();
    return ok(state);
  }

  private environmentFor(ctx: RegionContext, scenario: ScenarioDefinition | null, difficulty: Difficulty): GameEnvironment {
    const assumptions = scenario?.assumptions ?? (this.scenarios.find((s) => s.regionId === ctx.region.regionId) ?? this.scenarios[0])?.assumptions;
    if (!assumptions) throw new Error('No scenario assumptions are configured for sandbox mode');
    return createEnvironment({ ctx, sites: this.sites.get(ctx.region.regionId) as RegionSites, registry: this.registry, workshop: this.workshop, scenario, assumptions, difficulty });
  }

  /** The current immutable game state (NO_ACTIVE_GAME before createGame or loadGame). */
  getGameState(): Result<GameState> {
    return this.game ? ok(this.game.state) : fail(engineError('NO_ACTIVE_GAME', 'No game in progress.'));
  }

  /** Subscribes to state changes (returns an unsubscribe function). */
  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const s = this.game?.state ?? null;
    for (const l of this.listeners) l(s);
  }

  private requireGame(): Result<ActiveGame> {
    return this.game ? ok(this.game) : fail(engineError('NO_ACTIVE_GAME', 'No game in progress; call createGame() or loadGame().'));
  }

  /** Commits a successful transition: history, autosave and listeners. */
  private commit(next: GameState, label: string, kind: 'action' | 'turn'): void {
    const g = this.game as ActiveGame;
    this.history.record(g.state, label);
    g.state = next;
    if (this.storage && (this.autosaveMode === 'action' || (this.autosaveMode === 'turn' && kind === 'turn'))) this.saveGame(AUTOSAVE_SLOT, 'Autosave');
    this.emit();
  }

  private respond(outcome: actions.ActionOutcome, label: string, kind: 'action' | 'turn' = 'action'): Result<ActionResponse> {
    this.commit(outcome.state, label, kind);
    const g = this.game as ActiveGame;
    return ok({ state: g.state, metrics: simulate(g.env, g.state).metrics, infrastructureId: outcome.infrastructureId, cost: outcome.cost });
  }

  // ===================================================================================
  // Catalog, zones and placement
  // ===================================================================================

  /** All catalog definitions with availability in the current game and region. */
  getInfrastructureCatalog(): CatalogEntry[] {
    const g = this.game;
    return this.catalogList.map((definition) => {
      if (!g) return { definition, availableInScenario: true, eligibleTargets: 0, unavailableReason: null };
      const availableInScenario = isAvailable(g.env, definition);
      const eligibleTargets = this.countEligibleTargets(g.env, definition);
      const unavailableReason = !availableInScenario ? 'Not part of this scenario.' : eligibleTargets === 0 ? 'No eligible location in this map extract.' : null;
      return { definition, availableInScenario, eligibleTargets, unavailableReason };
    });
  }

  private countEligibleTargets(env: GameEnvironment, def: InfrastructureDefinition): number {
    const p = def.placement;
    const r = env.ctx.region;
    switch (p.mode) {
      case 'site':
        return env.sites.zones.filter((z) => p.zoneKinds.length === 0 || p.zoneKinds.some((k) => z.kinds.includes(k))).length + (this.game?.state.extensionZones.length ?? 0);
      case 'roadside':
      case 'road-retrofit':
        return r.roads.filter((x) => !x.tunnel && !x.bridge && p.roadClasses.includes(x.roadClass)).length;
      case 'building-retrofit':
        return r.buildings.filter((b) => !p.building || (b.areaM2 >= p.building.minAreaM2 && b.areaM2 <= p.building.maxAreaM2 && (p.building.types.length === 0 || p.building.types.includes(b.buildingType)))).length;
      case 'facility-retrofit':
        return r.pois.filter((x) => p.facilityCategories.includes(x.category)).length;
      case 'proposed-road':
        return env.sites.proposedRoads.length;
    }
  }

  /** Curated fictional zones, sandbox extensions and proposed links. */
  getEditableZones(): Result<EditableZones> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const { env, state } = g.value;
    return ok({
      zones: env.sites.zones,
      extensionZones: state.extensionZones,
      proposedRoads: env.sites.proposedRoads.map((l) => ({ ...l, built: state.infrastructure.some((i) => i.placement.proposedRoadId === l.id) })),
      restricted: env.sites.restricted,
    });
  }

  /** Checks a placement without changing anything, with cost and predicted metric change. */
  validatePlacement(request: PlacementRequestInput): Result<PlacementPreview> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!request || typeof request !== 'object') return fail(engineError('INVALID_INPUT', 'request must be an object.'));
    const { env, state } = g.value;
    const preview = actions.previewPlacement(env, state, request);
    if (!preview.ok) return preview;
    // Predict the impact by simulating the hypothetical state (budget permitting or not).
    const hypothetical = actions.placeInfrastructure(env, { ...state, budget: { ...state.budget, unlimited: true } }, request);
    const before = simulate(env, state).metrics;
    const change: Partial<Record<MetricId, number>> = {};
    if (hypothetical.ok) {
      const after = simulate(env, hypothetical.value.state).metrics;
      for (const m of Object.keys(before) as MetricId[]) {
        const d = Math.round((after[m] - before[m]) * 10) / 10;
        if (d !== 0) change[m] = d;
      }
    }
    const v = preview.value;
    return ok({ valid: true, footprint: v.footprint, rotationDeg: v.placement.rotationDeg, zoneId: v.placement.zoneId, targetFeatureId: v.placement.targetFeatureId, quantity: v.quantity, constructionCost: v.constructionCost, maintenancePerTurn: v.maintenancePerTurn, affordable: v.affordable, predictedMetricChange: change, inExtensionZone: v.inExtensionZone });
  }

  /** Builds a catalog item (site, roadside or proposed road) or a blueprint. */
  placeInfrastructure(request: PlacementRequestInput): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!request || typeof request !== 'object') return fail(engineError('INVALID_INPUT', 'request must be an object.'));
    const r = actions.placeInfrastructure(g.value.env, g.value.state, request);
    return r.ok ? this.respond(r.value, 'Build') : r;
  }

  /** Applies a retrofit to a mapped road, roof or facility (targetFeatureId required). */
  retrofitInfrastructure(request: { definitionId: string; targetFeatureId: string }): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const def = this.registry.catalog.get(request?.definitionId);
    if (def && !['road-retrofit', 'building-retrofit', 'facility-retrofit'].includes(def.placement.mode)) {
      return fail(engineError('INVALID_OPERATION', `${def.name} is not a retrofit; use placeInfrastructure.`, { field: 'definitionId' }));
    }
    return this.placeInfrastructure({ definitionId: request.definitionId, targetFeatureId: request.targetFeatureId });
  }

  /** Places a saved workshop blueprint. */
  placeBlueprint(request: { blueprintId: string; position: LocalPoint; rotationDeg?: number }): Result<ActionResponse> {
    if (!request || typeof request.blueprintId !== 'string') return fail(engineError('INVALID_INPUT', 'blueprintId is required.', { field: 'blueprintId' }));
    return this.placeInfrastructure({ blueprintId: request.blueprintId, position: request.position, ...(request.rotationDeg !== undefined ? { rotationDeg: request.rotationDeg } : {}) });
  }

  /** Removes an item: a full refund in its build turn, otherwise a demolition fee and no refund. */
  removeInfrastructure(id: string): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = actions.removeInfrastructure(g.value.env, g.value.state, id);
    return r.ok ? this.respond(r.value, 'Remove') : r;
  }

  /** Moves a site or roadside item: free in its build turn, otherwise a relocation fee. Retrofits cannot move. */
  moveInfrastructure(request: { id: string; position: LocalPoint; rotationDeg?: number }): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!request || typeof request !== 'object') return fail(engineError('INVALID_INPUT', 'request must be an object.'));
    const r = actions.moveInfrastructure(g.value.env, g.value.state, request);
    return r.ok ? this.respond(r.value, 'Move') : r;
  }

  /** Rotates a built structure in place (same fee rules as moving; roadside items stay aligned to their road). */
  rotateInfrastructure(request: { id: string; rotationDeg: number }): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!request || typeof request !== 'object') return fail(engineError('INVALID_INPUT', 'request must be an object.'));
    const r = actions.rotateInfrastructure(g.value.env, g.value.state, request);
    return r.ok ? this.respond(r.value, 'Rotate') : r;
  }

  /** Installs one of the item's listed upgrades (once per item). */
  upgradeInfrastructure(request: { id: string; upgradeId: string }): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!request || typeof request !== 'object') return fail(engineError('INVALID_INPUT', 'request must be an object.'));
    const r = actions.upgradeInfrastructure(g.value.env, g.value.state, request);
    return r.ok ? this.respond(r.value, 'Upgrade') : r;
  }

  /** Sandbox: adds a clearly fictional build area beside the mapped square. */
  addExtensionZone(request: { side: ExtensionZone['side']; depthM: number }): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = actions.addExtensionZone(g.value.env, g.value.state, request?.side, request?.depthM);
    return r.ok ? this.respond(r.value, 'Add extension') : r;
  }

  /** Sandbox: removes an empty extension zone. */
  removeExtensionZone(id: string): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = actions.removeExtensionZone(g.value.env, g.value.state, id);
    return r.ok ? this.respond(r.value, 'Remove extension') : r;
  }

  /**
   * Resets the city to the original mapped baseline (same game settings and seed). Workshop
   * blueprints are kept. The reset itself can be undone.
   */
  resetCity(): Result<ActionResponse> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const { env, state, config } = g.value;
    const fresh = actions.newGameState(env, {
      mode: state.mode,
      seed: state.seed,
      startingBudget: config.mode === 'sandbox' ? (config.startingBudget ?? 30000) : (env.scenario as ScenarioDefinition).startingBudget[env.difficulty],
      unlimitedBudget: state.budget.unlimited,
      maxTurns: state.maxTurns,
      blueprints: state.blueprints,
    });
    return this.respond({ state: fresh, infrastructureId: null, cost: 0 }, 'Reset city');
  }

  /** Which mapped features were retrofitted, which assets are new, and which cells changed. */
  getChangeSet(): Result<ChangeSet> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const { env, state } = g.value;
    const modified = new Map<string, { featureId: string; kind: string; infrastructureIds: string[] }>();
    const cells = new Set<number>();
    const newAssets: ChangeSet['newAssets'][number][] = [];
    for (const item of state.infrastructure) {
      const geo = itemGeometry(item, env.ctx, env.sites);
      const p = item.placement;
      if (p.targetFeatureId && p.mode !== 'roadside') {
        const f = env.ctx.features.get(p.targetFeatureId);
        const m = modified.get(p.targetFeatureId) ?? { featureId: p.targetFeatureId, kind: f?.kind ?? 'unknown', infrastructureIds: [] };
        m.infrastructureIds.push(item.id);
        modified.set(p.targetFeatureId, m);
      }
      const touched = item.footprint ? cellsNear(env.ctx.grid, geo.anchor, null, Math.hypot(...footprintHalfExtent(item.footprint))) : geo.line ? cellsNear(env.ctx.grid, geo.anchor, geo.line, 15) : cellsNear(env.ctx.grid, geo.anchor, null, 15);
      for (const c of touched) cells.add(c);
      newAssets.push({ id: item.id, assetId: item.assetId, name: item.name, origin: item.origin, mode: p.mode, position: p.position, rotationDeg: p.rotationDeg, footprint: item.footprint, line: p.mode === 'proposed-road' || p.mode === 'road-retrofit' ? geo.line : null, fictionalLocation: p.mode === 'site' || p.mode === 'proposed-road' });
    }
    return ok({ modifiedFeatures: [...modified.values()], newAssets, changedCells: [...cells].sort((a, b) => a - b) });
  }

  // ===================================================================================
  // Workshop
  // ===================================================================================

  /** Workshop bases and components (works without an active game). */
  getWorkshopCatalog(): { bases: WorkshopBaseDefinition[]; components: WorkshopComponentDefinition[] } {
    return { bases: [...this.workshop.bases.values()], components: [...this.workshop.components.values()] };
  }

  /** Saved blueprints of the current game. */
  listBlueprints(): Result<readonly Blueprint[]> {
    const g = this.requireGame();
    return g.ok ? ok(g.value.state.blueprints) : g;
  }

  /** Validation report for a draft (works without an active game). */
  validateBlueprint(draft: BlueprintDraftInput): { valid: boolean; savable: boolean; issues: BlueprintIssue[] } {
    return workshopOps.validateBlueprintDraft(this.workshop, draft);
  }

  /** Cost, capacity, footprint, scores and effects of a draft (works without an active game). */
  calculateBlueprintStats(draft: Pick<BlueprintDraftInput, 'baseId' | 'components'>): BlueprintStats {
    return calculateBlueprintStats(this.workshop, draft?.baseId, Array.isArray(draft?.components) ? draft.components : []);
  }

  /** Saves a new blueprint (free; unfinished drafts are allowed but cannot be built). */
  createBlueprint(draft: BlueprintDraftInput): Result<{ state: GameState; blueprint: Blueprint }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = workshopOps.createBlueprint(g.value.state, this.workshop, draft);
    if (!r.ok) return r;
    this.commit(r.value.state, 'Create blueprint', 'action');
    return ok({ state: this.game!.state, blueprint: r.value.blueprint });
  }

  /** Saves edits to a blueprint (version + 1). Built instances keep their snapshot. */
  updateBlueprint(request: { id: string } & Partial<BlueprintDraftInput>): Result<{ state: GameState; blueprint: Blueprint }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!request || typeof request.id !== 'string') return fail(engineError('INVALID_INPUT', 'id is required.', { field: 'id' }));
    const { id, ...changes } = request;
    const r = workshopOps.updateBlueprint(g.value.state, this.workshop, id, changes);
    if (!r.ok) return r;
    this.commit(r.value.state, 'Edit blueprint', 'action');
    return ok({ state: this.game!.state, blueprint: r.value.blueprint });
  }

  /** Copies a blueprint under a new id and version 1. */
  duplicateBlueprint(id: string, name?: string): Result<{ state: GameState; blueprint: Blueprint }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = workshopOps.duplicateBlueprint(g.value.state, this.workshop, id, name);
    if (!r.ok) return r;
    this.commit(r.value.state, 'Duplicate blueprint', 'action');
    return ok({ state: this.game!.state, blueprint: r.value.blueprint });
  }

  /** Deletes a blueprint; infrastructure already built from it keeps its snapshot. */
  deleteBlueprint(id: string): Result<{ state: GameState }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = workshopOps.deleteBlueprint(g.value.state, id);
    if (!r.ok) return r;
    this.commit(r.value.state, 'Delete blueprint', 'action');
    return ok({ state: this.game!.state });
  }

  // ===================================================================================
  // Simulation, turns, objectives, report
  // ===================================================================================

  /** Current metrics with breakdowns, energy, maintenance, traffic and flood details. */
  calculateMetrics(): Result<SimulationResult> {
    const g = this.requireGame();
    return g.ok ? ok(simulate(g.value.env, g.value.state)) : g;
  }

  /** Ends the turn: income, maintenance, seeded events, metrics and objective check. */
  advanceTurn(): Result<{ state: GameState; report: actions.TurnReport; metrics: Readonly<Record<MetricId, number>> }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const r = actions.advanceTurn(g.value.env, g.value.state);
    if (!r.ok) return r;
    this.commit(r.value.state, `Turn ${r.value.report.turn}`, 'turn');
    return ok({ state: this.game!.state, report: r.value.report, metrics: simulate(this.game!.env, this.game!.state).metrics });
  }

  /** Objective definitions with targets resolved for the current difficulty. */
  getObjectives(): Result<Array<ObjectiveDefinition & { difficulty: Difficulty }>> {
    const g = this.requireGame();
    if (!g.ok) return g;
    return ok((g.value.env.scenario?.objectives ?? []).map((o) => ({ ...o, difficulty: g.value.env.difficulty })));
  }

  /** Progress of every scenario objective at the current difficulty (empty in sandbox). */
  getObjectiveProgress(): Result<ObjectiveProgress[]> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const { env, state } = g.value;
    return ok(evaluateObjectives(env.scenario, env.difficulty, state, simulate(env, state)));
  }

  /** Score, achievements, metric changes, finances, key decisions and a share card. */
  generateCityReport(): Result<CityReport> {
    const g = this.requireGame();
    return g.ok ? ok(generateCityReport(g.value.env, g.value.state)) : g;
  }

  /** Peek at the RNG without advancing it (useful for deterministic UI previews/tests). */
  nextRandom(): Result<number> {
    const g = this.requireGame();
    return g.ok ? ok(rngNext(g.value.state.rngState).value) : g;
  }

  // ===================================================================================
  // Undo / redo
  // ===================================================================================

  /** Restores the state before the last committed change or turn (budget, RNG and metrics included). */
  undo(): Result<{ state: GameState; undone: string }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const entry = this.history.undo(g.value.state);
    if (!entry) return fail(engineError('NOTHING_TO_UNDO', 'Nothing to undo.'));
    g.value.state = entry.state;
    this.emit();
    return ok({ state: entry.state, undone: entry.label });
  }

  /** Re-applies the last undone change. */
  redo(): Result<{ state: GameState; redone: string }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    const entry = this.history.redo(g.value.state);
    if (!entry) return fail(engineError('NOTHING_TO_REDO', 'Nothing to redo.'));
    g.value.state = entry.state;
    this.emit();
    return ok({ state: g.value.state, redone: entry.label });
  }

  /** Undo/redo availability and labels for the UI. */
  getHistoryStatus(): { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null; sizes: { undo: number; redo: number }; limit: number } {
    return { canUndo: this.history.canUndo, canRedo: this.history.canRedo, undoLabel: this.history.undoLabel, redoLabel: this.history.redoLabel, sizes: this.history.sizes, limit: this.history.limit };
  }

  // ===================================================================================
  // Persistence
  // ===================================================================================

  private saveFileFor(g: ActiveGame, label: string): SaveFile {
    return buildSaveFile(g.state, g.settings, { engineVersion: ENGINE_VERSION, savedAt: new Date(this.clock()).toISOString(), label });
  }

  /** Saves the current game to a slot (default "manual"). */
  saveGame(slot = 'manual', label = ''): Result<{ slot: string; bytes: number }> {
    const g = this.requireGame();
    if (!g.ok) return g;
    if (!this.storage) return fail(engineError('STORAGE_ERROR', 'No storage adapter is configured.'));
    const w = writeSlot(this.storage, slot, this.saveFileFor(g.value, label || slot));
    return w.ok ? ok({ slot, bytes: w.value.bytes }) : w;
  }

  /** Save slots in storage; corrupted slots are listed as unreadable. */
  listSaves(): Result<SaveSlotInfo[]> {
    if (!this.storage) return fail(engineError('STORAGE_ERROR', 'No storage adapter is configured.'));
    if (!this.manifest) return fail(engineError('REGION_NOT_LOADED', 'Call loadManifest() first.'));
    return ok(listSlots(this.storage, { datasetVersion: this.manifest.datasetVersion, datasetMigrations: this.datasetMigrations }));
  }

  /** Deletes a save slot. */
  deleteSave(slot: string): Result<true> {
    if (!this.storage) return fail(engineError('STORAGE_ERROR', 'No storage adapter is configured.'));
    return deleteSlot(this.storage, slot);
  }

  /** Loads a saved game from a slot (validates format, version and map version). */
  async loadGame(slot = 'manual'): Promise<Result<GameState>> {
    if (!this.storage) return fail(engineError('STORAGE_ERROR', 'No storage adapter is configured.'));
    const m = await this.loadManifest();
    if (!m.ok) return m;
    const save = readSlot(this.storage, slot, { datasetVersion: m.value.datasetVersion, datasetMigrations: this.datasetMigrations });
    return save.ok ? this.restore(save.value) : save;
  }

  /** The current game as a JSON string (for download / sharing). */
  exportGame(label = 'export'): Result<string> {
    const g = this.requireGame();
    if (!g.ok) return g;
    return serializeSave(this.saveFileFor(g.value, label));
  }

  /** Imports a game from exported JSON (same validation as loading). */
  async importGame(json: string): Promise<Result<GameState>> {
    const m = await this.loadManifest();
    if (!m.ok) return m;
    const save = parseSave(json, { datasetVersion: m.value.datasetVersion, datasetMigrations: this.datasetMigrations });
    return save.ok ? this.restore(save.value) : save;
  }

  private async restore(save: SaveFile): Promise<Result<GameState>> {
    const s = save.settings;
    let scenario: ScenarioDefinition | null = null;
    if (s.mode === 'scenario') {
      scenario = this.scenarios.find((x) => x.id === s.scenarioId) ?? null;
      if (!scenario) return fail(engineError('UNKNOWN_SCENARIO', `The save uses unknown scenario "${String(s.scenarioId)}".`));
      if (scenario.regionId !== s.regionId) return fail(engineError('SCENARIO_REGION_MISMATCH', 'The save does not match its scenario region.'));
    }
    const loaded = await this.loadRegion(s.regionId);
    if (!loaded.ok) return loaded;
    const ctx = this.contexts.get(s.regionId) as RegionContext;
    // Referential checks against the loaded map and catalogs.
    for (const item of save.state.infrastructure) {
      if (item.origin === 'catalog' && !this.registry.catalog.has(item.definitionId)) return fail(engineError('SAVE_INVALID', `The save uses unknown infrastructure "${item.definitionId}".`));
      const t = item.placement.targetFeatureId;
      if (t && item.placement.mode !== 'roadside' && !ctx.features.has(t)) return fail(engineError('SAVE_INVALID', `The save refers to missing map feature ${t}.`));
      if (item.placement.mode === 'proposed-road' && !this.sites.get(s.regionId)?.proposedRoads.some((l) => l.id === item.placement.proposedRoadId)) return fail(engineError('SAVE_INVALID', 'The save refers to an unknown proposed link.'));
      if (item.footprint && item.placement.mode === 'site' && ctx.buildingIndex.query({ minX: Math.min(...xs(item.footprint)), minZ: Math.min(...zs(item.footprint)), maxX: Math.max(...xs(item.footprint)), maxZ: Math.max(...zs(item.footprint)) }).some((b) => ringOverlapsMultiPolygon(item.footprint as number[], b.polygons))) {
        return fail(engineError('SAVE_INVALID', `Saved item ${item.id} overlaps a mapped building.`));
      }
    }
    const env = this.environmentFor(ctx, scenario, s.difficulty);
    const config: GameConfig = s.mode === 'scenario' ? { mode: 'scenario', scenarioId: s.scenarioId as string, difficulty: s.difficulty, seed: save.state.seed } : { mode: 'sandbox', regionId: s.regionId, difficulty: s.difficulty, unlimitedBudget: s.unlimitedBudget, startingBudget: save.state.history[0]?.balance ?? 30000, seed: save.state.seed };
    this.game = { env, state: save.state, settings: s, config };
    this.history.clear();
    this.emit();
    return ok(save.state);
  }
}

const xs = (ring: readonly number[]) => ring.filter((_, i) => i % 2 === 0);
const zs = (ring: readonly number[]) => ring.filter((_, i) => i % 2 === 1);

function footprintHalfExtent(ring: readonly number[]): [number, number] {
  const x = xs(ring);
  const z = zs(ring);
  return [(Math.max(...x) - Math.min(...x)) / 2, (Math.max(...z) - Math.min(...z)) / 2];
}
