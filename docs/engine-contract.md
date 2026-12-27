# Engine contract (`@civis/engine` 1.0.0)

This is the public API that the frontend uses. Everything is exported from
`packages/engine/src/index.ts`; the frontend should use only the `CivisEngine` facade and the
exported types. Lower-level modules (simulation, placement, ledger) are exported for tools
and tests and may change between engine versions.

The example values below come from real runs on the bundled data (dataset
`lahore-osm-20261221-v2`, default seeds). `examples/frontend-flow.ts` runs the same sequence
and is executed by the test suite. `data/lahore/samples/kalma-chowk.render-sample.json` holds
complete real responses.

## Conventions

- **Results, not exceptions.** Every method that can fail returns
  `Result<T> = { ok: true, value: T } | { ok: false, errors: EngineError[] }`. A failed call
  never changes the game. Methods do not throw on bad input.
- **Errors** have `{ code, message, field?, details? }`. `message` is player-readable English.
  Placement validation returns *all* problems at once (for example `COLLISION_BUILDING` and
  `NO_ROAD_ACCESS`).
- **Units.** Distances in metres; areas in m²; money in PC ("planning credits", fictional);
  one turn = one simulated month; metrics are 0–100 with one decimal.
- **Coordinates.** Local metres: X = east, Y = up, Z = south (north is −Z). Rings and polylines
  are flat arrays `[x0, z0, x1, z1, …]`; rings are not closed; outer rings are counter-clockwise
  seen from above. `rotationDeg` matches Three.js `rotation.y` (counter-clockwise from above,
  degrees, normalised to [0, 360)).
- **Immutability.** Returned `GameState` objects are frozen-by-convention snapshots. Do not
  mutate them; compare by reference to detect changes.
- **Provenance.** Map features carry `mapped` / `estimated` flags. All metrics, hotspots and
  scenario values are `simulated`. Zones, proposed links and extension zones are `fictional`.
  The UI must not present simulated or fictional values as real.

## Setup

```ts
import { CivisEngine, createFetchRegionSource, createLocalStorageAdapter } from '@civis/engine';

const engine = new CivisEngine({
  regionSource: createFetchRegionSource('/data/lahore/'),   // serves manifest.json and regions/*.json
  storage: createLocalStorageAdapter(window.localStorage),  // optional; enables saves and autosave
});
```

`EngineOptions`

| Option | Default | Meaning |
|---|---|---|
| `regionSource` | required | `createFetchRegionSource(baseUrl, fetch?)` or `createStaticRegionSource(manifest, regions)` |
| `storage` | none | `createLocalStorageAdapter(storage?)` or `createMemoryStorage()` |
| `autosave` | `'turn'` | `'turn'` (after each turn), `'action'` (after every change) or `'off'`; writes slot `autosave` |
| `historyLimit` | 100 | Undo depth |
| `regionCacheSize` | 1 | Regions kept in memory (the active one is never evicted) |
| `catalog`, `workshopBases`, `workshopComponents`, `scenarios`, `sites` | bundled | Replacement data (see catalog.md, scenarios.md) |
| `clock` | `Date.now` | Used only for save timestamps |
| `datasetMigrations` | none | `{ from, to, migrate(state) }` to accept saves from an older map version |

## Regions and geography

| Method | Returns | Notes |
|---|---|---|
| `loadManifest()` | `Promise<Result<DatasetManifest>>` | Cached after the first call |
| `getAvailableRegions()` | `Result<RegionSummary[]>` | Requires the manifest. `loaded` shows what is in memory |
| `loadRegion(regionId)` | `Promise<Result<RegionSummary>>` | Validates and indexes the region (about 120 ms) |
| `getRegionMetadata(regionId?)` | `Result<{ entry, crs, bounds, contentBounds, stats, knownGaps }>` | Defaults to the active game's region |
| `getRegionGeometry(regionId?)` | `Result<RegionRenderData>` | Everything needed to build the 3D scene once |
| `getMapAttribution()` | `Result<MapAttribution>` | Must be shown on every map screen |
| `toLocalCoordinates([lon, lat], regionId?)` | `Result<{ x, z }>` | WGS84 → local metres |
| `toGeographicCoordinates({ x, z }, regionId?)` | `Result<[lon, lat]>` | Local metres → WGS84 |
| `queryFeatures(bounds, kinds?, regionId?)` | `Result<MappedFeature[]>` | Features whose bounding boxes meet `bounds`; sorted by id |
| `featureAt({ x, z })` | `Result<MappedFeature \| null>` | Building under a point (for picking) |
| `getAvailableScenarios()` | `ScenarioSummary[]` | Works without a game. Includes the hypothetical assumptions and their notes, starting budget and turn limit per difficulty, `incomePerTurn`, `workshopEnabled`, and `objectives` (see below) |

