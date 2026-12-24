/**
 * Spatial helpers for location-dependent effects:
 *  - a simulated "activity" weight per cell, from mapped floor area, road surface and POIs;
 *  - location factors that make the same item worth more where it serves more activity;
 *  - simulated flood hotspots, placed deterministically where mapped surfaces are most
 *    impervious (hypothetical — not surveyed flood locations).
 * Results that depend only on the region are cached per RegionContext.
 */
import { cellsWithin, type CellGrid } from '../world/cell-grid.ts';
import type { RegionContext } from '../world/region-context.ts';

export interface RegionSpatialModel {
  /** Simulated activity weight per cell (≥ 0.2). */
  readonly activity: Float64Array;
  readonly meanActivity: number;
  /** Impervious fraction per cell from mapped buildings and road surfaces (0..1). */
  readonly impervious: Float64Array;
}

const spatialCache = new WeakMap<RegionContext, RegionSpatialModel>();

export function regionSpatialModel(ctx: RegionContext): RegionSpatialModel {
  const cached = spatialCache.get(ctx);
  if (cached) return cached;
  const g = ctx.grid;
  const activity = new Float64Array(g.cells.length);
  const impervious = new Float64Array(g.cells.length);
  const poiCount = new Float64Array(g.cells.length);
  for (const p of ctx.region.pois) {
    const c = Math.floor((p.x - g.bounds.minX) / g.cellSize);
    const r = Math.floor((p.z - g.bounds.minZ) / g.cellSize);
    if (c >= 0 && r >= 0 && c < g.cols && r < g.rows) poiCount[r * g.cols + c] = (poiCount[r * g.cols + c] ?? 0) + 1;
  }
  let sum = 0;
  for (const cell of g.cells) {
    const a = 0.2 + Math.min(3, cell.floorAreaM2 / cell.areaM2) + 0.5 * cell.road + 0.3 * Math.min(3, poiCount[cell.index] ?? 0);
    activity[cell.index] = a;
    impervious[cell.index] = Math.min(1, cell.building + cell.road);
    sum += a;
  }
  const model = { activity, impervious, meanActivity: sum / Math.max(1, g.cells.length) };
  spatialCache.set(ctx, model);
  return model;
}

/** Cells whose centres lie within `radius` of a point, or of any point along a polyline. */
export function cellsNear(grid: CellGrid, anchor: { x: number; z: number }, line: readonly number[] | null, radius: number): number[] {
  if (!line || line.length < 4) return cellsWithin(grid, anchor.x, anchor.z, radius);
  const seen = new Set<number>();
  const step = Math.max(10, Math.min(radius, grid.cellSize));
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = line[i] as number;
    const az = line[i + 1] as number;
    const bx = line[i + 2] as number;
    const bz = line[i + 3] as number;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k <= n; k++) for (const c of cellsWithin(grid, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, radius)) seen.add(c);
  }
  return [...seen].sort((a, b) => a - b);
}

export const LOCATION_FACTOR_MIN = 0.5;
export const LOCATION_FACTOR_MAX = 1.5;

/**
 * Activity location factor: mean simulated activity of the covered cells relative to the region
 * mean, clamped to [0.5, 1.5]. Items outside the mapped grid (sandbox extension zones) serve no
 * mapped activity and get the minimum.
 */
export function activityFactor(model: RegionSpatialModel, cells: readonly number[]): number {
  if (cells.length === 0) return LOCATION_FACTOR_MIN;
  let s = 0;
  for (const c of cells) s += model.activity[c] ?? 0;
  const f = s / cells.length / model.meanActivity;
  return Math.min(LOCATION_FACTOR_MAX, Math.max(LOCATION_FACTOR_MIN, f));
}

export interface Hotspot {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radiusM: number;
  readonly cells: readonly number[];
  readonly areaM2: number;
  readonly imperviousM2: number;
}

export const HOTSPOT_RADIUS_M = 150;
const HOTSPOT_SPACING_M = 300;
const HOTSPOT_EDGE_MARGIN_M = 100;

const hotspotCache = new WeakMap<RegionContext, Map<number, readonly Hotspot[]>>();

/**
 * Simulated flood hotspots: the most impervious neighbourhoods (mean imperviousness within
 * 75 m), at least 300 m apart and 100 m inside the region edge. Deterministic.
 */
export function floodHotspots(ctx: RegionContext, count: number): readonly Hotspot[] {
  let byCount = hotspotCache.get(ctx);
  if (!byCount) {
    byCount = new Map();
    hotspotCache.set(ctx, byCount);
  }
  const cached = byCount.get(count);
  if (cached) return cached;
  const g = ctx.grid;
  const model = regionSpatialModel(ctx);
  const b = ctx.region.bounds.local;
  const scored = g.cells
    .filter((c) => c.x - b.minX >= HOTSPOT_EDGE_MARGIN_M && b.maxX - c.x >= HOTSPOT_EDGE_MARGIN_M && c.z - b.minZ >= HOTSPOT_EDGE_MARGIN_M && b.maxZ - c.z >= HOTSPOT_EDGE_MARGIN_M)
    .map((c) => {
      const near = cellsWithin(g, c.x, c.z, 75);
      let s = 0;
      for (const n of near) s += model.impervious[n] ?? 0;
      return { cell: c, score: s / Math.max(1, near.length) };
    })
    .sort((p, q) => q.score - p.score || p.cell.index - q.cell.index);
  const chosen: Hotspot[] = [];
  for (const { cell } of scored) {
    if (chosen.length >= count) break;
    if (chosen.some((h) => Math.hypot(h.x - cell.x, h.z - cell.z) < HOTSPOT_SPACING_M)) continue;
    const cells = cellsWithin(g, cell.x, cell.z, HOTSPOT_RADIUS_M);
    let area = 0;
    let imp = 0;
    for (const c of cells) {
      const cc = g.cells[c];
      if (!cc) continue;
      area += cc.areaM2;
      imp += cc.areaM2 * (model.impervious[c] ?? 0);
    }
    chosen.push({ id: `hotspot-${chosen.length + 1}`, x: cell.x, z: cell.z, radiusM: HOTSPOT_RADIUS_M, cells, areaM2: area, imperviousM2: imp });
  }
  byCount.set(count, chosen);
  return chosen;
}

/** Distance from a hotspot centre to an item's anchor point or line. */
export function distanceToItem(h: { x: number; z: number }, anchor: { x: number; z: number }, line: readonly number[] | null): number {
  if (!line || line.length < 4) return Math.hypot(h.x - anchor.x, h.z - anchor.z);
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = line[i] as number;
    const az = line[i + 1] as number;
    const dx = (line[i + 2] as number) - ax;
    const dz = (line[i + 3] as number) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((h.x - ax) * dx + (h.z - az) * dz) / len2));
    best = Math.min(best, Math.hypot(h.x - (ax + t * dx), h.z - (az + t * dz)));
  }
  return best;
}
