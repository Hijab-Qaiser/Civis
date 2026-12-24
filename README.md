# Civis
An interactive urban planning simulator for building better, sustainable cities.

*Small decisions. Better cities.* Civis is an educational 3D planning game set in real,
OpenStreetMap-mapped neighbourhoods of Lahore, Pakistan. It is not an official planning
tool. All environmental, traffic, flood and economic values in the game are simulated
assumptions, not measurements.

## What is in this repository

| Path | Contents |
|---|---|
| `packages/engine` | `@civis/engine`: the simulation engine in strict TypeScript, independent of any UI framework |
| `apps/` | The 3D frontend (React, Three.js), developed separately on its own branch (not present on `feat/engine`) |
| `data/lahore` | OpenStreetMap-derived map data for three playable regions (ODbL) |
| `scripts/` | Reproducible data pipeline, site generator and sample generator |
| `docs/` | Architecture, engine contract, rules, scenarios, catalog, data and licensing guides |

The engine provides:

- real map regions (Gulberg / Liberty Market, Lakshmi Chowk, Kalma Chowk) with projection
  helpers;
- three scenarios (Clean Air, Floodproof, Gridlock) at three difficulty levels, plus a
  sandbox;
- a catalog of 25 infrastructure types and the Infrastructure Workshop for custom designs;
- six explainable metrics, a budget and turns, objectives, scoring, achievements and city
  reports;
- undo and redo, and versioned saves with import and export.

It needs no server, database, account or paid API.

## Quick start

```sh
npm install
npm test             # on Windows, run from PowerShell or cmd
npm run typecheck
```

Frontend developers should start with `docs/frontend-integration.md` and
`packages/engine/examples/frontend-flow.ts`.

## Documentation

- `docs/architecture.md`: structure and design rules
- `docs/engine-contract.md`: the public API, with examples and error codes
- `docs/frontend-integration.md`: render-data contract and integration fixture
- `docs/simulation-rules.md`: every formula and constant
- `docs/scenarios.md`: scenario guide and balance evidence
- `docs/catalog.md`: infrastructure catalog and workshop guide
- `docs/geographic-data.md`: map data pipeline, regions and accuracy checks
- `docs/data-licenses.md`: licences and attribution duties
- `docs/testing.md`: how to run and extend the tests

## License

- Source code: MIT (see `LICENSE`).
- Map data in `data/lahore/` and the derived site files in
  `packages/engine/src/scenarios/sites/`: © OpenStreetMap contributors, available under the
  [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/)
  (see `data/lahore/LICENSE.md` and `docs/data-licenses.md`).
