/**
 * Region and dataset configuration for the Lahore data pipeline.
 *
 * Region centres are derived from OpenStreetMap features (looked up with Nominatim on
 * 2026-12-22 and cross-checked against independent references in tests):
 *  - Gulberg – Liberty: the Liberty Market landuse=commercial way 905333178 centroid
 *    (74.3447061, 31.5103226), moved 400 m on a bearing of 30° (towards the better-mapped
 *    blocks to the north-east), with a 1.2 km square. This keeps Liberty Market and the
 *    Liberty Roundabout whole (see docs/geographic-data.md, "Boundary selection").
 *  - Lakshmi Chowk: junction node 3222598060 on Abbott Road (1.0 km square, unchanged).
 *  - Kalma Chowk: highway=secondary_link way 1381843169 next to the mapped underpass,
 *    with a 1.5 km square (more mapped coverage than 1.0 km, no overlap with Gulberg).
 *
 * Edit `center`/`sizeM` to change a region; the pipeline is fully reproducible from this file.
 */
import type { LonLat, ManifestRegion } from '../../packages/engine/src/index.ts';

export interface RegionConfig {
  readonly regionId: string;
  readonly name: string;
  readonly description: string;
  readonly intendedScenario: ManifestRegion['intendedScenario'];
  readonly center: LonLat;
  /** Edge length of the playable square in metres (UTM grid-aligned). */
  readonly sizeM: number;
  /** Coverage notes written by a person after inspecting the data. */
  readonly manualNotes: readonly string[];
}

export const DATASET = {
  /** Bump when the source extract, region bounds or the pipeline output format change. */
  version: 'lahore-osm-20261221-v2',
  sourceName: 'Geofabrik OpenStreetMap extract: Pakistan',
  sourceFile: 'pakistan-261221.osm.pbf',
  sourceUrl: 'https://download.geofabrik.de/asia/pakistan-261221.osm.pbf',
  md5Url: 'https://download.geofabrik.de/asia/pakistan-261221.osm.pbf.md5',
} as const;

export const REGIONS: readonly RegionConfig[] = [
  {
    regionId: 'gulberg-liberty',
    name: 'Gulberg – Liberty Market',
    description:
      'Commercial core of Gulberg III around the Liberty Market roundabout. Used by the hypothetical Clean Air scenario.',
    intendedScenario: 'clean-air',
    center: [74.346794, 31.513461],
    sizeM: 1200,
    manualNotes: [],
  },
  {
    regionId: 'lakshmi-chowk',
    name: 'Lakshmi Chowk',
    description:
      'Dense older urban fabric around Lakshmi Chowk (Abbott Road / McLeod Road). Used by the hypothetical Floodproof scenario; rainfall and flooding are simulated, not measured.',
    intendedScenario: 'floodproof',
    center: [74.3247254, 31.5671925],
    sizeM: 1000,
    manualNotes: [],
  },
  {
    regionId: 'kalma-chowk',
    name: 'Kalma Chowk',
    description:
      'Junction of Ferozepur Road and Main Boulevard Gulberg / Garden Town with a mapped underpass. Used by the hypothetical Gridlock scenario; demand and congestion are simulated.',
    intendedScenario: 'gridlock',
    center: [74.3314138, 31.5043561],
    sizeM: 1500,
    manualNotes: [],
  },
];

/** Simplification tolerances (metres) applied after projection. */
export const SIMPLIFY_TOLERANCE_M = {
  building: 0.3,
  area: 0.5,
  line: 0.5,
} as const;

/** Extra margin (metres) around each square for the osmium extract, so edge features are complete. */
export const EXTRACT_MARGIN_M = 150;

/** OSM tags kept on features. Everything else is dropped. */
export const KEPT_TAGS: ReadonlySet<string> = new Set([
  'name',
  'name:en',
  'name:ur',
  'highway',
  'building',
  'building:levels',
  'building:min_level',
  'height',
  'min_height',
  'amenity',
  'shop',
  'leisure',
  'landuse',
  'natural',
  'water',
  'waterway',
  'railway',
  'surface',
  'lanes',
  'maxspeed',
  'oneway',
  'junction',
  'bridge',
  'tunnel',
  'layer',
  'width',
  'sidewalk',
  'cycleway',
  'busway',
  'public_transport',
  'bus',
  'route',
  'ref',
  'operator',
  'network',
  'wheelchair',
  'crossing',
  'access',
  'service',
  'wikidata',
  'wikipedia',
  'religion',
]);
