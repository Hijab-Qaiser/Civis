/**
 * Road ribbons from the real OpenStreetMap network.
 *
 * Each road is a flat ribbon of its (mapped or estimated) width along its exact polyline.
 * Bridges become raised decks; their ends ramp down only where they meet an at-grade road, so
 * multi-segment flyovers stay continuous. Tunnels are kept separate and drawn ghosted at grade.
 * Grade separation is never "fixed": roads only connect where the data says they do.
 */
import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { RegionFile, RoadClass, RoadFeature } from '@civis/engine';
import { FeatureRanges } from './feature-ranges.ts';

export type RoadSurface = 'major' | 'minor' | 'service' | 'path' | 'busway';

export function roadSurfaceOf(r: RoadFeature): RoadSurface {
  switch (r.roadClass) {
    case 'motorway':
    case 'trunk':
    case 'primary':
    case 'secondary':
      return 'major';
    case 'tertiary':
    case 'unclassified':
    case 'residential':
    case 'living_street':
      return 'minor';
    case 'service':
    case 'track':
    case 'other':
      return 'service';
    case 'busway':
      return 'busway';
    default:
      return 'path';
  }
}

/** Small vertical offsets keep overlapping classes from z-fighting; larger roads sit on top. */
const CLASS_OFFSET: Partial<Record<RoadClass, number>> = {
  motorway: 0.09,
  trunk: 0.085,
  primary: 0.08,
  secondary: 0.075,
  busway: 0.072,
  tertiary: 0.07,
  unclassified: 0.065,
  residential: 0.06,
  living_street: 0.058,
  service: 0.055,
  track: 0.05,
};
const PATH_OFFSET = 0.045;

/** Deck height per bridge level, metres (a typical Lahore flyover clearance). */
export const DECK_HEIGHT_M = 6.5;
/** Tunnels are drawn ghosted just above the ground, below every at-grade road. */
const TUNNEL_OFFSET = 0.03;
const MAX_RAMP_M = 45;
const DECK_THICKNESS_M = 0.9;

export interface RoadGroup {
  readonly key: `${RoadSurface}` | 'tunnel' | 'deck-sides';
  readonly geometry: BufferGeometry;
  readonly ranges: FeatureRanges;
}

export interface RoadMeshes {
  readonly groups: readonly RoadGroup[];
  /** Positions [x, y, z, ...] for bridge pillars (one per instance), already at deck height. */
  readonly pillars: Float32Array;
  readonly triangles: number;
}

/** Effective vertical level of a road: layer tag, otherwise +1 bridge / −1 tunnel. */
export function roadLevel(r: RoadFeature): number {
  if (r.layer !== 0) return r.layer;
  return r.bridge ? 1 : r.tunnel ? -1 : 0;
}

/**
 * Elevation profile (one Y per polyline vertex) for a bridge. Ends that connect to another
 * raised road at the same node stay up; ends meeting at-grade roads (or the map edge) ramp down.
 */
export function bridgeProfile(r: RoadFeature, region: Pick<RegionFile, 'roads' | 'roadNodes'>, nodeRoads: ReadonlyMap<number, readonly RoadFeature[]>, line: readonly number[] = r.polyline): number[] {
  const level = Math.max(1, roadLevel(r));
  const deck = DECK_HEIGHT_M * level;
  const n = line.length / 2;
  const cum: number[] = [0];
  for (let i = 1; i < n; i++) {
    const dx = (line[i * 2] as number) - (line[i * 2 - 2] as number);
    const dz = (line[i * 2 + 1] as number) - (line[i * 2 - 1] as number);
    cum.push((cum[i - 1] as number) + Math.hypot(dx, dz));
  }
  const total = cum[n - 1] as number;
  const lastVertex = r.vertexNodes.length - 1;
  const endRaised = (end: 'start' | 'end') => {
    const node = r.vertexNodes[end === 'start' ? 0 : lastVertex] ?? -1;
    if (node < 0) return false;
    if (region.roadNodes[node]?.boundary) return true; // continues off-map: keep the deck level
    return (nodeRoads.get(node) ?? []).some((o) => o !== r && o.bridge && roadLevel(o) >= level);
  };
  const rampStart = endRaised('start') ? 0 : Math.min(MAX_RAMP_M, total * 0.4);
  const rampEnd = endRaised('end') ? 0 : Math.min(MAX_RAMP_M, total * 0.4);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return cum.map((s) => {
    const up = rampStart > 0 ? smooth(Math.min(1, s / rampStart)) : 1;
    const down = rampEnd > 0 ? smooth(Math.min(1, (total - s) / rampEnd)) : 1;
    return deck * Math.min(up, down);
  });
}

