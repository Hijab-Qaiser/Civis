/**
 * Paths for the decorative vehicles: the surfaces of mapped main roads (bridges at deck height,
 * underpasses at grade), with cumulative lengths for sampling. Vehicles are a visual simulation
 * element; their positions are not traffic data.
 */
import type { RegionFile, RoadFeature } from '@civis/engine';
import { nodeRoadIndex, roadSurface } from '../geometry/roads.ts';

export interface VehiclePath {
  readonly id: string;
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly zs: Float32Array;
  /** Cumulative length at each vertex (metres). */
  readonly cum: Float32Array;
  readonly length: number;
  readonly oneway: boolean;
  /** Distance of the travel lane from the centreline. */
  readonly laneOffset: number;
}

const DRIVEN = new Set<RoadFeature['roadClass']>(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'busway']);

export function vehiclePaths(region: Pick<RegionFile, 'roads' | 'roadNodes'>, minLengthM = 60): VehiclePath[] {
  const nodeRoads = nodeRoadIndex(region.roads);
  const out: VehiclePath[] = [];
  for (const r of region.roads) {
    if (!DRIVEN.has(r.roadClass) || r.lengthM < minLengthM) continue;
    const { line, ys } = roadSurface(r, region, nodeRoads);
    const n = line.length / 2;
    if (n < 2) continue;
    const xs = new Float32Array(n);
    const zs = new Float32Array(n);
    const yv = new Float32Array(n);
    const cum = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      xs[i] = line[i * 2] as number;
      zs[i] = line[i * 2 + 1] as number;
      yv[i] = ys[i] as number;
      if (i > 0) cum[i] = (cum[i - 1] as number) + Math.hypot((xs[i] as number) - (xs[i - 1] as number), (zs[i] as number) - (zs[i - 1] as number));
    }
    out.push({ id: r.id, xs, ys: yv, zs, cum, length: cum[n - 1] as number, oneway: r.oneway, laneOffset: r.oneway ? 0 : Math.max(1.6, r.width * 0.22) });
  }
  return out;
}

/** Position and heading at distance `d` along a path (wrapping), shifted to the lane for `dir`. */
export function samplePath(p: VehiclePath, d: number, dir: 1 | -1, out: { x: number; y: number; z: number; heading: number }): void {
  const L = p.length;
  let s = ((d % L) + L) % L;
  if (dir === -1) s = L - s;
  let lo = 0;
  let hi = p.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((p.cum[mid] as number) <= s) lo = mid;
    else hi = mid;
  }
  const seg = (p.cum[hi] as number) - (p.cum[lo] as number) || 1;
  const t = Math.min(1, Math.max(0, (s - (p.cum[lo] as number)) / seg));
  const ax = p.xs[lo] as number, az = p.zs[lo] as number, bx = p.xs[hi] as number, bz = p.zs[hi] as number;
  let dx = bx - ax;
  let dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  if (dir === -1) {
    dx = -dx;
    dz = -dz;
  }
  // Drive on the left (Pakistan): the lane is to the left of the direction of travel.
  const off = p.laneOffset;
  out.x = ax + (bx - ax) * t + dz * off;
  out.z = az + (bz - az) * t - dx * off;
  out.y = (p.ys[lo] as number) + ((p.ys[hi] as number) - (p.ys[lo] as number)) * t;
  out.heading = Math.atan2(dx, dz);
}
