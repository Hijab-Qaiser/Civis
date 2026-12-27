# Frontend integration

This guide is for the developers of the 3D frontend (React, Three.js, React Three Fiber). The
engine has no UI dependencies. The frontend calls `CivisEngine` methods and renders the
plain-data results.

- Runnable example: [`packages/engine/examples/frontend-flow.ts`](../packages/engine/examples/frontend-flow.ts)
  goes through the whole API in UI order. It is executed by
  `tests/integration/frontend-flow.test.ts`, so it always matches the engine.
- Real sample data: [`data/lahore/samples/kalma-chowk.render-sample.json`](../data/lahore/samples/kalma-chowk.render-sample.json)
  holds the output of `getRegionGeometry()` for Kalma Chowk, cropped to 350 m × 350 m, plus
  real example responses (`placementPreview`, `rejectedPreview`, `actionResponse`,
  `changeSet`, `metricBreakdown`). It is useful for building components before wiring up the
  engine. It is OpenStreetMap-derived data under the ODbL. Regenerate it with
  `npx tsx scripts/make-render-sample.ts`.
- Full API: [engine-contract.md](engine-contract.md).

## 1. Wiring

```ts
import { CivisEngine, createFetchRegionSource, createLocalStorageAdapter } from '@civis/engine';

export const engine = new CivisEngine({
  regionSource: createFetchRegionSource(`${import.meta.env.BASE_URL}data/lahore/`),
  storage: createLocalStorageAdapter(window.localStorage),
});

// React: re-render on every committed change, undo, redo or load.
useEffect(() => engine.onChange((state) => setGameState(state)), []);
```

