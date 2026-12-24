/**
 * Geometry primitives shared by the engine, the data pipeline and the frontend.
 *
 * Local metric frame (the frontend contract):
 *  - Unit: metre.
 *  - X axis: grid east. Z axis: grid south (so grid north is -Z). Y axis: up.
 *  - Origin: the region's origin, a whole-metre UTM 43N coordinate near the region centre.
 *  - "Grid north" is UTM 43N grid north. True north differs from it by the region's
 *    `gridConvergenceDeg` (about 0.37 degrees at Lahore); see RegionCrs.
 *
 * Rings and polylines are flat arrays [x0, z0, x1, z1, ...] to keep region files compact
 * and to map directly onto typed arrays. Rings are NOT closed (the first vertex is not
 * repeated). Outer rings wind counter-clockwise and holes clockwise when viewed from
 * above (looking down -Y, with north up and east right).
 */

/** Longitude, latitude in WGS84 degrees (EPSG:4326, lon first). */
export type LonLat = readonly [lon: number, lat: number];

/** A point in the local metric frame: x = metres east, z = metres south of the origin. */
export interface LocalPoint {
  readonly x: number;
  readonly z: number;
}

/** Flat ring: [x0, z0, x1, z1, ...]; implicitly closed, at least 3 vertices. */
export type FlatRing = readonly number[];

/** Polygon: outer ring followed by zero or more hole rings. */
export type PolygonRings = readonly FlatRing[];

/** Multipolygon: one or more polygons (each with its own holes). */
export type MultiPolygonRings = readonly PolygonRings[];

/** Flat polyline: [x0, z0, x1, z1, ...]; at least 2 vertices. */
export type FlatPolyline = readonly number[];

/** Axis-aligned bounds in the local metric frame. */
export interface Bounds2 {
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
}

/** Geographic bounding box in WGS84 degrees. */
export interface LonLatBounds {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}
