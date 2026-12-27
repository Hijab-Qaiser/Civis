# Testing

The engine and the web app are tested with **Vitest 5**, and the finished game with **Playwright**. Type checking is a separate step, because Vitest does
not type-check.

## Commands (repository root)

```sh
npm test                 # all tests (vitest run)
npm run typecheck        # root project (scripts, tests, examples) + engine sources
npx vitest run packages/engine/tests/integration/scenarios.test.ts --reporter=verbose   # one file, with logs
npx vitest                # watch mode
npm run e2e               # the game in Chromium (builds it first)
npm run e2e:hosting       # the production build on a plain static host (run npm run build first)
```

On Windows, run these from **PowerShell or cmd**. Vitest 5 fails to start from Git Bash
because of `/d/...` style paths.

`npm test` takes about 25 seconds (211 engine tests in 15 files, 79 web tests in 15 files). Most of that time is the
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

## Web app

| Path | What it covers |
|---|---|
| `apps/web/src/**/*.test.ts(x)` | Autosave, screens, stores, geometry and effects, over the real engine and map data |
| `apps/web/e2e/regression.spec.ts` | All three regions: new game, reload, build, reload, win, report, and the earlier city kept. The winning positions come from the engine's scripted player (`tools/winning-saves.ts`) |
| `apps/web/e2e/accessibility.spec.ts` | axe checks for WCAG 2.2 A and AA on every screen, at desktop and phone size, also with every expandable section open |
| `apps/web/e2e/*.spec.ts` (others) | Building, moving, upgrading, undo, the Workshop, overlays, saves, the report card, the tour, and the draw-call budget |
| `apps/web/e2e-hosting/` | The shipped files in a sub-path, without a fallback rule, under a Content-Security-Policy like Embarko's |

Set `CIVIS_SHOTS=<folder>` to keep the screenshots the tests take. `npx playwright test
--workers=4 --fully-parallel` in `apps/web` shortens the run to about 4 minutes; more workers can
cause timeouts, because the 3D view is drawn in software.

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
- Screen readers, voice control and high-contrast modes. axe finds only some accessibility
  problems.
- Browsers other than Chromium.
- Long-term balance with real players.
