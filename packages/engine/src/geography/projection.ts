/**
 * Geographic <-> local metric conversions.
 *
 * Projection maths is delegated to proj4js (a port of PROJ), configured for WGS 84 / UTM
 * zone 43N (EPSG:32643), which contains all of Lahore (72°E–78°E). The engine then shifts
 * UTM coordinates to a whole-metre local origin and flips northing so that the local frame
 * matches the frontend contract: x = east, z = south, y = up (see types/geometry.ts).
 *
 * Accuracy is tested against independent reference values produced by PROJ's `cs2cs`.
 */
import proj4 from 'proj4';
import type { LocalPoint, LonLat } from '../types/geometry.ts';

export const WGS84_DEFINITION = '+proj=longlat +datum=WGS84 +no_defs +type=crs';
export const UTM43N_DEFINITION = '+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs +type=crs';
export const UTM43N_CODE = 'EPSG:32643' as const;

const utmConverter = proj4(WGS84_DEFINITION, UTM43N_DEFINITION);

/** Validity window for this projection in this project: the UTM 43N zone, northern hemisphere. */
const ZONE_WEST = 72;
const ZONE_EAST = 78;

export interface ProjectedPoint {
  readonly easting: number;
  readonly northing: number;
}

export class CoordinateError extends Error {
  override readonly name = 'CoordinateError';
}

function assertLonLat(lonLat: LonLat): void {
  const [lon, lat] = lonLat;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new CoordinateError(`Longitude/latitude must be finite numbers, got [${lon}, ${lat}]`);
  }
  if (lon < ZONE_WEST || lon > ZONE_EAST || lat < 0 || lat > 84) {
    throw new CoordinateError(
      `[${lon}, ${lat}] is outside UTM zone 43N (${ZONE_WEST}°E–${ZONE_EAST}°E, 0°–84°N)`,
    );
  }
}

/** WGS84 lon/lat -> UTM 43N easting/northing in metres. */
export function toUtm43N(lonLat: LonLat): ProjectedPoint {
  assertLonLat(lonLat);
  const [easting, northing] = utmConverter.forward([lonLat[0], lonLat[1]]);
  return { easting: easting as number, northing: northing as number };
}

/** UTM 43N easting/northing in metres -> WGS84 lon/lat. */
export function fromUtm43N(point: ProjectedPoint): LonLat {
  if (!Number.isFinite(point.easting) || !Number.isFinite(point.northing)) {
    throw new CoordinateError(
      `Easting/northing must be finite numbers, got [${point.easting}, ${point.northing}]`,
    );
  }
  const [lon, lat] = utmConverter.inverse([point.easting, point.northing]);
  return [lon as number, lat as number];
}

/** The whole-metre UTM origin nearest to a geographic point. */
export function originForCenter(center: LonLat): ProjectedPoint {
  const p = toUtm43N(center);
  return { easting: Math.round(p.easting), northing: Math.round(p.northing) };
}

export interface LocalProjection {
  readonly origin: ProjectedPoint;
  readonly originLonLat: LonLat;
  /** WGS84 lon/lat -> local metres (x east, z south). */
  toLocal(lonLat: LonLat): LocalPoint;
  /** Local metres -> WGS84 lon/lat. */
  toGeographic(point: LocalPoint): LonLat;
  /** UTM 43N metres -> local metres. */
  projectedToLocal(point: ProjectedPoint): LocalPoint;
  /** Local metres -> UTM 43N metres. */
  localToProjected(point: LocalPoint): ProjectedPoint;
  /**
   * Clockwise angle (degrees) from grid north to true north at the origin. Rotate a
   * true-north-up compass by this angle to align it with the local frame.
   */
  readonly gridConvergenceDeg: number;
}

/** Create the local frame for a region from its whole-metre UTM origin. */
export function createLocalProjection(origin: ProjectedPoint): LocalProjection {
  if (!Number.isInteger(origin.easting) || !Number.isInteger(origin.northing)) {
    throw new CoordinateError('Local origin must be whole UTM metres');
  }
  const originLonLat = fromUtm43N(origin);

  const projectedToLocal = (p: ProjectedPoint): LocalPoint => ({
    x: p.easting - origin.easting,
    z: -(p.northing - origin.northing),
  });
  const localToProjected = (p: LocalPoint): ProjectedPoint => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) {
      throw new CoordinateError(`Local point must be finite, got [${p.x}, ${p.z}]`);
    }
    return { easting: origin.easting + p.x, northing: origin.northing - p.z };
  };

  // Grid convergence: direction of true north (a small step north along the meridian),
  // measured clockwise from grid north (-Z).
  const north = projectedToLocal(toUtm43N([originLonLat[0], originLonLat[1] + 0.001]));
  const gridConvergenceDeg = (Math.atan2(north.x, -north.z) * 180) / Math.PI;

  return {
    origin: { easting: origin.easting, northing: origin.northing },
    originLonLat,
    toLocal: (lonLat) => projectedToLocal(toUtm43N(lonLat)),
    toGeographic: (point) => fromUtm43N(localToProjected(point)),
    projectedToLocal,
    localToProjected,
    gridConvergenceDeg,
  };
}

/** Great-circle (haversine) distance in metres, for independent cross-checks. */
export function haversineMetres(a: LonLat, b: LonLat): number {
  const R = 6_371_008.8;
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLon = (b[0] - a[0]) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
