/**
 * Decorative trees inside mapped green areas. The green areas are real; individual tree
 * positions are illustrative (a deterministic scatter), kept clear of roads and buildings.
 */
import { pointInMultiPolygon, type GreenAreaFeature } from '@civis/engine';
import type { GeographyMask } from './placement-mask.ts';
import { hashString, seededRandom } from './random.ts';

/** Average spacing (m) by green category; null means no trees (pitches, plain grass). */
const SPACING: Record<GreenAreaFeature['category'], number | null> = {
  park: 11,
  garden: 10,
  wood: 7,
  cemetery: 16,
  playground: 18,
  other_green: 14,
  grass: 22,
  pitch: null,
};

export interface TreeInstances {
  /** Per tree: x, z, scale, rotation (radians), variant (0..2). */
  readonly data: Float32Array;
  readonly count: number;
}

export const MAX_TREES = 1800;

export function scatterTrees(greens: readonly GreenAreaFeature[], mask: GeographyMask, maxTrees = MAX_TREES): TreeInstances {
  const out: number[] = [];
  for (const g of greens) {
    const spacing = SPACING[g.category];
    if (spacing === null) continue;
    const rand = seededRandom(hashString(g.id));
    const { minX, minZ, maxX, maxZ } = g.bbox;
    for (let x = minX + spacing / 2; x < maxX; x += spacing) {
      for (let z = minZ + spacing / 2; z < maxZ; z += spacing) {
        const px = x + (rand() - 0.5) * spacing * 0.8;
        const pz = z + (rand() - 0.5) * spacing * 0.8;
        const scale = 0.75 + rand() * 0.55;
        const rot = rand() * Math.PI * 2;
        const variant = Math.floor(rand() * 3);
        if (!pointInMultiPolygon(px, pz, g.polygons)) continue;
        if (!mask.insideRegion(px, pz, 2)) continue;
        if (mask.roadClearance(px, pz) < 1.5) continue;
        if (mask.insideBuilding(px, pz, 2)) continue;
        out.push(px, pz, scale, rot, variant);
        if (out.length / 5 >= maxTrees) return { data: new Float32Array(out), count: out.length / 5 };
      }
    }
  }
  return { data: new Float32Array(out), count: out.length / 5 };
}