Serve `data/lahore/manifest.json` and `data/lahore/regions/*.json` as static files (copy them
to the app's public folder at build time). Only the selected region is downloaded
(about 50 KB gzip each). Every engine call is synchronous except `loadManifest`, `loadRegion`,
`createGame`, `loadGame` and `importGame`.

## 2. Render-data contract (`RegionRenderData`)

Coordinates are local metres: **X = east, Y = up, Z = south** (north is −Z). Map a point
`{ x, z }` to `new Vector3(x, y, z)` directly, with no flipping. Rings and polylines are flat
arrays `[x0, z0, x1, z1, …]`.

```ts
// Extrude a building footprint. Shapes live in the XY plane, so use (x, −z) and rotate the
// geometry −90° about X: extrusion depth becomes +Y (up) and shape-Y maps back to local Z.
function ringToPath(ring: readonly number[], path: THREE.Path) {
  for (let i = 0; i < ring.length; i += 2) (i === 0 ? path.moveTo : path.lineTo).call(path, ring[i], -ring[i + 1]);
}
const [outer, ...holes] = building.polygons[0];
const shape = new THREE.Shape();
ringToPath(outer, shape);
for (const h of holes) { const p = new THREE.Path(); ringToPath(h, p); shape.holes.push(p); }
const geom = new THREE.ExtrudeGeometry(shape, { depth: building.height - building.minHeight, bevelEnabled: false });
geom.rotateX(-Math.PI / 2);
geom.translate(0, building.minHeight, 0);
```

Repeat for each entry in `polygons` (multipart buildings).

| Field | Contents | Rendering notes |
|---|---|---|
| `region.buildings[]` | `polygons` (multipolygon rings with holes), `height`, `minHeight`, `heightSource`, `levels`, `buildingType`, `areaM2`, `lod` (`landmark` / `standard` / `minor`), `name`, `flags` | Extrude from `minHeight` to `height`. **Style `heightSource: 'estimated'` differently** (or offer a toggle) and explain it in the legend. Use `lod` for LOD and instancing |
| `region.roads[]` | `polyline`, `roadClass`, `width` (`widthSource`), `lanes`, `oneway`, `layer`, `bridge`, `tunnel`, `isLink`, `name`, `lengthM`, `vertexNodes` | Ribbon of `width`. Raise bridges (layer > 0); hide or ghost tunnels. Roads only connect where they share `vertexNodes` |
| `region.roadNodes[]` | `x`, `z`, `boundary`, `osmNodeId` | Junction markers; `boundary` nodes are where roads leave the map |
| `region.greenAreas[]`, `waterAreas[]`, `landUse[]` | `polygons`, `category` | Flat polygons at small Y offsets. No water is mapped in the current regions |
| `region.waterways[]`, `railways[]` | `polyline`, type, `layer`, `bridge`, `tunnel` | The Orange Line is elevated at Lakshmi Chowk |
| `region.pois[]` | `category`, `x`, `z`, `name` | Icons; bus stops can host facility retrofits |
| `region.transitRoutes[]` | `mode`, `ref`, `featureIds`, `stopIds` | Optional route highlighting |
| `region.bounds`, `contentBounds`, `crs` | Region square and full content extent; `crs.gridConvergenceDeg` | Rotate a compass needle by `gridConvergenceDeg` (true north is about 0.34° clockwise of grid north) |
| `zones[]` | `polygon`, `kinds`, `areaM2`, `fictional: true`, `note` | Draw as clearly **fictional** overlays (for example a dashed outline). Show `note` on hover |
| `proposedRoads[]` | `polyline`, `lengthM`, `roadClass`, `currentNetworkDistanceM`, `fictional: true`, `note` | Dashed lines; tooltip "saves N m of detour" |
| `floodHotspots[]` | `x`, `z`, `radiusM`, `provenance: 'simulated'` | Overlay discs; colour them by `calculateMetrics().floodHotspots[i].exposure`. Label them **simulated** |
| `camera` | `bounds`, `target`, `suggestedDistanceM`, `northDirection: 'negative-z'` | Initial orbit-camera framing |
| `attribution` | `text`, `url`, `license`, `licenseUrl`, `source`, `mapDataDate`, `datasetVersion` | **Must be visible** on every map view (see data-licenses.md) |

## 3. Player infrastructure

Render player assets from `getChangeSet().newAssets` (or from `state.infrastructure`):

- `mode: 'site'` / `'roadside'`: place the model for `assetId` at `position`, rotated by
  `rotationDeg` around Y (Three.js `rotation.y = rotationDeg × π / 180`). `footprint` is the
  exact rotated ring, useful for a ground decal.
- `mode: 'road-retrofit'`: draw along `line` (the mapped road polyline), for example lane
  paint or tree rows.
- `mode: 'building-retrofit'` / `'facility-retrofit'`: decorate the mapped feature named in
  `modifiedFeatures` (solar panels on a roof, a ramp at a stop). Never edit the mapped geometry.
- `mode: 'proposed-road'`: draw the link's `line` as a new road.
- `origin: 'blueprint'`: workshop creations; `item.blueprint` holds the snapshot (base,
  components, stats) to compose a model from parts.
- `fictionalLocation: true`: the asset stands on a fictional zone or link.

Catalog asset ids follow `asset.<group>.<name>`, for example `asset.transit.bus-station`,
`asset.green.pocket-park`, `asset.roof.solar` and `asset.water.retention-pond`. Workshop bases
use `asset.workshop.base.<name>`. The full list is in `catalog/default-catalog.ts` and
`workshop/default-components.ts`.

`changedCells` lists the 25 m simulation cells affected, so heatmap overlays only need
refreshing there.

## 4. Placement interaction

1. While dragging, call `validatePlacement({ definitionId, position, rotationDeg })` on each
   pointer move (it is fast; simulation results are cached). Show the footprint (`footprint`),
   cost, maintenance and `predictedMetricChange`. On failure, show every `errors[i].message`.
2. On click, call `placeInfrastructure(sameRequest)`.
3. For retrofits, pick a feature (`featureAt`, or a raycast hit on a road or building id) and
   call `validatePlacement({ definitionId, targetFeatureId })`.
4. For roadside items, send the cursor position; the engine snaps and aligns the item.
5. Use `getInfrastructureCatalog()` to grey out items with `unavailableReason`.

## 5. HUD and screens

| UI | Source |
|---|---|
| Six metric gauges and tooltips | `calculateMetrics().metrics` and `.breakdowns[m]` (`summary`, `components`) |
| Budget, maintenance, energy | `state.budget`, `calculateMetrics().maintenancePerTurn`, `energyDemandMWh`, `renewableMWh` |
| Scenario selection (before a game) | `getAvailableScenarios()`: budgets, turns, income and `objectives[i].byDifficulty[d]` (`label`, `target`, `unit`) |
| Objectives panel | `getObjectiveProgress()` (`progress` 0–1, `condition.label`, `current` / `target`) |
| Turn summary | `advanceTurn().value.report` (income, maintenance, events with descriptions, status) |
| Charts over time | `state.history` (one snapshot per turn) |
| Item inspector | `calculateMetrics().items` (effectiveness and its explanation `note`) |
| End screen and share card | `generateCityReport()` (`score`, `achievements`, `shareCard`, `keyDecisions`) |
| Undo and redo buttons | `getHistoryStatus()` |
| Save and load menu | `listSaves()`, `saveGame(slot, label)`, `loadGame(slot)`, `exportGame()`, `importGame(json)` |

Always show the scenario's `assumptionNotes` and the simulation `disclaimer` somewhere
reachable (for example an "About this simulation" panel). Share cards must keep their
`attribution` line.

## 6. Overlays, effects, progression and sharing (web app)

| Feature | Source and rules |
|---|---|
| Analysis overlays (flood, coverage, build areas, transport) | Flood: `calculateMetrics().floodHotspots` (simulated). Coverage: effect `radiusM` of each placed item (catalog definition, upgrades' `extraEffects`, or the blueprint snapshot). Build areas: `getEditableZones()` (fictional zones, restricted mapped land). Transport: mapped `transitRoutes`, roads and stop POIs. Each legend states its provenance (Simulated, Game data or Mapped) and lists the values as text. |
| Rain, haze and vehicles | Decorative only, derived from engine state: rain while an active modifier raises `stormMultiplier`, haze from the Clean Air score and pollution events, vehicle density from `traffic.volumeCapacityRatio`. Cars follow mapped drivable roads on the left. They can be switched off (Layers, Settings) and stay still with reduced motion. |
| Impact dashboard (`#/impact`) | `calculateMetrics()`, `state.history`, `getObjectiveProgress()`, `generateCityReport()` (finances, items, designs, key decisions). One chart per measure, with a table view. |
| City report (`#/report`) | `generateCityReport()`. The picture is a frame of the live 3D view taken when the player leaves the map (kept in memory only), paired with the same view without the player's infrastructure for the before and after slider. Without one (for example after a reload) it shows the unbuilt neighbourhood and says so. |
| Report card | A 1200×630 PNG drawn on a canvas in the browser: branding, location, score, achievements, highlights, the simulation disclosure, OSM attribution and the creator credit. Nothing is uploaded and no public link exists; native sharing is offered only when `navigator.canShare({ files })` is true. |
| Progression | Best score, completion and plays per scenario and difficulty, copied from finished reports into local storage (`civis.records`). No personal data. |
| Saves | Manual slot per scenario or sandbox region (`game-<scenario>` / `game-sandbox-<region>`), an autosave after every change, export of the current game to JSON and import with the engine's validation. A reload on a game screen offers to continue the latest save in place. |

### Autosave

`src/engine-adapter/autosave.ts` listens to `engine.onChange` and saves after every committed
change: a new game, builds, upgrades, blueprints, turns, undo, redo, loads and imports. The engine
is created with `autosave: 'off'` because its own modes do not cover new games or undo, and use a
single slot.

- `auto-<scenario>` (or `auto-sandbox-<region>`): the current game. Each scenario and region has
  its own slot, so starting one game never replaces another.
- `prev-<scenario>`: when a different game takes over the same slot (a restart, an import, or an
  older manual save being opened), the progress already there is moved here first. One previous
  city is kept. If the browser has no room to keep it, the old city is left alone and the player
  is told that autosave is not working.

Unsaved Workshop drafts are not part of the game state: a design is kept once it is saved as a
blueprint. Two tabs playing the same scenario share a slot, and the last change wins.

### Loading and rendering cost

- Three.js is not needed to read any page. The landing page loads its 3D parts (`StageCanvas`,
  `TeaserCanvas`) after the text, and shows a picture of the same view until then. One canvas serves
  every chapter: scrolling moves the camera between the shots in `features/landing/shots.ts`.
- The still pictures in `src/assets/renders/` are taken from the game's own 3D view. After changing
  the scene, materials or map data, build with `--mode e2e`, serve the build, and run
  `npx tsx tools/renders.capture.ts <url>`.
- The shadow map is drawn once and again only when something that casts a shadow changes. New
  code that adds, moves or removes shadow casters must set `gl.shadowMap.needsUpdate = true`.
- Decorative animation uses `useAmbientFrame`, which asks for at most 30 frames per second in low
  quality (the automatic choice for phones). Camera moves are not capped.
- Panels are not blurred on touch devices.

### Social preview image

`apps/web/public/social-preview.png` (1200×630) is rendered from the real landing page:

```
cd apps/web
npx playwright test --config playwright.social.config.ts
```

Link-preview crawlers need absolute URLs. Set `VITE_SITE_URL` (the deployed address, ending
in `/`) when building so `og:image`, `twitter:image` and `og:url` become absolute. Without it the
relative path is kept and some services will show no image.
