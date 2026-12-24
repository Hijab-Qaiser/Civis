# Testing

The engine is tested with **Vitest 5**. Type checking is a separate step, because Vitest does
not type-check.

## Commands (repository root)

```sh
npm test                 # all tests (vitest run)
npm run typecheck        # root project (scripts, tests, examples) + engine sources
npx vitest run packages/engine/tests/integration/scenarios.test.ts --reporter=verbose   # one file, with logs
npx vitest                # watch mode
```

On Windows, run these from **PowerShell or cmd**. Vitest 5 fails to start from Git Bash
because of `/d/...` style paths.

The full suite takes about 17 seconds (209 tests in 15 files). Most of that time is the
scenario playthroughs.

## Layout

| Path | What it covers |
|---|---|
| `packages/engine/tests/unit/` | Projection against PROJ reference points; planar geometry; OSM tag rules |
| `tests/integration/lahore-data.test.ts` | The bundled dataset: validation, source-vertex preservation, Wikidata landmarks, grade separation, manifest hashes |
| `tests/integration/sites.test.ts` | Fictional zones and proposed links: clear of mapped features, at-grade public endpoints, real detours |
| `tests/integration/placement.test.ts` | Placement rules for every mode: zones, collisions, road access, roadside snapping, roofs, retrofits, links, extension zones |
| `tests/integration/simulation.test.ts` | Bounds, breakdowns, determinism, monotonic benefits, diminishing returns, location dependence, hotspot targeting, trade-offs, unpaid maintenance, events, speed |
| `tests/integration/engine-actions.test.ts` | Economy through the API: unaffordable actions change nothing, no negative balances, unlimited budgets, same-turn refunds, fees, exploit cycles, upgrades, turns, game over |
| `tests/integration/engine-workshop-history.test.ts` | Workshop validation, stats, versioning, snapshots after edit and delete; undo and redo (including turns and RNG); history limit; listeners |
| `tests/integration/persistence.test.ts` | Save and load round trips, autosave, slots, corrupted and tampered files, version and map-version handling, migrations, storage errors, LocalStorage adapter, no personal data |
| `tests/integration/objectives-scoring.test.ts` | Every objective condition type, completion rules, score bounds and penalties, achievements, city report |
| `tests/integration/engine-api.test.ts` | Region loading and eviction, metadata, attribution, coordinates, feature queries, catalog availability, sandbox extensions, reset, change set |
| `tests/integration/scenarios.test.ts` | Every scenario at every difficulty is completed by a scripted player, with five extra seeds each |
| `tests/integration/frontend-flow.test.ts` | Runs `examples/frontend-flow.ts`; checks the render-data sample matches the live contract |
| `scripts/prepare-lahore-data/build-region.test.ts` | The data pipeline's pure functions |

Helpers: `tests/helpers/regions.ts` loads the bundled data once per run.
`tests/helpers/engine.ts` creates an engine with in-memory storage and a fixed clock, and
contains the scripted scenario player (`playScenario`).

## Writing tests

- Test through `CivisEngine` where possible; the facade is the contract the frontend relies on.
- Assert error **codes**, not messages.
- Pass a `seed` when a test depends on events.
- Metrics are rounded to one decimal place. Compare small changes with a tolerance of 0.1, or
  use unrounded values from `items` and `breakdowns`.
- A failing action must leave the state object identical (`toBe`), not just equal.
- When you change balance (catalog, rules or scenarios), run `scenarios.test.ts` with
  `--reporter=verbose` and update [scenarios.md](scenarios.md) with the new `[completion]` lines.

## Regenerating data-derived files

| File | Command | When |
|---|---|---|
| `data/lahore/regions/*.json`, `manifest.json`, `checks/` | `npm run data:prepare` | Map extract or pipeline changes ([geographic-data.md](geographic-data.md)) |
| `packages/engine/src/scenarios/sites/*.sites.json` | `npx tsx scripts/design-sites.ts` | After regenerating regions; review the summary before using |
| `data/lahore/samples/kalma-chowk.render-sample.json` | `npx tsx scripts/make-render-sample.ts` | After contract or region changes |
| `packages/engine/tests/fixtures/proj-reference.json` | see geographic-data.md §2 | After changing region bounds |

## Not covered by automated tests

- Real mobile-browser performance (estimates are provisional until measured on devices).
- Rendering, input and accessibility of the frontend (separate package).
- Long-term balance with real players.
