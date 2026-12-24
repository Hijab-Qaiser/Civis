/**
 * Uniform-grid spatial hash for fast bounding-box queries over features. It indexes features
 * by their bounding boxes only; it never moves or snaps real geometry to the grid.
 */
import type { Bounds2 } from '../types/geometry.ts';

export class SpatialGrid<T> {
  private readonly cells = new Map<number, T[]>();
  private readonly cols: number;

  constructor(
    private readonly bounds: Bounds2,
    private readonly cellSize: number,
  ) {
    this.cols = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / cellSize) + 1);
  }

  private range(b: Bounds2): [number, number, number, number] {
    const c0 = Math.floor((b.minX - this.bounds.minX) / this.cellSize);
    const c1 = Math.floor((b.maxX - this.bounds.minX) / this.cellSize);
    const r0 = Math.floor((b.minZ - this.bounds.minZ) / this.cellSize);
    const r1 = Math.floor((b.maxZ - this.bounds.minZ) / this.cellSize);
    return [c0, c1, r0, r1];
  }

  insert(item: T, bbox: Bounds2): void {
    const [c0, c1, r0, r1] = this.range(bbox);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const key = r * this.cols * 4 + c; // generous stride tolerates features outside bounds
        const list = this.cells.get(key);
        if (list) list.push(item);
        else this.cells.set(key, [item]);
      }
    }
  }

  /** Items whose bounding boxes may intersect `bbox` (deduplicated, insertion order). */
  query(bbox: Bounds2): T[] {
    const [c0, c1, r0, r1] = this.range(bbox);
    const seen = new Set<T>();
    const out: T[] = [];
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        for (const item of this.cells.get(r * this.cols * 4 + c) ?? []) {
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}

export function expandBounds(b: Bounds2, margin: number): Bounds2 {
  return { minX: b.minX - margin, minZ: b.minZ - margin, maxX: b.maxX + margin, maxZ: b.maxZ + margin };
}