/** Pushes a triangle wound so its face normal points up (+Y); skips degenerate ones. */
function pushUpTriangle(out: number[], a: readonly [number, number, number], b: readonly [number, number, number], c: readonly [number, number, number]): number {
  // y component of (b − a) × (c − a) in a right-handed X-east, Z-south frame.
  const cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (Math.abs(cy) < 1e-6) return 0;
  if (cy > 0) out.push(...a, ...b, ...c);
  else out.push(...a, ...c, ...b);
  return 1;
}

/**
 * Appends a ribbon of `width` along a polyline and returns the triangles written. Each segment
 * is its own quad (offset by its own normal) and joins are filled with bevel wedges, so short
 * segments at sharp bends can never fold over (as mitred joins can).
 */
export function appendRibbon(out: number[], line: readonly number[], width: number, ys: readonly number[] | number): number {
  const n = line.length / 2;
  if (n < 2) return 0;
  const half = width / 2;
  const yAt = (i: number) => (typeof ys === 'number' ? ys : (ys[i] as number));
  const normals: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = (line[i * 2 + 2] as number) - (line[i * 2] as number);
    const dz = (line[i * 2 + 3] as number) - (line[i * 2 + 1] as number);
    const len = Math.hypot(dx, dz) || 1;
    normals.push([-dz / len, dx / len]);
  }
  let tris = 0;
  for (let i = 0; i < n - 1; i++) {
    const [nx, nz] = normals[i] as [number, number];
    const ax = line[i * 2] as number, az = line[i * 2 + 1] as number;
    const bx = line[i * 2 + 2] as number, bz = line[i * 2 + 3] as number;
    const ya = yAt(i);
    const yb = yAt(i + 1);
    const la = [ax + nx * half, ya, az + nz * half] as const;
    const ra = [ax - nx * half, ya, az - nz * half] as const;
    const lb = [bx + nx * half, yb, bz + nz * half] as const;
    const rb = [bx - nx * half, yb, bz - nz * half] as const;
    tris += pushUpTriangle(out, la, lb, ra);
    tris += pushUpTriangle(out, ra, lb, rb);
  }
  // Bevel wedges at interior vertices fill the gap on the outside of each bend.
  for (let i = 1; i < n - 1; i++) {
    const [pnx, pnz] = normals[i - 1] as [number, number];
    const [nnx, nnz] = normals[i] as [number, number];
    const x = line[i * 2] as number, z = line[i * 2 + 1] as number;
    const y = yAt(i);
    for (const s of [1, -1] as const) {
      tris += pushUpTriangle(out, [x, y, z], [x + pnx * half * s, y, z + pnz * half * s], [x + nnx * half * s, y, z + nnz * half * s]);
    }
  }
  return tris;
}

/** Vertical side walls under a raised deck, so flyovers read as solid structures. */
export function appendDeckSides(out: number[], line: readonly number[], width: number, ys: readonly number[]): number {
  const n = line.length / 2;
  let tris = 0;
  const half = width / 2;
  for (let i = 0; i < n - 1; i++) {
    const ax = line[i * 2] as number, az = line[i * 2 + 1] as number;
    const bx = line[i * 2 + 2] as number, bz = line[i * 2 + 3] as number;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    const ya = ys[i] as number;
    const yb = ys[i + 1] as number;
    if (ya < 0.6 && yb < 0.6) continue;
    for (const side of [1, -1] as const) {
      const ox = nx * half * side;
      const oz = nz * half * side;
      const a = [ax + ox, ya, az + oz];
      const b = [bx + ox, yb, bz + oz];
      const a2 = [ax + ox, Math.max(0, ya - DECK_THICKNESS_M), az + oz];
      const b2 = [bx + ox, Math.max(0, yb - DECK_THICKNESS_M), bz + oz];
      // Double-sided material is used for these, so winding does not matter.
      out.push(...a, ...a2, ...b, ...a2, ...b2, ...b);
      tris += 2;
    }
  }
  return tris;
}

/** Inserts points on straight segments so no segment exceeds `maxSegM` (same path, more vertices). */
export function densify(line: readonly number[], maxSegM: number): number[] {
  const out: number[] = [line[0] as number, line[1] as number];
  for (let i = 2; i + 1 < line.length; i += 2) {
    const ax = line[i - 2] as number, az = line[i - 1] as number;
    const bx = line[i] as number, bz = line[i + 1] as number;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / maxSegM));
    for (let s = 1; s <= steps; s++) out.push(ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
  }
  return out;
}

