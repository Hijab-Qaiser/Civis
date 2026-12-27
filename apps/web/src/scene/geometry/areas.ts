/**
 * Flat mapped areas: land use, green areas and water, as coloured ground polygons (holes kept).
 */
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, ShapeGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GreenCategory, LandUseCategory, MultiPolygonRings } from '@civis/engine';
import { FeatureRanges } from './feature-ranges.ts';
import { polygonToShape } from './shapes.ts';

export const LAND_USE_COLORS: Record<LandUseCategory, string> = {
  residential: '#e2d6c4',
  commercial: '#e6d2c6',
  retail: '#e8cfc4',
  industrial: '#d5d1ca',
  institutional: '#d6dbe2',
  religious: '#e0d5bf',
  other: '#ddd6cb',
};

export const GREEN_COLORS: Record<GreenCategory, string> = {
  park: '#a6c98f',
  garden: '#accd94',
  grass: '#b7d39f',
  playground: '#b2d09a',
  pitch: '#98c486',
  wood: '#8cb87b',
  cemetery: '#b4c6a0',
  other_green: '#b3cf9c',
};

export const WATER_COLOR = '#a9cef5';

export interface AreaInput {
  readonly id: string;
  readonly polygons: MultiPolygonRings;
  readonly color: string;
}

export interface AreaMesh {
  readonly geometry: BufferGeometry;
  readonly ranges: FeatureRanges;
}

/** Merges flat polygons at height `y` into one vertex-coloured, non-indexed mesh. */
export function buildAreaMesh(areas: readonly AreaInput[], y: number): AreaMesh | null {
  const parts: BufferGeometry[] = [];
  const ranges = new FeatureRanges();
  const c = new Color();
  for (const a of areas) {
    c.set(a.color);
    for (const polygon of a.polygons) {
      const shape = polygonToShape(polygon);
      if (!shape) continue;
      let g: BufferGeometry = new ShapeGeometry(shape, 1);
      g.rotateX(-Math.PI / 2);
      g.translate(0, y, 0);
      if (g.index) g = g.toNonIndexed();
      g.deleteAttribute('uv');
      const count = (g.getAttribute('position') as BufferAttribute).count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new Float32BufferAttribute(colors, 3));
      parts.push(g);
      ranges.push(a.id, count / 3);
    }
  }
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return { geometry: merged, ranges };
}
