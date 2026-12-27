/**
 * OPTIONAL illustrative massing (off by default). Where OpenStreetMap maps no buildings, it can
 * suggest urban density with grey, translucent, unnamed blocks. These blocks are NOT map data:
 * they are labelled "Illustrative, not mapped", cannot be selected, and keep clear of mapped
 * buildings, roads, green areas and the fictional gameplay zones and links.
 */
import { rectangleFootprint, pointInRing } from '@civis/engine';
import type { GeographyMask } from './placement-mask.ts';
import { hashString, seededRandom } from './random.ts';

export interface MassingInstances {
  /** Per block: x, z, width, depth, height, rotation (radians about Y). */
  readonly data: Float32Array;
  readonly count: number;
}

const GRID_M = 15;
const MAX_BLOCKS = 2500;

function blockClear(mask: GeographyMask, x: number, z: number, w: number, d: number, rotationRad: number): boolean {
  // Three.js rotation.y is counter-clockwise from above; the engine's rotationDeg uses the same convention.
  const ring = rectangleFootprint(x, z, w, d, (rotationRad * 180) / Math.PI);
  const pts: [number, number][] = [[x, z]];
  for (let i = 0; i < ring.length; i += 2) pts.push([ring[i] as number, ring[i + 1] as number]);
  // Edge midpoints too, so thin roads between corners are caught.
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    pts.push([((ring[i] as number) + (ring[j] as number)) / 2, ((ring[i + 1] as number) + (ring[j + 1] as number)) / 2]);
  }
  for (const [px, pz] of pts) {
    if (!mask.insideRegion(px, pz, 1)) return false;
    if (mask.roadClearance(px, pz) < 2.5) return false;
    if (mask.insideBuilding(px, pz, 2)) return false;
    if (mask.insideGreen(px, pz)) return false;
    if (mask.nearFictional(px, pz, 3)) return false;
  }
  return pointInRing(x, z, ring);
}

export function buildIllustrativeMassing(mask: GeographyMask, regionId: string): MassingInstances {
  const rand = seededRandom(hashString(`massing:${regionId}`));
  const out: number[] = [];
  const { minX, minZ, maxX, maxZ } = mask.bounds;
  for (let x = minX + GRID_M / 2; x < maxX; x += GRID_M) {
    for (let z = minZ + GRID_M / 2; z < maxZ; z += GRID_M) {
      const jx = x + (rand() - 0.5) * 3;
      const jz = z + (rand() - 0.5) * 3;
      const w = 9 + rand() * 3;
      const d = 9 + rand() * 3;
      const levels = 1 + Math.floor(rand() * 3.2);
      if (mask.roadClearance(jx, jz) > 60) continue; // far from any street: leave open
      const rot = mask.nearestRoadAngle(jx, jz);
      if (!blockClear(mask, jx, jz, w, d, -rot)) continue;
      out.push(jx, jz, w, d, levels * 3.2, -rot);
      if (out.length / 6 >= MAX_BLOCKS) break;
    }
  }
  return { data: new Float32Array(out), count: out.length / 6 };
}