`ScenarioSummary.objectives` previews every objective before a game starts:
`{ id, title, description, required, byDifficulty: { beginner, standard, expert } }`, where each
entry is `{ type, target, unit, label, children }`. Targets, units and labels come from the same
function that `getObjectiveProgress()` uses in-game, so the selection screen and the game always
agree (for example Gridlock expert: `{ type: 'metric-at-least', target: 68, unit: 'points',
label: 'Mobility ≥ 68' }`). Each call returns fresh copies.

```ts
const scene = engine.getRegionGeometry();
// scene.value: {
//   region: RegionFile,                    // buildings, roads, roadNodes, greenAreas, waterAreas,
//                                          // waterways, landUse, railways, pois, transitRoutes, crs, bounds, stats
//   zones: InterventionZone[],             // fictional: true, note explains what a zone is and is not
//   proposedRoads: ProposedRoad[],         // fictional links (polyline, lengthM, currentNetworkDistanceM)
//   floodHotspots: [{ id, x, z, radiusM: 150, provenance: 'simulated' }],
//   camera: { bounds, target: { x, z }, suggestedDistanceM: 1350, northDirection: 'negative-z' },
//   attribution: { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright',
//                  license: 'Open Database License (ODbL) v1.0', … },
//   coordinateSystem: { units: 'metres', axes: 'x=east, y=up, z=south (north is -z)', crs }
// }
```

Errors: `UNKNOWN_REGION`, `REGION_NOT_LOADED`, `REGION_DATA_INVALID`, `INVALID_INPUT`.

## Games

| Method | Returns |
|---|---|
| `createGame(config)` | `Promise<Result<GameState>>`; loads the region, clears undo history |
| `getGameState()` | `Result<GameState>` |
| `onChange(listener)` | unsubscribe function; called after every committed change, undo, redo and load |
| `resetCity()` | `Result<ActionResponse>`; back to the mapped baseline with the same settings; blueprints kept; undoable |

```ts
await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock', difficulty: 'standard' });
await engine.createGame({ mode: 'sandbox', regionId: 'lakshmi-chowk', unlimitedBudget: true });
await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty', startingBudget: 20000, seed: 42 });
```

`difficulty` defaults to `standard`. `seed` defaults to a hash of mode, scenario or region and
difficulty, so a fresh game is reproducible. Sandbox games have no turn limit and no
objectives. Errors: `INVALID_INPUT`, `UNKNOWN_SCENARIO`, `UNKNOWN_REGION`,
`SCENARIO_REGION_MISMATCH`, `REGION_DATA_INVALID`.

Key `GameState` fields: `mode`, `scenarioId`, `difficulty`, `regionId`, `datasetVersion`,
`seed`, `rngState`, `turn`, `maxTurns`, `status` (`active` | `completed` | `failed`),
`budget` (`balance`, `unlimited`, `spentConstruction`, `spentMaintenance`, `refunds`,
`income`, `eventCosts`, `unpaidMaintenance`), `infrastructure`, `blueprints`,
`extensionZones`, `transactions`, `events`, `modifiers`, `history` (one metric snapshot per
turn), `decisions`, `maintenanceDeficit`.

## Building

| Method | Returns |
|---|---|
| `getInfrastructureCatalog()` | `CatalogEntry[]`: `{ definition, availableInScenario, eligibleTargets, unavailableReason }` |
| `getEditableZones()` | `Result<{ zones, extensionZones, proposedRoads (with built), restricted }>` |
| `validatePlacement(request)` | `Result<PlacementPreview>` (no state change) |
| `placeInfrastructure(request)` | `Result<ActionResponse>` |
| `retrofitInfrastructure({ definitionId, targetFeatureId })` | `Result<ActionResponse>` |
| `placeBlueprint({ blueprintId, position, rotationDeg? })` | `Result<ActionResponse>` |
| `removeInfrastructure(id)` | `Result<ActionResponse>`; `cost` is negative for a refund |
| `moveInfrastructure({ id, position, rotationDeg? })` | `Result<ActionResponse>` |
| `rotateInfrastructure({ id, rotationDeg })` | `Result<ActionResponse>` |
| `upgradeInfrastructure({ id, upgradeId })` | `Result<ActionResponse>` |
| `addExtensionZone({ side, depthM })` | sandbox only; `side` north/south/east/west, `depthM` 50–300 |
| `removeExtensionZone(id)` | only when empty |
| `getChangeSet()` | `Result<ChangeSet>` for incremental rendering |

