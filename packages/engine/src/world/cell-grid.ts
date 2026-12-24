/**
 * Simulation cell grid: a regular overlay used ONLY for spatial aggregation of effects
 * (coverage, catchments, runoff). Real roads and footprints stay as mapped; each cell records
 * what fraction of it is covered by mapped buildings, road surfaces, green areas and water,
 * estimated by deterministic point sampling.
 */
import { distanceToFlat, pointInMultiPolygon } from '../geography/geometry.ts';
import type { Bounds2 } from '../types/geometry.ts';
import type { LandUseCategory, RegionFile } from '../types/region.ts';
import { SpatialGrid } from './spatial-grid.ts';

export const CELL_SIZE_M = 25;
const SAMPLES_PER_AXIS = 4;

export interface CellBaseline {
  readonly index: number;
  readonly col: number;
  readonly row: number;
  /** Cell centre in local metres. */
  readonly x: number;
  readonly z: number;
  readonly areaM2: number;
  /** Fractions of the cell (0..1) covered by mapped features, from point sampling. */
  readonly building: number;
  readonly road: number;
  readonly green: number;
  readonly water: number;
  /** Estimated floor area (m²) of mapped buildings in the cell (footprint × levels). */
  readonly floorAreaM2: number;
  /** Dominant mapped land use, if any. */
  readonly landUse: LandUseCategory | null;
}

export interface CellGrid {
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly bounds: Bounds2;
  readonly cells: readonly CellBaseline[];
}

/** Grid geometry helpers. */
export function cellIndexAt(grid: CellGrid, x: number, z: number): number {
  const c = Math.floor((x - grid.bounds.minX) / grid.cellSize);
  const r = Math.floor((z - grid.bounds.minZ) / grid.cellSize);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  return r * grid.cols + c;
}

/** Indices of cells whose centres lie within `radius` of (x, z). */
export function cellsWithin(grid: CellGrid, x: number, z: number, radius: number): number[] {
  const out: number[] = [];
  const c0 = Math.max(0, Math.floor((x - radius - grid.bounds.minX) / grid.cellSize));
  const c1 = Math.min(grid.cols - 1, Math.floor((x + radius - grid.bounds.minX) / grid.cellSize));
  const r0 = Math.max(0, Math.floor((z - radius - grid.bounds.minZ) / grid.cellSize));
  const r1 = Math.min(grid.rows - 1, Math.floor((z + radius - grid.bounds.minZ) / grid.cellSize));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cell = grid.cells[r * grid.cols + c] as CellBaseline;
      if (Math.hypot(cell.x - x, cell.z - z) <= radius) out.push(cell.index);
    }
  }
  return out;
}

export function buildCellGrid(region: RegionFile, cellSize = CELL_SIZE_M): CellGrid {
  const b = region.bounds.local;
  const cols = Math.ceil((b.maxX - b.minX) / cellSize);
  const rows = Math.ceil((b.maxZ - b.minZ) / cellSize);

  const buildings = new SpatialGrid<(typeof region.buildings)[number]>(region.contentBounds, 50);
  for (const f of region.buildings) buildings.insert(f, f.bbox);
  const roads = new SpatialGrid<(typeof region.roads)[number]>(region.contentBounds, 50);
  for (const r of region.roads) if (!r.tunnel) roads.insert(r, { minX: r.bbox.minX - r.width, minZ: r.bbox.minZ - r.width, maxX: r.bbox.maxX + r.width, maxZ: r.bbox.maxZ + r.width });
  const greens = new SpatialGrid<(typeof region.greenAreas)[number]>(region.contentBounds, 50);
  for (const g of region.greenAreas) greens.insert(g, g.bbox);
  const waters = new SpatialGrid<(typeof region.waterAreas)[number]>(region.contentBounds, 50);
  for (const w of region.waterAreas) waters.insert(w, w.bbox);
  const landUse = new SpatialGrid<(typeof region.landUse)[number]>(region.contentBounds, 50);
  for (const l of region.landUse) landUse.insert(l, l.bbox);

  const cells: CellBaseline[] = [];
  const n = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS;
  const step = cellSize / SAMPLES_PER_AXIS;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = b.minX + col * cellSize;
      const z0 = b.minZ + row * cellSize;
      const cellBox = { minX: x0, minZ: z0, maxX: x0 + cellSize, maxZ: z0 + cellSize };
      const nearBuildings = buildings.query(cellBox);
      const nearRoads = roads.query(cellBox);
      const nearGreens = greens.query(cellBox);
      const nearWater = waters.query(cellBox);
      const nearLandUse = landUse.query(cellBox);
      let nb = 0;
      let nr = 0;
      let ng = 0;
      let nw = 0;
      let floor = 0;
      const luCounts = new Map<LandUseCategory, number>();
      for (let i = 0; i < SAMPLES_PER_AXIS; i++) {
        for (let j = 0; j < SAMPLES_PER_AXIS; j++) {
          const x = x0 + (i + 0.5) * step;
          const z = z0 + (j + 0.5) * step;
          const bld = nearBuildings.find((f) => pointInMultiPolygon(x, z, f.polygons));
          if (bld) {
            nb++;
            floor += step * step * Math.max(1, bld.levels);
            continue;
          }
          if (nearWater.some((w) => pointInMultiPolygon(x, z, w.polygons))) {
            nw++;
            continue;
          }
          if (nearRoads.some((r) => distanceToFlat(x, z, r.polyline, false) <= r.width / 2)) {
            nr++;
            continue;
          }
          if (nearGreens.some((g) => pointInMultiPolygon(x, z, g.polygons))) ng++;
          const lu = nearLandUse.find((l) => pointInMultiPolygon(x, z, l.polygons));
          if (lu) luCounts.set(lu.category, (luCounts.get(lu.category) ?? 0) + 1);
        }
      }
      let landUseCat: LandUseCategory | null = null;
      let best = 0;
      for (const [k, v] of luCounts) if (v > best) [landUseCat, best] = [k, v];
      cells.push({
        index: row * cols + col,
        col,
        row,
        x: x0 + cellSize / 2,
        z: z0 + cellSize / 2,
        areaM2: cellSize * cellSize,
        building: nb / n,
        road: nr / n,
        green: ng / n,
        water: nw / n,
        floorAreaM2: floor,
        landUse: landUseCat,
      });
    }
  }
  return { cellSize, cols, rows, bounds: { minX: b.minX, minZ: b.minZ, maxX: b.minX + cols * cellSize, maxZ: b.minZ + rows * cellSize }, cells };
}
