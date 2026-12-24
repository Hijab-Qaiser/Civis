# Data licenses and attribution

Civis keeps **code** and **geographic data** under separate licenses.

| What | Where | License |
|---|---|---|
| Source code (engine, scripts, tests, frontend) | everything except the data listed below | MIT (`LICENSE`) |
| Lahore map data derived from OpenStreetMap | `data/lahore/regions/`, `data/lahore/checks/`, `data/lahore/manifest.json` | ODbL v1.0 (`data/lahore/LICENSE.md`) |
| Render-data sample for frontend developers (cropped region extract) | `data/lahore/samples/` | ODbL v1.0 (`data/lahore/LICENSE.md`) |
| Fictional gameplay sites (zones and proposed links derived from the mapped geometry) | `packages/engine/src/scenarios/sites/*.sites.json` | ODbL v1.0 (`packages/engine/src/scenarios/sites/LICENSE.md`) |
| Wikidata landmark coordinates (test reference) | `data/lahore/reference/wikidata-landmarks.json` | CC0 1.0 |
| Raw Geofabrik extract | `data/raw/` (git-ignored, never committed or shipped) | ODbL v1.0 |

## Obligations under the ODbL

1. **Attribution, visible to players.** Any screen that shows the map must display
   "© OpenStreetMap contributors" with a link to https://www.openstreetmap.org/copyright.
   The engine exposes this text and URL through the dataset manifest (`license.attribution`,
   `license.attributionUrl`); the frontend must render it (a small persistent credit in the
   3D view plus a credits screen is sufficient).
2. **Share-alike for the database.** The region files are a Derivative Database. When the game
   is deployed publicly, the region files are served openly with the game, and this repository
   publishes them together with `data/lahore/LICENSE.md`. This satisfies the requirement to
   offer the derivative database under the ODbL. If the files are ever modified (for example,
   by re-running the pipeline with different bounds), the modified files must stay under ODbL.
3. **Produced Work.** Rendered views, screenshots and shareable city-report cards are
   "Produced Works". They may be under any license but must carry the attribution notice
   "© OpenStreetMap contributors" when they show the map.
4. **No personal data.** Geofabrik's public extracts omit user names, user ids and changeset
   ids. The pipeline also keeps only an allowlist of feature tags (`KEPT_TAGS` in
   `scripts/prepare-lahore-data/config.ts`).

## What this does not cover

- Gameplay values (budgets, costs, demand, pollution, flood hazard, scores) are original
  educational assumptions written for Civis. They are part of the MIT-licensed code and are not
  OpenStreetMap data.
- No map tiles are used. The game never contacts OpenStreetMap servers at runtime, so the
  OSM tile usage policy does not apply.