A `PlacementRequestInput` uses one of these forms, depending on the item's placement mode
(`definition.placement.mode`):

| Mode | Request |
|---|---|
| `site` (new structures in fictional zones) | `{ definitionId, position: { x, z }, rotationDeg? }` |
| `roadside` (shelters, crossings) | `{ definitionId, position }`; snapped beside the nearest eligible road, rotation auto-aligned |
| `road-retrofit`, `building-retrofit`, `facility-retrofit` | `{ definitionId, targetFeatureId }` |
| `proposed-road` | `{ definitionId: 'road-link', proposedRoadId }` |
| blueprint | `{ blueprintId, position, rotationDeg? }` |

```ts
engine.validatePlacement({ definitionId: 'pocket-park', position: { x: 289.5, z: 64.5 }, rotationDeg: 0 });
// { ok: true, value: { valid: true, footprint: [277, 77, 302, 77, 302, 52, 277, 52], rotationDeg: 0,
//   zoneId: 'kalma-chowk-zone-j', targetFeatureId: null, quantity: 1, constructionCost: 320,
//   maintenancePerTurn: 4, affordable: true, inExtensionZone: false,
//   predictedMetricChange: { airQuality: 0.2, floodResilience: 0.1, accessibility: 1.4, satisfaction: 0.7 } } }

engine.validatePlacement({ definitionId: 'pocket-park', position: { x: 0, z: 0 } });
// { ok: false, errors: [{ code: 'OUTSIDE_EDITABLE_ZONE',
//   message: 'The footprint must lie entirely inside an intervention zone.', field: 'position' }] }

engine.placeInfrastructure(request);
// { ok: true, value: { state, infrastructureId: 'inf-1', cost: 320, metrics: { airQuality: 45.8,
//   mobility: 48.8, sustainability: 25.1, floodResilience: 87.8, accessibility: 39.4, satisfaction: 44.7 } } }
engine.retrofitInfrastructure({ definitionId: 'bus-lane', targetFeatureId: road.id });
// cost 103 for a 294 m road: per-metre items cost unit price × mapped length
```

`predictedMetricChange` lists only metrics that would change; it ignores affordability, so the
UI can show impact before the player can pay.

Placement errors: `UNKNOWN_DEFINITION`, `NOT_AVAILABLE_IN_SCENARIO`, `OUTSIDE_EDITABLE_ZONE`,
`OUT_OF_BOUNDS`, `RESTRICTED_AREA`, `COLLISION_BUILDING`, `COLLISION_ROAD`,
`COLLISION_WATER`, `COLLISION_INFRASTRUCTURE`, `NO_ROAD_ACCESS`, `NOT_ELIGIBLE_TARGET`,
`ALREADY_APPLIED`, `MAX_QUANTITY_REACHED`, `NOT_FOUND`, `INVALID_INPUT`,
`INSUFFICIENT_FUNDS`, `BLUEPRINT_INVALID`, `GAME_OVER`, `NO_ACTIVE_GAME`.

**Money rules.** An unaffordable action fails with `INSUFFICIENT_FUNDS` and changes nothing;
the balance never goes negative. Removing an item in the turn it was built refunds everything
invested in it (construction plus upgrades). After that, removal charges a 10% demolition fee
and refunds nothing. Moving or rotating is free in the build turn, then costs 15% of the
amount invested. Retrofits cannot be moved. Unlimited sandbox budgets never decrease but
spending is still recorded.

`ChangeSet`:

```ts
{
  modifiedFeatures: [{ featureId: road.id, kind: 'road', infrastructureIds: ['inf-2'] }],  // mapped geometry unchanged
  newAssets: [{ id: 'inf-1', assetId: 'asset.green.pocket-park', name: 'Pocket park', origin: 'catalog',
                mode: 'site', position: { x: 289.5, z: 64.5 }, rotationDeg: 0,
                footprint: [277, 77, 302, 77, 302, 52, 277, 52], line: null, fictionalLocation: true }],
  changedCells: [1961]   // 25 m simulation cells touched by new assets, for overlay refresh
}
```

## Infrastructure Workshop

| Method | Returns | Notes |
|---|---|---|
| `getWorkshopCatalog()` | `{ bases, components }` | Works without a game |
| `validateBlueprint(draft)` | `{ valid, savable, issues }` | `savable` allows unfinished designs (missing required components only) |
| `calculateBlueprintStats({ baseId, components })` | `BlueprintStats` | Cost, maintenance, capacity, footprint, sustainability, accessibility, energy, performance, cost breakdown, effects |
| `createBlueprint({ name, baseId, components })` | `Result<{ state, blueprint }>` | Free; id `bp-N`, version 1 |
| `updateBlueprint({ id, name?, baseId?, components? })` | `Result<{ state, blueprint }>` | Version + 1 |
| `duplicateBlueprint(id, name?)` | `Result<{ state, blueprint }>` | New id, version 1, name "… (copy)" |
| `deleteBlueprint(id)` | `Result<{ state }>` | Built instances remain |
| `listBlueprints()` | `Result<Blueprint[]>` | |

```ts
engine.createBlueprint({ name: 'Solar shelter hub', baseId: 'base-park-pavilion', components: [
  { componentId: 'mat-low-carbon-brick', count: 1 },
  { componentId: 'roof-solar-ready', count: 1 },
  { componentId: 'energy-solar', count: 1 },
]});
// stats: constructionCost 760, sustainabilityScore 94, performanceScore 59
```

Each built instance stores a frozen snapshot (`item.blueprint`: id, version, components,
stats). Editing or deleting the blueprint never changes buildings that already exist. Only
complete (`valid`) blueprints can be built. Issue codes: `UNKNOWN_BASE`, `UNKNOWN_COMPONENT`,
`MISSING_REQUIRED_COMPONENT`, `INCOMPATIBLE_COMPONENTS`, `CATEGORY_NOT_ALLOWED`, `TOO_MANY`,
`INVALID_COUNT`, `INVALID_NAME`.

## Simulation, turns and objectives

| Method | Returns |
|---|---|
| `calculateMetrics()` | `Result<SimulationResult>` |
| `advanceTurn()` | `Result<{ state, report: TurnReport, metrics }>` |
| `getObjectives()` | `Result<ObjectiveDefinition[]>` with the active difficulty |
| `getObjectiveProgress()` | `Result<ObjectiveProgress[]>` |
| `generateCityReport()` | `Result<CityReport>` |
| `nextRandom()` | `Result<number>`: peeks at the RNG without advancing it |

`SimulationResult`: `metrics` (six 0–100 values), `breakdowns` (per metric: `summary` and
`components` with value, unit and points), `energyDemandMWh`, `renewableMWh`,
`maintenancePerTurn`, `infrastructureCount`, `traffic` (`carTrips`, `volumeCapacityRatio`,
`travelTimeIndex`, `circuity`), `floodHotspots` (runoff, capacity, protection, exposure),
`items` (per item: effectiveness, location and stacking factors, explanation note),
`provenance: 'simulated'` and `disclaimer`.

```ts
engine.advanceTurn();
// report: { turn: 1, income: 491, maintenanceDue: 5.18, maintenancePaid: 5.18, events: [], status: 'active' }
```

A turn pays income (scaled by satisfaction and difficulty), charges maintenance (as much as
the balance allows; any shortfall raises `maintenanceDeficit`), expires event modifiers,
rolls scenario events with the seeded RNG, records a metrics snapshot and checks objectives.
The game ends as `completed` when every required objective is met, or as `failed` when one can
no longer be met (a spending limit was exceeded) or the last turn passes. After that, actions
and turns fail with `GAME_OVER`; reports, saves and undo still work.

`ObjectiveProgress`: `{ id, title, description, required, met, failed, progress (0–1),
condition: { type, current, target, unit, label, children } }`.

