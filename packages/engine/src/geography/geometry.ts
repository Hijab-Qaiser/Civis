/**
 * Planar geometry helpers in the local metric frame (x = east, z = south).
 *
 * Orientation is always reported as seen from above with north up, i.e. in the
 * (east, north) = (x, -z) plane: a positive signed area means counter-clockwise.
 */
import type { Bounds2, FlatPolyline, FlatRing, MultiPolygonRings, PolygonRings } from '../types/geometry.ts';

const EPS = 1e-9;

function vx(flat: readonly number[], i: number): number {
  return flat[2 * i] as number;
}
function vz(flat: readonly number[], i: number): number {
  return flat[2 * i + 1] as number;
}

export function vertexCount(flat: readonly number[]): number {
  return flat.length >> 1;
}

/** Signed area in the (east, north) plane. Positive = counter-clockwise seen from above. */
export function ringSignedArea(ring: FlatRing): number {
  const n = vertexCount(ring);
  let sum = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    // east = x, north = -z
    sum += vx(ring, j) * -vz(ring, i) - vx(ring, i) * -vz(ring, j);
  }
  return sum / 2;
}

export function ringArea(ring: FlatRing): number {
  return Math.abs(ringSignedArea(ring));
}

/** Area of a polygon: outer ring minus holes. */
export function polygonArea(polygon: PolygonRings): number {
  let area = 0;
  polygon.forEach((ring, i) => {
    area += i === 0 ? ringArea(ring) : -ringArea(ring);
  });
  return Math.max(0, area);
}

export function multiPolygonArea(polygons: MultiPolygonRings): number {
  return polygons.reduce((sum, p) => sum + polygonArea(p), 0);
}

/** Reverse vertex order of a flat ring. */
export function reverseRing(ring: FlatRing): number[] {
  const out: number[] = [];
  for (let i = vertexCount(ring) - 1; i >= 0; i--) out.push(vx(ring, i), vz(ring, i));
  return out;
}

/** Outer ring counter-clockwise, holes clockwise (seen from above). */
export function orientPolygon(polygon: PolygonRings): number[][] {
  return polygon.map((ring, i) => {
    const ccw = ringSignedArea(ring) > 0;
    const wantCcw = i === 0;
    return ccw === wantCcw ? [...ring] : reverseRing(ring);
  });
}

export function emptyBounds(): { minX: number; minZ: number; maxX: number; maxZ: number } {
  return { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
}

export function boundsOf(...flats: readonly (readonly number[])[]): Bounds2 {
  const b = emptyBounds();
  for (const flat of flats) {
    for (let i = 0; i + 1 < flat.length; i += 2) {
      const x = flat[i] as number;
      const z = flat[i + 1] as number;
      if (x < b.minX) b.minX = x;
      if (x > b.maxX) b.maxX = x;
      if (z < b.minZ) b.minZ = z;
      if (z > b.maxZ) b.maxZ = z;
    }
  }
  return b;
}

export function unionBounds(a: Bounds2, b: Bounds2): Bounds2 {
  return {
    minX: Math.min(a.minX, b.minX),
    minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX),
    maxZ: Math.max(a.maxZ, b.maxZ),
  };
}

export function boundsIntersect(a: Bounds2, b: Bounds2): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}