const PILLAR_SPACING_M = 28;

/** Pillar positions every PILLAR_SPACING_M along a deck (first one half a spacing in), where the deck is clear of the ground. */
export function appendPillars(out: number[], line: readonly number[], profile: readonly number[]): void {
  const n = line.length / 2;
  let next = PILLAR_SPACING_M / 2;
  let travelled = 0;
  for (let i = 1; i < n; i++) {
    const ax = line[i * 2 - 2] as number, az = line[i * 2 - 1] as number;
    const bx = line[i * 2] as number, bz = line[i * 2 + 1] as number;
    const seg = Math.hypot(bx - ax, bz - az);
    while (seg > 0 && next <= travelled + seg) {
      const f = (next - travelled) / seg;
      const y = (profile[i - 1] as number) * (1 - f) + (profile[i] as number) * f;
      if (y > 3) out.push(ax + (bx - ax) * f, y - DECK_THICKNESS_M, az + (bz - az) * f);
      next += PILLAR_SPACING_M;
    }
    travelled += seg;
  }
}

export function toGeometry(positions: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export function nodeRoadIndex(roads: readonly RoadFeature[]): Map<number, RoadFeature[]> {
  const map = new Map<number, RoadFeature[]>();
  for (const r of roads) {
    for (const node of r.vertexNodes) {
      if (node < 0) continue;
      const list = map.get(node);
      if (list) list.push(r);
      else map.set(node, [r]);
    }
  }
  return map;
}

/**
 * The drawn surface of a road: its line (densified on bridges so ramps have a shape; the mapped
 * line is unchanged) and the Y of each vertex. Tunnels sit just above the ground, ghosted.
 * Player retrofits (bus lanes, trees) are laid on this same surface.
 */
export function roadSurface(r: RoadFeature, region: Pick<RegionFile, 'roads' | 'roadNodes'>, nodeRoads: ReadonlyMap<number, readonly RoadFeature[]>): { line: readonly number[]; ys: readonly number[] } {
  if (r.tunnel) return { line: r.polyline, ys: new Array<number>(r.polyline.length / 2).fill(TUNNEL_OFFSET) };
  const base = CLASS_OFFSET[r.roadClass] ?? PATH_OFFSET;
  if (!r.bridge) return { line: r.polyline, ys: new Array<number>(r.polyline.length / 2).fill(base) };
  const line = densify(r.polyline, 6);
  return { line, ys: bridgeProfile(r, region, nodeRoads, line).map((y) => y + base) };
}

export function buildRoadMeshes(region: Pick<RegionFile, 'roads' | 'roadNodes'>): RoadMeshes {
  const nodeRoads = nodeRoadIndex(region.roads);
  const buckets = new Map<RoadGroup['key'], { positions: number[]; ranges: FeatureRanges }>();
  const bucket = (k: RoadGroup['key']) => {
    let b = buckets.get(k);
    if (!b) {
      b = { positions: [], ranges: new FeatureRanges() };
      buckets.set(k, b);
    }
    return b;
  };
  const pillars: number[] = [];

  for (const r of region.roads) {
    if (r.tunnel) {
      const b = bucket('tunnel');
      b.ranges.push(r.id, appendRibbon(b.positions, r.polyline, r.width, TUNNEL_OFFSET));
      continue;
    }
    const surface = roadSurfaceOf(r);
    const base = CLASS_OFFSET[r.roadClass] ?? PATH_OFFSET;
    if (r.bridge) {
      const { line, ys: profile } = roadSurface(r, region, nodeRoads);
      const b = bucket(surface);
      b.ranges.push(r.id, appendRibbon(b.positions, line, r.width, profile));
      const sides = bucket('deck-sides');
      sides.ranges.push(r.id, appendDeckSides(sides.positions, line, r.width, profile));
      appendPillars(pillars, line, profile);
      continue;
    }
    const b = bucket(surface);
    b.ranges.push(r.id, appendRibbon(b.positions, r.polyline, r.width, base));
  }

  const groups: RoadGroup[] = [];
  let triangles = 0;
  for (const [key, { positions, ranges }] of buckets) {
    if (positions.length === 0) continue;
    groups.push({ key, geometry: toGeometry(positions), ranges });
    triangles += ranges.triangleCount;
  }
  return { groups, pillars: new Float32Array(pillars), triangles };
}
