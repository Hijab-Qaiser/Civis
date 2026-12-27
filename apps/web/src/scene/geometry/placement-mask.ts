/**
 * Spatial tests over the mapped geography, used to keep decorative elements (trees, illustrative
 * massing) off roads, mapped buildings and fictional zones.
 */
import { distanceToFlat, expandBounds, pointInMultiPolygon, pointInRing, SpatialGrid, type Bounds2, type RegionRenderData } from '@civis/engine';

interface RoadEntry {
  readonly line: readonly number[];
  readonly halfWidth: number;
}

interface PolyEntry {
  readonly polygons: Parameters<typeof pointInMultiPolygon>[2];
}

export class GeographyMask {
  private readonly roads: SpatialGrid<RoadEntry>;
  private readonly buildings: SpatialGrid<PolyEntry>;
  private readonly greens: SpatialGrid<PolyEntry>;
  private readonly zones: readonly (readonly number[])[];
  private readonly proposed: readonly (readonly number[])[];
  readonly bounds: Bounds2;

  constructor(data: Pick<RegionRenderData, 'region' | 'zones' | 'proposedRoads'>) {
    const { region } = data;
    this.bounds = region.bounds.local;
    const grid = <T,>() => new SpatialGrid<T>(region.contentBounds, 40);
    this.roads = grid<RoadEntry>();
    for (const r of region.roads) this.roads.insert({ line: r.polyline, halfWidth: r.width / 2 }, expandBounds(r.bbox, r.width));
    this.buildings = grid<PolyEntry>();
    for (const b of region.buildings) this.buildings.insert({ polygons: b.polygons }, b.bbox);
    this.greens = grid<PolyEntry>();
    for (const g of region.greenAreas) this.greens.insert({ polygons: g.polygons }, g.bbox);
    this.zones = data.zones.map((z) => z.polygon);
    this.proposed = data.proposedRoads.map((p) => p.polyline);
  }

  /** Distance from a point to the nearest road edge (negative when on a road). */
  roadClearance(x: number, z: number, searchM = 30): number {
    let best = Infinity;
    for (const r of this.roads.query({ minX: x - searchM, minZ: z - searchM, maxX: x + searchM, maxZ: z + searchM })) {
      best = Math.min(best, distanceToFlat(x, z, r.line, false) - r.halfWidth);
    }
    return best;
  }

  /** Direction (radians, about Y) of the nearest road segment, for aligning decoration. */
  nearestRoadAngle(x: number, z: number, searchM = 40): number {
    let best = Infinity;
    let angle = 0;
    for (const r of this.roads.query({ minX: x - searchM, minZ: z - searchM, maxX: x + searchM, maxZ: z + searchM })) {
      for (let i = 0; i + 3 < r.line.length; i += 2) {
        const ax = r.line[i] as number, az = r.line[i + 1] as number, bx = r.line[i + 2] as number, bz = r.line[i + 3] as number;
        const d = distanceToFlat(x, z, [ax, az, bx, bz], false);
        if (d < best) {
          best = d;
          angle = Math.atan2(bz - az, bx - ax);
        }
      }
    }
    return angle;
  }

  insideBuilding(x: number, z: number, marginM = 0): boolean {
    const box = { minX: x - marginM, minZ: z - marginM, maxX: x + marginM, maxZ: z + marginM };
    for (const b of this.buildings.query(box)) {
      if (pointInMultiPolygon(x, z, b.polygons)) return true;
      if (marginM > 0) {
        for (const poly of b.polygons) for (const ring of poly) if (distanceToFlat(x, z, ring, true) < marginM) return true;
      }
    }
    return false;
  }

  insideGreen(x: number, z: number): boolean {
    for (const g of this.greens.query({ minX: x, minZ: z, maxX: x, maxZ: z })) if (pointInMultiPolygon(x, z, g.polygons)) return true;
    return false;
  }

  /** Inside or within `marginM` of a fictional intervention zone or proposed link. */
  nearFictional(x: number, z: number, marginM = 3): boolean {
    for (const ring of this.zones) if (pointInRing(x, z, ring) || distanceToFlat(x, z, ring, true) < marginM) return true;
    for (const line of this.proposed) if (distanceToFlat(x, z, line, false) < marginM + 4) return true;
    return false;
  }

  insideRegion(x: number, z: number, insetM = 0): boolean {
    const b = this.bounds;
    return x >= b.minX + insetM && x <= b.maxX - insetM && z >= b.minZ + insetM && z <= b.maxZ - insetM;
  }
}
