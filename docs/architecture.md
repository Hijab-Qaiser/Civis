# Civis architecture

Status: the simulation engine (`@civis/engine`) is complete for phases A–I: geography,
world model, placement, catalog, economy, workshop, simulation, scenarios, objectives,
history, persistence and scoring. The 3D frontend is built separately in `apps/` and is not
part of this package.

## Repository layout

```text
packages/engine/            @civis/engine: framework-independent engine (TypeScript, strict)
  src/
    types/                  shared contracts: geometry primitives, region file schema, game state
    core/                   Result/EngineError, seeded RNG (mulberry32)
    geography/              projection (proj4js), planar geometry, OSM tag rules, region validation
    world/                  region context (indexes, cell grid, road graph), region sources, site types
    catalog/                infrastructure definitions (editable data) and their types
    workshop/               component catalog, blueprint stats, blueprint operations
    infrastructure/         placement validation (sites, roadside, retrofits, links), item model
    simulation/             metrics, rules (editable constants), spatial model, network circuity
    scenarios/              scenario definitions, difficulty, economy rules, curated sites (JSON)
    economy/                ledger: charges, credits, partial payments
    objectives/             objective evaluation and completion
    game/                   game environment and pure state transitions (actions, turns, events)
    history/                bounded undo/redo of whole states
    persistence/            save files, validation, migrations, storage adapters, slots
    scoring/                score, achievements, city report
    engine.ts               CivisEngine: the public facade used by the frontend
    index.ts                public entry point
  tests/unit/               pure unit tests
  tests/integration/        tests against the bundled Lahore data and the public API
  tests/fixtures/           independent reference values (PROJ projection points)
  tests/helpers/            shared test helpers (engine factory, scripted player)
  examples/                 runnable integration example for frontend developers
apps/                       frontend (React + Three.js), developed on its own branch (absent here)
data/lahore/                ODbL map data: manifest, regions, checks, reference, samples, LICENSE.md
data/raw/, data/work/       git-ignored: source extract, intermediate files, Python venv
scripts/prepare-lahore-data/  reproducible map-data pipeline (Python extraction + TypeScript build)
scripts/design-sites.ts     generates the fictional intervention zones and proposed links
docs/                       documentation (this folder)
```

npm workspaces (`packages/*`, `apps/*`) keep the engine and the frontend in one repository
with a hard boundary. The frontend imports only `@civis/engine`. The engine never imports
React, Three.js, DOM or Node APIs; its tsconfig has no `node` or `dom` types. Engine work
happens on the `feat/engine` branch; frontend work should use its own branch.

## Layers

```text
            ┌─────────────────────────── CivisEngine (engine.ts) ───────────────────────────┐
 frontend → │ validation of untrusted input · history · autosave · change listeners         │
            └───────┬───────────────────────┬──────────────────────┬───────────────────────┘
                    │                       │                      │
          game/actions.ts            simulation/metrics.ts   persistence/saves.ts
   (pure: state → Result<state>)    (pure: state → metrics)  (parse, migrate, validate)
                    │                       │
   infrastructure/placement.ts     simulation/spatial.ts, network.ts
   economy/ledger.ts               catalog/, workshop/ (editable data)
   workshop/operations.ts
                    │
         world/region-context.ts  ← immutable basemap built once per region
         (feature index, 25 m cell grid, drive graph, gateways)
                    │
           data/lahore/regions/*.json (ODbL)  +  scenarios/sites/*.sites.json (fictional)
```

- **Immutable basemap, separate player layer.** A `RegionContext` holds the mapped region
  and derived indexes; it is never modified. All player changes live in `GameState`
  (infrastructure, blueprints, extension zones, budget, history, events). Retrofits refer to
  mapped features by id; the mapped geometry is never edited.
- **Pure transitions.** Every action in `game/actions.ts` takes an environment and a state
  and returns `Result<{ state, … }>`. A failed action returns errors and never changes
  anything. The facade only commits successful results.
- **Immutable states.** States are plain JSON-compatible objects. Undo stores earlier state
  objects (structural sharing keeps this cheap) and restores them exactly, including budget,
  RNG state, events and metrics history.
- **Memoised simulation.** `simulate(env, state)` is cached per state object (`WeakMap`), so
  repeated reads of metrics, objectives and reports cost nothing.
- **Editable data.** The catalog, workshop components, scenarios, simulation rules, economy
  rules and scoring rules are plain data objects. Engines can be constructed with replacements
  (`EngineOptions`).

## Data flow

```text
Geofabrik PBF ──extract_regions.py (pyosmium/libosmium)──▶ per-region GeoJSON seq + routes
             ──build-region.ts (proj4js, polygon-clipping)──▶ data/lahore/regions/<id>.json (ODbL)
region JSON ──design-sites.ts──▶ packages/engine/src/scenarios/sites/<id>.sites.json (fictional)
region JSON ──RegionSource──▶ CivisEngine.loadRegion ──validate + index──▶ RegionContext
player actions ──CivisEngine──▶ GameState ──simulate──▶ metrics, objectives, report, saves
```

Region files and sites are prepared at development time. At runtime the engine loads one
region at a time (lazy; `regionCacheSize` controls how many stay in memory) through a
`RegionSource`. `createFetchRegionSource(baseUrl)` loads files over HTTP(S) from the game's
own static assets. The engine never contacts a map service.

## Engineering rules

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax`).
- Deterministic: no `Math.random` and no wall-clock time in simulation. Scenario events use
  a seeded mulberry32 generator whose state is part of `GameState`. The clock is injectable
  and used only for save timestamps.
- Provenance everywhere: geographic values are `mapped` or `estimated`; gameplay outputs are
  `simulated` and carry a disclaimer. Intervention zones, proposed links, extension zones and
  flood hotspots are flagged fictional or simulated.
- Untrusted input: every public method validates its arguments and returns
  `{ ok: false, errors }` instead of throwing. Saves and imports are parsed, migrated and
  validated field by field before use.
- No personal data: saves contain game state, a player-chosen label and a timestamp only.
- Tests: Vitest. On Windows, run them from PowerShell or cmd. Vitest 5 fails to start under
  Git Bash paths (`/d/...`).

## Related documents

- [engine-contract.md](engine-contract.md): the public API, with request and response examples.
- [simulation-rules.md](simulation-rules.md): every formula and constant.
- [scenarios.md](scenarios.md): scenario design, balance and how to add one.
- [catalog.md](catalog.md): infrastructure catalog and Infrastructure Workshop guide.
- [geographic-data.md](geographic-data.md): map data pipeline, regions and accuracy checks.
- [data-licenses.md](data-licenses.md): ODbL obligations and attribution.
- [testing.md](testing.md): how to run and extend the tests.
- [frontend-integration.md](frontend-integration.md): render-data contract and integration fixture.
