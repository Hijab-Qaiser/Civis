/**
 * Deterministic interpretation of OpenStreetMap tags.
 *
 * Tag values are used when they parse and are plausible. Otherwise a documented, deterministic
 * estimate is used and the feature is flagged. Estimates are stylized gameplay approximations,
 * not survey data; see docs/geographic-data.md ("Estimated heights and widths").
 */
import type { HeightSource, QualityFlag, RoadClass, WidthSource } from '../types/region.ts';

/** Storey height used to convert levels to metres. */
export const METRES_PER_LEVEL = 3.2;
const MAX_PLAUSIBLE_HEIGHT_M = 400;
const MAX_PLAUSIBLE_LEVELS = 100;

/**
 * Parse an OSM height-like value ("12", "12 m", "12.5m", "40'", "40 ft", "10'6\"").
 * Returns metres, or null when the value is missing, unparsable or implausible.
 */
export function parseHeightValue(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const v = raw.trim().toLowerCase().replace(',', '.');
  let m = /^(\d+(?:\.\d+)?)\s*(m|metres|meters)?$/.exec(v);
  let metres: number | null = null;
  if (m) metres = Number(m[1]);
  else if ((m = /^(\d+(?:\.\d+)?)\s*(ft|feet|')$/.exec(v))) metres = Number(m[1]) * 0.3048;
  else if ((m = /^(\d+)'\s*(\d+(?:\.\d+)?)"$/.exec(v))) metres = Number(m[1]) * 0.3048 + Number(m[2]) * 0.0254;
  if (metres === null || !Number.isFinite(metres) || metres <= 0 || metres > MAX_PLAUSIBLE_HEIGHT_M) return null;
  return metres;
}

/** Parse building:levels-like values. Accepts non-negative integers or halves ("2", "2.5"). */
export function parseLevelsValue(raw: string | undefined, allowZero = false): number | null {
  if (raw === undefined) return null;
  const v = raw.trim();
  if (!/^\d+(\.5|\.0)?$/.test(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n > MAX_PLAUSIBLE_LEVELS || (n === 0 && !allowZero)) return null;
  return n;
}

/**
 * Default number of levels by building type, used only when no valid height/levels tag exists.
 * These are illustrative assumptions for a stylized 3D view of Lahore, not observations.
 */
export const DEFAULT_LEVELS_BY_TYPE: Readonly<Record<string, number>> = {
  house: 2,
  detached: 2,
  semidetached_house: 2,
  terrace: 2,
  residential: 3,
  apartments: 5,
  dormitory: 4,
  hotel: 6,
  commercial: 3,
  retail: 2,
  office: 5,
  supermarket: 2,
  industrial: 2,
  warehouse: 2,
  hospital: 4,
  school: 3,
  college: 3,
  university: 4,
  public: 3,
  government: 3,
  civic: 3,
  mosque: 2,
  church: 2,
  temple: 2,
  religious: 2,
  garage: 1,
  garages: 1,
  shed: 1,
  hut: 1,
  kiosk: 1,
  service: 1,
  construction: 1,
  ruins: 1,
  yes: 2,
};

const ROOF_LIKE = new Set(['roof', 'carport']);

export interface BuildingHeightResult {
  readonly height: number;
  readonly minHeight: number;
  readonly levels: number;
  readonly heightSource: HeightSource;
  readonly flags: QualityFlag[];
}

/** Resolve a building's height from its tags, falling back to a flagged estimate. */
export function resolveBuildingHeight(tags: Readonly<Record<string, string>>): BuildingHeightResult {
  const flags: QualityFlag[] = [];
  const type = tags['building'] ?? 'yes';

  const tagHeight = parseHeightValue(tags['height']);
  if (tags['height'] !== undefined && tagHeight === null) flags.push('invalidHeightTag');
  const tagLevels = parseLevelsValue(tags['building:levels']);
  if (tags['building:levels'] !== undefined && tagLevels === null) flags.push('invalidLevelsTag');

  const minHeightTag = parseHeightValue(tags['min_height']);
  const minLevelTag = parseLevelsValue(tags['building:min_level'], true);

  let height: number;
  let levels: number;
  let heightSource: HeightSource;
  if (tagHeight !== null) {
    height = tagHeight;
    levels = tagLevels ?? Math.max(1, Math.round(tagHeight / METRES_PER_LEVEL));
    heightSource = 'tag:height';
  } else if (tagLevels !== null) {
    levels = tagLevels;
    height = tagLevels * METRES_PER_LEVEL;
    heightSource = 'tag:building:levels';
  } else if (ROOF_LIKE.has(type)) {
    levels = 1;
    height = 4;
    heightSource = 'estimated';
    flags.push('heightEstimated');
  } else {
    levels = DEFAULT_LEVELS_BY_TYPE[type] ?? (DEFAULT_LEVELS_BY_TYPE['yes'] as number);
    height = levels * METRES_PER_LEVEL;
    heightSource = 'estimated';
    flags.push('heightEstimated');
  }

  let minHeight = 0;
  if (minHeightTag !== null) minHeight = minHeightTag;
  else if (minLevelTag !== null) minHeight = minLevelTag * METRES_PER_LEVEL;
  else if (ROOF_LIKE.has(type)) minHeight = 3;
  if (minHeight >= height) minHeight = 0;

  return { height: round2(height), minHeight: round2(minHeight), levels, heightSource, flags };
}

const ROAD_CLASSES: ReadonlySet<string> = new Set<RoadClass>([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'pedestrian',
  'footway',
  'cycleway',
  'path',
  'steps',
  'track',
  'busway',
]);

/** Highway values that are not part of the movement network (areas, proposals, etc.). */
const NON_NETWORK_HIGHWAYS = new Set([
  'proposed',
  'construction',
  'abandoned',
  'disused',
  'platform',
  'bus_stop',
  'elevator',
  'corridor',
  'rest_area',
  'services',
  'traffic_signals',
  'crossing',
  'street_lamp',
]);

export interface RoadClassification {
  readonly roadClass: RoadClass;
  readonly isLink: boolean;
}

/** Classify an OSM highway value; null if it is not a network way. */
export function classifyHighway(value: string | undefined): RoadClassification | null {
  if (value === undefined || NON_NETWORK_HIGHWAYS.has(value)) return null;
  if (value.endsWith('_link')) {
    const base = value.slice(0, -'_link'.length);
    if (ROAD_CLASSES.has(base)) return { roadClass: base as RoadClass, isLink: true };
  }
  if (ROAD_CLASSES.has(value)) return { roadClass: value as RoadClass, isLink: false };
  if (value === 'bridleway' || value === 'road') return { roadClass: 'other', isLink: false };
  return null;
}

/** Assumed carriageway width per lane, metres. */
export const LANE_WIDTH_M = 3.25;

/** Default total widths by class (metres), used when no width/lanes tag is usable. */
export const DEFAULT_ROAD_WIDTH_M: Readonly<Record<RoadClass, number>> = {
  motorway: 22,
  trunk: 20,
  primary: 16,
  secondary: 13,
  tertiary: 10,
  unclassified: 7,
  residential: 7,
  living_street: 5,
  service: 5,
  pedestrian: 6,
  footway: 2,
  cycleway: 2.5,
  path: 2,
  steps: 2,
  track: 3.5,
  busway: 7,
  other: 5,
};

export interface RoadWidthResult {
  readonly width: number;
  readonly widthSource: WidthSource;
  readonly lanes: number | null;
  readonly flags: QualityFlag[];
}

export function resolveRoadWidth(roadClass: RoadClass, isLink: boolean, tags: Readonly<Record<string, string>>): RoadWidthResult {
  const lanes = parseLevelsValue(tags['lanes']);
  const width = parseHeightValue(tags['width']);
  if (width !== null && width <= 60) return { width: round2(width), widthSource: 'tag:width', lanes, flags: [] };
  if (lanes !== null && Number.isInteger(lanes)) {
    return { width: round2(lanes * LANE_WIDTH_M), widthSource: 'tag:lanes', lanes, flags: [] };
  }
  const base = DEFAULT_ROAD_WIDTH_M[roadClass];
  return {
    width: isLink ? Math.min(base, 7) : base,
    widthSource: 'estimated',
    lanes: null,
    flags: ['widthEstimated'],
  };
}

/** Parse the OSM layer tag (integers -5..5); 0 when absent or invalid. */
export function parseLayer(raw: string | undefined): number {
  if (raw === undefined) return 0;
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= -5 && n <= 5 ? n : 0;
}

/** True for any value of bridge=* other than "no". */
export function isBridge(tags: Readonly<Record<string, string>>): boolean {
  const v = tags['bridge'];
  return v !== undefined && v !== 'no';
}

/** True for any value of tunnel=* other than "no", and for covered underpasses. */
export function isTunnel(tags: Readonly<Record<string, string>>): boolean {
  const v = tags['tunnel'];
  return v !== undefined && v !== 'no';
}

export function isOneway(tags: Readonly<Record<string, string>>, roadClass: RoadClass): boolean {
  const v = tags['oneway'];
  if (v === 'yes' || v === '1' || v === 'true' || v === '-1') return true;
  if (v === 'no') return false;
  return roadClass === 'motorway' || tags['junction'] === 'roundabout';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