export function boundsContainPoint(b: Bounds2, x: number, z: number): boolean {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

/**
 * Remove consecutive duplicate vertices (within `tolerance` metres). For rings, also drop a
 * closing vertex that repeats the first one.
 */
export function removeDuplicateVertices(flat: readonly number[], closed: boolean, tolerance = 1e-6): number[] {
  const out: number[] = [];
  for (let i = 0; i < vertexCount(flat); i++) {
    const x = vx(flat, i);
    const z = vz(flat, i);
    const n = out.length;
    if (n >= 2 && Math.abs((out[n - 2] as number) - x) <= tolerance && Math.abs((out[n - 1] as number) - z) <= tolerance) {
      continue;
    }
    out.push(x, z);
  }
  if (closed && out.length >= 4) {
    const n = out.length;
    if (Math.abs((out[0] as number) - (out[n - 2] as number)) <= tolerance && Math.abs((out[1] as number) - (out[n - 1] as number)) <= tolerance) {
      out.length = n - 2;
    }
  }
  return out;
}

/** Perpendicular distance from point p to segment ab. */
export function pointSegmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > EPS ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Douglas–Peucker simplification of an open polyline. Vertices for which `keep(i)` returns
 * true (e.g. road junctions) are always retained, and the first and last vertices are always
 * retained. Returns the indices of the retained vertices, in order.
 */
export function simplifyPolylineIndices(
  flat: FlatPolyline,
  tolerance: number,
  keep: (index: number) => boolean = () => false,
): number[] {
  const n = vertexCount(flat);
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const retained = new Uint8Array(n);
  retained[0] = 1;
  retained[n - 1] = 1;
  for (let i = 1; i < n - 1; i++) if (keep(i)) retained[i] = 1;

  const stack: [number, number][] = [];
  let start = 0;
  for (let i = 1; i < n; i++) {
    if (retained[i]) {
      stack.push([start, i]);
      start = i;
    }
  }
  while (stack.length > 0) {
    const [a, b] = stack.pop() as [number, number];
    let maxD = -1;
    let maxI = -1;
    for (let i = a + 1; i < b; i++) {
      const d = pointSegmentDistance(vx(flat, i), vz(flat, i), vx(flat, a), vz(flat, a), vx(flat, b), vz(flat, b));
      if (d > maxD) {
        maxD = d;
        maxI = i;
      }
    }
    if (maxI >= 0 && maxD > tolerance) {
      retained[maxI] = 1;
      stack.push([a, maxI], [maxI, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (retained[i]) out.push(i);
  return out;
}

export function pickVertices(flat: readonly number[], indices: readonly number[]): number[] {
  const out: number[] = [];
  for (const i of indices) out.push(vx(flat, i), vz(flat, i));
  return out;
}

/**
 * Simplify a closed ring with Douglas–Peucker, anchored at the vertex farthest from the first
 * vertex so the result does not depend on where the ring happened to start in the source.
 * Returns the original ring if simplification would leave fewer than 3 vertices.
 */
export function simplifyRing(ring: FlatRing, tolerance: number): number[] {
  const n = vertexCount(ring);
  if (n <= 4) return [...ring];
  let far = 0;
  let farD = -1;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(vx(ring, i) - vx(ring, 0), vz(ring, i) - vz(ring, 0));
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  // Open polyline 0..far..n-1..0 (closing back to vertex 0), keep vertex `far`.
  const open = [...ring, vx(ring, 0), vz(ring, 0)];
  const kept = simplifyPolylineIndices(open, tolerance, (i) => i === far);
  const result = pickVertices(open, kept.slice(0, -1));
  return vertexCount(result) >= 3 && ringArea(result) > EPS ? result : [...ring];
}

export function polylineLength(flat: FlatPolyline): number {
  let len = 0;
  for (let i = 1; i < vertexCount(flat); i++) {
    len += Math.hypot(vx(flat, i) - vx(flat, i - 1), vz(flat, i) - vz(flat, i - 1));
  }
  return len;
}

/** Even-odd point-in-ring test. Points exactly on an edge may report either result. */
export function pointInRing(x: number, z: number, ring: FlatRing): boolean {
  let inside = false;
  const n = vertexCount(ring);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = vx(ring, i);
    const zi = vz(ring, i);
    const xj = vx(ring, j);
    const zj = vz(ring, j);
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** True if the point lies inside the outer ring and outside every hole. */
export function pointInPolygon(x: number, z: number, polygon: PolygonRings): boolean {
  const [outer, ...holes] = polygon;
  if (!outer || !pointInRing(x, z, outer)) return false;
  return !holes.some((h) => pointInRing(x, z, h));
}

export function pointInMultiPolygon(x: number, z: number, polygons: MultiPolygonRings): boolean {
  return polygons.some((p) => pointInPolygon(x, z, p));
}

/** Distance from a point to the nearest edge of any ring, or to a polyline. */
export function distanceToFlat(x: number, z: number, flat: readonly number[], closed: boolean): number {
  const n = vertexCount(flat);
  if (n === 1) return Math.hypot(x - vx(flat, 0), z - vz(flat, 0));
  let best = Infinity;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % n;
    best = Math.min(best, pointSegmentDistance(x, z, vx(flat, i), vz(flat, i), vx(flat, j), vz(flat, j)));
  }
  return best;
}

/** Distance from a point to a multipolygon: 0 inside, else distance to the nearest edge. */
export function distanceToMultiPolygon(x: number, z: number, polygons: MultiPolygonRings): number {
  if (pointInMultiPolygon(x, z, polygons)) return 0;
  let best = Infinity;
  for (const p of polygons) for (const r of p) best = Math.min(best, distanceToFlat(x, z, r, true));
  return best;
}

/** A clipped vertex: `source` is the original vertex index, or null if created by clipping. */
export interface ClippedVertex {
  readonly x: number;
  readonly z: number;
  readonly source: number | null;
}

/**
 * Clip an open polyline to axis-aligned bounds (Liang–Barsky per segment). Returns the
 * pieces that lie inside, in order. Each vertex records which source vertex it came from so
 * that network node identities survive clipping; vertices created on the boundary have
 * `source: null`.
 */
export function clipPolylineToBounds(flat: FlatPolyline, b: Bounds2): ClippedVertex[][] {
  const pieces: ClippedVertex[][] = [];
  let current: ClippedVertex[] = [];
  const n = vertexCount(flat);
  const flush = () => {
    if (current.length >= 2) pieces.push(current);
    current = [];
  };
  for (let i = 0; i + 1 < n; i++) {
    const x0 = vx(flat, i);
    const z0 = vz(flat, i);
    const x1 = vx(flat, i + 1);
    const z1 = vz(flat, i + 1);
    const dx = x1 - x0;
    const dz = z1 - z0;
    let t0 = 0;
    let t1 = 1;
    const p = [-dx, dx, -dz, dz];
    const q = [x0 - b.minX, b.maxX - x0, z0 - b.minZ, b.maxZ - z0];
    let rejected = false;
    for (let k = 0; k < 4; k++) {
      const pk = p[k] as number;
      const qk = q[k] as number;
      if (Math.abs(pk) < EPS) {
        if (qk < 0) {
          rejected = true;
          break;
        }
      } else {
        const t = qk / pk;
        if (pk < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
      }
    }
    if (rejected || t0 > t1) {
      flush();
      continue;
    }
    const start: ClippedVertex = t0 <= 0 ? { x: x0, z: z0, source: i } : { x: x0 + t0 * dx, z: z0 + t0 * dz, source: null };
    const end: ClippedVertex = t1 >= 1 ? { x: x1, z: z1, source: i + 1 } : { x: x0 + t1 * dx, z: z0 + t1 * dz, source: null };
    if (current.length === 0) current.push(start);
    else if (t0 > 0) {
      flush();
      current.push(start);
    }
    current.push(end);
    if (t1 < 1) flush();
  }
  flush();
  return pieces.filter((piece) => {
    const a = piece[0] as ClippedVertex;
    return piece.some((v) => Math.hypot(v.x - a.x, v.z - a.z) > EPS);
  });
}

/** Round every coordinate to a fixed number of decimals (default: centimetres). */
export function roundFlat(flat: readonly number[], decimals = 2): number[] {
  const f = 10 ** decimals;
  return flat.map((v) => Math.round(v * f) / f);
}

export interface SegmentIntersection {
  readonly x: number;
  readonly z: number;
  /** Parameter along the first segment (0..1). */
  readonly t: number;
  /** Parameter along the second segment (0..1). */
  readonly u: number;
}

/** Intersection point of segments ab and cd, or null when they do not meet (parallel segments return null). */
export function segmentIntersection(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, dx: number, dz: number,
): SegmentIntersection | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < EPS) return null;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { x: ax + t * rX, z: az + t * rZ, t, u };
}

/**
 * Rectangle footprint centred on (x, z), `width` along local x and `depth` along local z
 * before rotation. `rotationDeg` follows Three.js Object3D.rotation.y: positive rotates
 * counter-clockwise when viewed from above. Returns a CCW ring (seen from above).
 */
export function rectangleFootprint(x: number, z: number, width: number, depth: number, rotationDeg: number): number[] {
  const t = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const hw = width / 2;
  const hd = depth / 2;
  // Corners in (x, z) before rotation, CCW seen from above: SW, SE, NE, NW with z = south.
  const corners: [number, number][] = [
    [-hw, hd],
    [hw, hd],
    [hw, -hd],
    [-hw, -hd],
  ];
  const out: number[] = [];
  for (const [px, pz] of corners) out.push(x + px * c + pz * s, z - px * s + pz * c);
  return out;
}

export function ringEdgesIntersect(a: FlatRing, b: FlatRing): boolean {
  const na = vertexCount(a);
  const nb = vertexCount(b);
  for (let i = 0; i < na; i++) {
    const i2 = (i + 1) % na;
    for (let j = 0; j < nb; j++) {
      const j2 = (j + 1) % nb;
      if (segmentIntersection(vx(a, i), vz(a, i), vx(a, i2), vz(a, i2), vx(b, j), vz(b, j), vx(b, j2), vz(b, j2))) return true;
    }
  }
  return false;
}

/**
 * True when a simple ring (e.g. a footprint) overlaps the solid part of a polygon with holes.
 * A footprint that lies entirely inside a hole (courtyard) does not overlap.
 */
export function ringOverlapsPolygon(ring: FlatRing, polygon: PolygonRings): boolean {
  const [outer, ...holes] = polygon;
  if (!outer) return false;
  if (ringEdgesIntersect(ring, outer)) return true;
  for (const h of holes) if (ringEdgesIntersect(ring, h)) return true;
  // No edge crossings: either disjoint, one inside the other, or the ring sits in a hole.
  const rx = vx(ring, 0);
  const rz = vz(ring, 0);
  if (pointInPolygon(rx, rz, polygon)) return true;
  if (pointInRing(vx(outer, 0), vz(outer, 0), ring)) return true; // polygon inside the ring
  return false;
}

export function ringOverlapsMultiPolygon(ring: FlatRing, polygons: MultiPolygonRings): boolean {
  return polygons.some((p) => ringOverlapsPolygon(ring, p));
}

/** Minimum distance between a ring and a polyline (0 when they touch or overlap). */
export function ringPolylineDistance(ring: FlatRing, line: FlatPolyline): number {
  const nr = vertexCount(ring);
  const nl = vertexCount(line);
  let best = Infinity;
  for (let j = 0; j + 1 < nl; j++) {
    for (let i = 0; i < nr; i++) {
      const i2 = (i + 1) % nr;
      if (segmentIntersection(vx(ring, i), vz(ring, i), vx(ring, i2), vz(ring, i2), vx(line, j), vz(line, j), vx(line, j + 1), vz(line, j + 1))) return 0;
    }
  }
  for (let j = 0; j < nl; j++) {
    if (pointInRing(vx(line, j), vz(line, j), ring)) return 0;
    best = Math.min(best, distanceToFlat(vx(line, j), vz(line, j), ring, true));
  }
  for (let i = 0; i < nr; i++) best = Math.min(best, distanceToFlat(vx(ring, i), vz(ring, i), line, false));
  return best;
}

/** Evenly spaced sample points along a polyline (at least the two ends). */
export function samplePolyline(line: FlatPolyline, spacing: number): [number, number][] {
  const n = vertexCount(line);
  const out: [number, number][] = [];
  if (n === 0) return out;
  out.push([vx(line, 0), vz(line, 0)]);
  let carry = 0;
  for (let i = 1; i < n; i++) {
    const ax = vx(line, i - 1);
    const az = vz(line, i - 1);
    const len = Math.hypot(vx(line, i) - ax, vz(line, i) - az);
    let d = spacing - carry;
    while (d <= len) {
      const t = d / len;
      out.push([ax + (vx(line, i) - ax) * t, az + (vz(line, i) - az) * t]);
      d += spacing;
    }
    carry = len - (d - spacing);
  }
  const last: [number, number] = [vx(line, n - 1), vz(line, n - 1)];
  const prev = out[out.length - 1] as [number, number];
  if (Math.hypot(prev[0] - last[0], prev[1] - last[1]) > 1e-6) out.push(last);
  return out;
}
