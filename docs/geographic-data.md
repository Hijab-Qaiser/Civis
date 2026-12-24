# Geographic data: acquisition, preparation and contract

Status: **final for dataset `lahore-osm-20261221-v2`.** Region boundaries were approved after
Phase B1: the Liberty box was moved north-east, Lakshmi Chowk was kept, and Kalma Chowk was
enlarged to 1.5 km (see §3).

## 1. Source

| Item | Value |
|---|---|
| Source | Geofabrik OpenStreetMap extract for Pakistan |
| File | `pakistan-261221.osm.pbf` (159,067,686 bytes) |
| URL | https://download.geofabrik.de/asia/pakistan-261221.osm.pbf |
| MD5 | `1b40ded774b43e6508805d0ac32ca286` (matches Geofabrik's `.md5`) |
| SHA-256 | `2cebdf8a93e78ed6d9f9a3938a9350b1ab5dbeea327aed157899ff31d1e3c828` |
| OSM data timestamp | 2026-12-21T21:22:51Z (PBF header `osmosis_replication_timestamp`) |
| License | ODbL v1.0, © OpenStreetMap contributors (see `docs/data-licenses.md`) |
| Dataset version | `lahore-osm-20261221-v2` (v1 was the provisional B1 boundary set) |

The raw extract lives in `data/raw/` and is git-ignored. Only the compact region files are
committed. Geofabrik may remove older dated snapshots. If this exact file can no longer be
downloaded, use a newer snapshot, bump `DATASET.version` in
`scripts/prepare-lahore-data/config.ts`, and re-run the pipeline. Saves that refer to the old
dataset version are then rejected with `INCOMPATIBLE_MAP_VERSION`, unless the frontend
registers a dataset migration (`EngineOptions.datasetMigrations`).

## 2. Reproducible preparation

All steps are offline after the download. Commands are run from the repository root.

```sh
# 1. Download the pinned extract and its checksum (about 152 MB, once)
curl -fL -o data/raw/pakistan-261221.osm.pbf     https://download.geofabrik.de/asia/pakistan-261221.osm.pbf
curl -fL -o data/raw/pakistan-261221.osm.pbf.md5 https://download.geofabrik.de/asia/pakistan-261221.osm.pbf.md5

# 2. Tooling: Node dependencies and an isolated Python venv (pyosmium + pyproj, pinned)
npm install
python -m venv data/work/.venv
data/work/.venv/Scripts/python -m pip install -r scripts/prepare-lahore-data/requirements.txt   # Windows
# data/work/.venv/bin/python -m pip install -r scripts/prepare-lahore-data/requirements.txt     # macOS / Linux

# 3. Verify the checksum, extract, build region files and the manifest (about 5 minutes)
npm run data:prepare
#    ...or rebuild from an existing extraction only:
npm run data:prepare -- --skip-extract

# 4. Regenerate independent reference data (only after changing region bounds)
data/work/.venv/Scripts/python -I scripts/prepare-lahore-data/make_proj_reference.py data/lahore/manifest.json packages/engine/tests/fixtures/proj-reference.json
npm run data:reference          # one-off Wikidata query (CC0), 3 requests

# 5. Optional diagnostic: building coverage on a 250 m grid across Lahore
data/work/.venv/Scripts/python -I scripts/prepare-lahore-data/coverage_scan.py data/raw/pakistan-261221.osm.pbf data/lahore/manifest.json data/work/coverage-250m.json 250

# 6. Regenerate the fictional gameplay sites and the frontend sample (after any region change)
npx tsx scripts/design-sites.ts
npx tsx scripts/make-render-sample.ts

# 7. Diagnostic: reconcile building counts with the independent scan and summarise height tags
npx tsx scripts/prepare-lahore-data/reconcile-counts.ts

# 8. Verify
npm test
```

Set `CIVIS_PYTHON` to use a different Python interpreter.

**Tooling note.** The original plan used osmium-tool in Docker. Docker Desktop 4.20 on the
development machine could not start its engine (client connections timed out on every engine
pipe), so the pipeline uses **pyosmium 4.4.0**. pyosmium is the official Python binding to
**libosmium**, the same C++ library that osmium-tool is built on. Its `BackReferenceWriter`
produces the same reference-complete extract as `osmium extract --strategy smart`, and its
area assembler builds multipolygons (with holes) exactly as `osmium export` does.

### Pipeline stages

| Stage | File | What it does |
|---|---|---|
| Configure | `scripts/prepare-lahore-data/config.ts` | Region centres, sizes, dataset pin, simplification tolerances, tag allowlist |
| Extract | `extract_regions.py` | Pass 1 selects nodes inside each box (plus 150 m margin), ways that touch them, and multipolygon and public-transport route relations with a selected member, then writes a reference-complete PBF. Pass 2 assembles areas and writes a GeoJSON text sequence and `relations.json` per region. Lines carry `@way_nodes` for topology. |
| Build | `build-region.ts`, `road-network.ts` | Classify, project, clean, orient, simplify, clip, derive topology, attach provenance (pure TypeScript, unit-tested) |
| Write | `index.ts`, `gaps.ts` | Region files, source-sample checks, manifest with sizes, hashes, stats and coverage notes |

## 3. Regions

Each region is a square **aligned to the UTM 43N grid**. Corners (WGS84) are listed in
`data/lahore/manifest.json`.

| Region | Scenario | Size | Centre (lon, lat) | Envelope W, S, E, N | How the centre was chosen |
|---|---|---|---|---|---|
| `gulberg-liberty` | Clean Air | 1.2 km | 74.346794, 31.513461 | 74.340437, 31.508012, 74.353150, 31.518903 | Liberty Market (landuse way 905333178) moved 400 m on bearing 30° for better building coverage; the market and roundabout stay inside |
| `lakshmi-chowk` | Floodproof | 1.0 km | 74.3247254, 31.5671925 | 74.319422, 31.562657, 74.330024, 31.571735 | Junction node 3222598060 (Abbott Road), unchanged |
| `kalma-chowk` | Gridlock | 1.5 km | 74.3314138, 31.5043561 | 74.323463, 31.497548, 74.339354, 31.511163 | Way 1381843169 beside the mapped underpass, enlarged from 1 km |

### Coverage (measured on v2)

| Region | Buildings | Mapped heights | Footprint cover | Roads | Road nodes | Bridges / tunnels | Green | Water | Rail | Transit routes | POIs | Raw / gzip |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gulberg-liberty | 466 | 420 (90%) | 21% | 126 segments, 25.1 km | 229 | 7 / 0 | 11 | 0 | 0 | 0 | 58 | 319 KB / 55 KB |
| lakshmi-chowk | 113 (4 with courtyards) | 2 (2%) | 10% | 454 segments, 34.9 km | 834 | 2 / 0 | 20 | 0 | 4 (Orange Line) | 2 | 33 | 363 KB / 57 KB |
| kalma-chowk | 113 (2 with courtyards) | 5 (4%) | 4% | 340 segments, 54.2 km | 545 | 5 / 7 | 11 | 0 | 0 | 1 (Metro Bus) | 50 | 290 KB / 49 KB |

All three files are far below the provisional mobile budget (≤ 600 KB gzip per region). The
budget is provisional until measured on real mobile browsers.

**Building coverage in OpenStreetMap is sparse across Lahore** (about 28,300 mapped buildings
within 74.15–74.55°E, 31.35–31.70°N). No artificial buildings were added. Unmapped buildings
are simply absent, and the region metadata (`knownGaps`) says so.

### Count reconciliation (`reconcile-counts.ts`)

An independent scan (`coverage_scan.py`, which shares no code with the pipeline) counts
building *ways* whose *first node* lies in each region's lon/lat envelope. The pipeline keeps
every building way or multipolygon relation whose footprint touches the grid-aligned square.
Every difference is explained:

| Region | Pipeline | Scan | Pipeline only | Scan only |
|---|---|---|---|---|
| gulberg-liberty | 466 | 456 | 10 edge-crossing ways whose first node is outside the envelope | 0 |
| lakshmi-chowk | 113 | 104 | 5 multipolygon relations (the scan counts ways only) + 5 edge-crossing ways | 1 (`osm:w904372933`: first node in the envelope, footprint outside the square) |
| kalma-chowk | 113 | 111 | 2 multipolygon relations + 1 edge-crossing way | 1 (`osm:w511957957`, same reason) |

### Height statistics

| Region | `height` tags (valid) | `building:levels` tags (valid) | Height source used |
|---|---|---|---|
| gulberg-liberty | 6 (6) | 417 (416) | 6 height, 414 levels, 46 estimated |
| lakshmi-chowk | 0 | 2 (2) | 2 levels, 111 estimated |
| kalma-chowk | 5 (5) | 3 (3) | 5 height, 108 estimated |

In Gulberg the levels are mostly 2 (366 buildings), with 1 to 8 levels in total. One
`building:levels` value is text ("Burhan Mosque"); it is rejected and flagged
`invalidLevelsTag`. Estimated heights are deterministic by building type and flagged
`heightEstimated`. The frontend should render them visibly as estimates, for example with a
legend or a lighter style.

## 3a. Fictional gameplay overlays (not map data)

These are generated by `scripts/design-sites.ts` from the mapped data, frozen as
`packages/engine/src/scenarios/sites/<region>.sites.json`, and always flagged
`fictional: true` with an explanatory `note`. They are gameplay constructs, not claims about
the real places.

- **Intervention zones.** Squares (49, 74 or 99 m) where **no** buildings, roads, railways,
  water, parks or restricted land use are mapped, checked exactly against the geometry. This
  does **not** mean the land is vacant or available. Gulberg has 10 zones (5 large), Lakshmi
  3 (1 large) and Kalma 10 (10 large). Up to 4 per region are reserved within 15 m of an
  at-grade main road, so stations have sites.
- **Proposed road links.** Straight links of 60–260 m between two at-grade public-street
  nodes, where the current network route is at least 2.5 times longer. They avoid
  buildings (3 m clearance), water, parks, railways and other roads. Gulberg has 4, Lakshmi 5
  and Kalma 5. They remove detours of 411–1,209 m. They are not real or planned roads.
- **Flood hotspots.** Chosen by the simulation where mapped surfaces are most impervious
  (see [simulation-rules.md](simulation-rules.md)). They are flagged `simulated` and are not
  surveyed flood locations.
- **Sandbox extension zones.** Optional fictional build areas added beside the mapped square
  in sandbox mode.

## 4. Coordinate contract

- **Stored geographic reference:** WGS84 lon/lat (EPSG:4326) for region corners, origin and
  manifest centres.
- **Projected CRS:** WGS 84 / UTM zone 43N (EPSG:32643), computed with **proj4js** at runtime.
  Accuracy is tested against **PROJ 9.5.1** (via pyproj 3.7.2), an independent implementation,
  at 80 points: forward error < 1 mm, inverse error < 1e-8°.
- **Local frame (frontend contract):** metres, **X = grid east, Y = up, Z = grid south**
  (grid north is −Z). Origin = region centre rounded to whole UTM metres
  (`crs.originProjected`). `x = E − E0`, `z = −(N − N0)`.
- **True north vs grid north:** `crs.gridConvergenceDeg` (≈ +0.34° at Lahore) is the clockwise
  angle from grid north to true north. A compass needle should be rotated by it.
- **Rings and polylines:** flat arrays `[x0, z0, x1, z1, …]`, centimetre precision. Rings are
  not closed. Outer rings run counter-clockwise and holes clockwise, seen from above with
  north up.
- **Terrain:** flat (y = 0). No elevation data is included.

Engine API: `createLocalProjection(origin)` gives you `toLocal([lon, lat])` and
`toGeographic({x, z})`. `toUtm43N` and `fromUtm43N` are also exported. Out-of-zone or
non-finite input throws `CoordinateError`.

## 5. Features and processing rules

| Layer | Source tags | Processing |
|---|---|---|
| Buildings | `building=*` (not `no`) on closed ways and multipolygon relations | Holes and multiple parts preserved. Simplified at 0.3 m. Kept **whole** if they touch the square, and flagged `crossesRegionBoundary` if they extend past it. |
| Roads | `highway=*` network values (motorway … steps, busway, `*_link`) | Clipped to the square, with `boundary` nodes at cuts. Simplified at 0.5 m between network nodes. `oneway=-1` is reversed to the travel direction. |
| Green areas | leisure park/garden/playground/pitch/…, landuse grass/forest/cemetery/…, natural wood/scrub/grassland | Clipped (polygon-clipping), simplified at 0.5 m |
| Water areas | natural=water, water=*, landuse reservoir/basin | Clipped (none mapped in the current regions) |
| Waterways | waterway river/canal/drain/ditch/stream | Clipped (none mapped in the current regions) |
| Land use | landuse residential/commercial/retail/industrial/religious/education; institutional amenities | Clipped |
| Railways | railway rail/light_rail/subway/tram/monorail | Clipped; layer, bridge and tunnel kept |
| POIs | bus stops, stations, schools, hospitals, places of worship, markets, crossings, signals, … | Points inside the square. Area POIs use an interior label point. |
| Transit routes | `type=route` relations (bus, subway, …) | Linked to in-region road or railway feature ids and stop POIs |

Stable ids: `osm:w123` (way), `osm:r456` (relation), `osm:n789` (node); `:pK` for clipped
pieces, `:poi` for area-derived POIs.

### Road topology and grade separation

- Ways connect **only through shared OSM node ids**. Geometric crossings never create
  junctions. Mapped flyovers, underpasses and the Metro Bus and Orange Line structures
  therefore do not connect to the roads they pass over or under. This is tested on the real
  Kalma Chowk data, where tunnel and bridge segments cross surface roads.
- Effective level = `layer` tag, otherwise +1 for bridges and −1 for tunnels, otherwise 0.
- A node shared **mid-way** by two ways on different levels is treated as a mapping error. It
  becomes separate per-level nodes flagged `suspectLevelConnection` and is not connected. A
  ramp that **ends** on another level's node still connects. No such nodes exist in the
  current regions.

### Estimated heights and widths (assumptions, not survey data)

- Height = `height` tag when valid (metres, feet, or feet-inches; 0–400 m). Otherwise
  `building:levels × 3.2 m`. Otherwise a **deterministic estimate by building type**
  (`DEFAULT_LEVELS_BY_TYPE` in `packages/engine/src/geography/osm-tags.ts`, e.g. house 2,
  apartments 5, commercial 3, unspecified 2 levels), flagged `heightEstimated`. Invalid tags
  add `invalidHeightTag` or `invalidLevelsTag`.
- Roofs and carports are canopies from 3 m to 4 m (estimated).
- Road width = `width` tag, otherwise `lanes × 3.25 m`, otherwise a class default
  (`DEFAULT_ROAD_WIDTH_M`), flagged `widthEstimated`.

## 6. Accuracy checks (automated, `packages/engine/tests/integration/lahore-data.test.ts`)

1. **Projection:** proj4js against PROJ (pyproj) at 80 points: < 1 mm.
2. **Geometry preservation:** sampled original OSM vertices (lon/lat, before any processing;
   `data/lahore/checks/*.source-samples.json`) lie within the simplification tolerance plus
   rounding (≤ 0.32 m buildings, ≤ 0.52 m roads) of the converted features.
3. **Independent landmarks:** five Wikidata (CC0) coordinates lie within 40 m of the matching
   OSM features: Smart Hotel and Heritage Luxury Suites (Gulberg), "Lakshmi" (Lakshmi Chowk),
   Kalma Chowk Flyover and Kalma Underpass (Kalma Chowk). The pairs were re-curated against
   the v2 boundaries; United Christian Hospital, used for v1, lies outside the moved Gulberg
   square. The curated pairs are in `data/lahore/reference/landmark-checks.json`.
4. **Structure:** winding, bbox and topology consistency, unique ids, provenance flags
   (`validateRegionFile`).

## 7. Known limitations

- OSM coverage is volunteer-mapped and uneven. Absent buildings, footpaths or drains are
  unmapped, not verified as absent. Building footprints cover only 4% of the Kalma Chowk
  square and 10% of Lakshmi Chowk.
- Most heights outside Gulberg and most road widths are estimates.
- No water bodies or drains are mapped in any current region. Floodproof hazards are
  entirely simulated.
- Large polygons whose outlines lie wholly outside the extract box (for example a land-use
  area enclosing a region) are not captured.
- Terrain is flat. Nothing in the dataset is a measured environmental, traffic, flood or
  demographic value.