`CityReport`: region with source, date, attribution and licence; disclaimer; scenario;
status; score (total and the metrics/objectives/budget components); initial, final and
changed metrics; objectives; infrastructure by category; custom designs; finances;
achievements; the five most impactful decisions; and `shareCard` (`title`, `subtitle`,
`score`, `badges`, `highlights`, `attribution`).

## Undo and redo

| Method | Returns |
|---|---|
| `undo()` | `Result<{ state, undone: label }>`; `NOTHING_TO_UNDO` |
| `redo()` | `Result<{ state, redone: label }>`; `NOTHING_TO_REDO` |
| `getHistoryStatus()` | `{ canUndo, canRedo, undoLabel, redoLabel, sizes, limit }` |

Every committed change is undoable, including turns: undoing a turn restores the budget,
events, RNG state and metric history exactly, so replaying it gives the same result. A new
action clears the redo stack. Loading or creating a game clears the history.

## Saves

| Method | Returns |
|---|---|
| `saveGame(slot = 'manual', label?)` | `Result<{ slot, bytes }>` |
| `listSaves()` | `Result<SaveSlotInfo[]>`; corrupted slots appear with `readable: false` |
| `loadGame(slot = 'manual')` | `Promise<Result<GameState>>` |
| `deleteSave(slot)` | `Result<true>` |
| `exportGame(label?)` | `Result<string>` (JSON) |
| `importGame(json)` | `Promise<Result<GameState>>` |

Slot names: 1–40 characters of `a–z 0–9 - _`. A save file is
`{ format: 'civis-save', saveVersion: 1, engineVersion, savedAt, label, regionId, datasetVersion, settings, summary, state }`
and holds no personal information. Loading checks, in order: size (≤ 1.5 M characters), JSON,
format, save version (older versions are migrated; newer ones are refused), settings, every
field of the state, consistency between settings and state, map dataset version, and
references to catalog items, map features, proposed links and building collisions. A
rejected file leaves the current game untouched.

Errors: `SAVE_INVALID`, `SAVE_UNSUPPORTED_VERSION`, `INCOMPATIBLE_MAP_VERSION`,
`SAVE_TOO_LARGE`, `STORAGE_ERROR` (for example, storage full), `NOT_FOUND`, `INVALID_INPUT`,
`UNKNOWN_SCENARIO`.

## Error code reference

| Code | Meaning |
|---|---|
| `INVALID_INPUT` | Malformed argument (`field` names it) |
| `NO_ACTIVE_GAME` | Call `createGame` or `loadGame` first |
| `GAME_OVER` | The scenario has ended |
| `UNKNOWN_REGION`, `UNKNOWN_SCENARIO`, `UNKNOWN_DEFINITION`, `NOT_FOUND` | Unknown id |
| `REGION_NOT_LOADED`, `REGION_DATA_INVALID` | Map data missing or failed validation |
| `SCENARIO_REGION_MISMATCH` | Scenario balanced for another map version |
| `NOT_AVAILABLE_IN_SCENARIO` | Item excluded by the scenario |
| `OUTSIDE_EDITABLE_ZONE`, `OUT_OF_BOUNDS`, `RESTRICTED_AREA` | Location not allowed |
| `COLLISION_BUILDING`, `COLLISION_ROAD`, `COLLISION_WATER`, `COLLISION_INFRASTRUCTURE` | Overlap |
| `NO_ROAD_ACCESS` | Needs a suitable road within reach |
| `NOT_ELIGIBLE_TARGET` | Wrong road class, roof size, building type or facility |
| `ALREADY_APPLIED` | Same retrofit or upgrade (or exclusive group) already present |
| `MAX_QUANTITY_REACHED` | Per-game limit reached |
| `INVALID_OPERATION` | Action not possible for this item or mode |
| `UPGRADE_UNAVAILABLE` | Upgrade not offered for this item |
| `INSUFFICIENT_FUNDS` | Not enough PC; `details.required`, `details.available` |
| `BLUEPRINT_INVALID`, `MISSING_REQUIRED_COMPONENT`, `INCOMPATIBLE_COMPONENTS`, `UNKNOWN_COMPONENT` | Workshop |
| `NOTHING_TO_UNDO`, `NOTHING_TO_REDO` | History empty |
| `SAVE_INVALID`, `SAVE_UNSUPPORTED_VERSION`, `INCOMPATIBLE_MAP_VERSION`, `SAVE_TOO_LARGE`, `STORAGE_ERROR` | Persistence |
