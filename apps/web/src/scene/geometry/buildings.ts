/**
 * Building massing from real OpenStreetMap footprints.
 *
 * Every mapped footprint (with its holes and parts) is extruded from `minHeight` to `height`.
 * Buildings are merged into one mesh per style so the whole district costs a couple of draw
 * calls. Estimated heights stay visibly distinct: a separate, lighter group plus dashed roof
 * edges (see BuildingsLayer). No building is added, moved or reshaped.
 */
import { BufferAttribute, BufferGeometry, Color, ExtrudeGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildingFeature } from '@civis/engine';
import { FeatureRanges } from './feature-ranges.ts';
import { polygonToShape } from './shapes.ts';
import { unitHash } from './random.ts';

export type BuildingStyle = 'mapped' | 'estimated';

export interface BuildingGroup {
  readonly style: BuildingStyle;
  readonly geometry: BufferGeometry;
  readonly ranges: FeatureRanges;
}

export interface BuildingMeshes {
  readonly groups: readonly BuildingGroup[];
  /** Roof outlines of estimated-height buildings: flat [x, y, z, ...] segment pairs. */
  readonly estimatedRoofEdges: Float32Array;
  readonly triangles: number;
}

/** Muted, warm "architectural model" tones; landmarks read slightly lighter. */
const MAPPED_TONES = ['#e8e1d5', '#e2d8c8', '#dbcfbc', '#e6ddd1', '#d8cab6', '#e4dccf'].map((c) => new Color(c));
const ESTIMATED_TONES = ['#eef0f3', '#e9ecf0', '#f2f3f5'].map((c) => new Color(c));
const LANDMARK_LIFT = 0.06;
/** Darkening at the foot of each wall: a cheap ambient-occlusion cue. */
const BASE_SHADE = 0.8;

export function buildingStyleOf(b: BuildingFeature): BuildingStyle {
  return b.heightSource === 'estimated' ? 'estimated' : 'mapped';
}

/** Extrudes one building (all parts) into a non-indexed geometry, coloured per vertex. */
export function extrudeBuilding(b: BuildingFeature): BufferGeometry | null {
  const depth = Math.max(0.5, b.height - b.minHeight);
  const parts: BufferGeometry[] = [];
  for (const polygon of b.polygons) {
    const shape = polygonToShape(polygon);
    if (!shape) continue;
    const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, b.minHeight, 0);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  if (parts.length === 0) return null;
  const geom = parts.length === 1 ? (parts[0] as BufferGeometry) : mergeGeometries(parts, false);
  if (!geom) return null;
  for (const p of parts) if (p !== geom) p.dispose();
  geom.deleteAttribute('uv');

  const tones = buildingStyleOf(b) === 'estimated' ? ESTIMATED_TONES : MAPPED_TONES;
  const base = (tones[Math.floor(unitHash(b.id) * tones.length)] ?? (tones[0] as Color)).clone();
  if (b.lod === 'landmark') base.offsetHSL(0, -0.02, LANDMARK_LIFT);
  const pos = geom.getAttribute('position') as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const atBase = y <= b.minHeight + 0.01 && b.minHeight < 0.5;
    c.copy(base).multiplyScalar(atBase ? BASE_SHADE : 1);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geom.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geom;
}

/** Outer roof edges as line-segment pairs at roof height (for the dashed "estimated" outline). */
export function roofEdges(b: BuildingFeature, out: number[]): void {
  const y = b.height + 0.05;
  for (const polygon of b.polygons) {
    for (const ring of polygon) {
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        out.push(ring[i * 2] as number, y, ring[i * 2 + 1] as number, ring[j * 2] as number, y, ring[j * 2 + 1] as number);
      }
    }
  }
}

/**
 * Builds the merged building meshes. With `distinguishEstimated` off, every building goes into
 * the mapped group (the legend still explains which heights are estimated).
 */
export function buildBuildingMeshes(buildings: readonly BuildingFeature[], { distinguishEstimated = true } = {}): BuildingMeshes {
  const buckets: Record<BuildingStyle, { geoms: BufferGeometry[]; ranges: FeatureRanges }> = {
    mapped: { geoms: [], ranges: new FeatureRanges() },
    estimated: { geoms: [], ranges: new FeatureRanges() },
  };
  const edges: number[] = [];
  for (const b of buildings) {
    const g = extrudeBuilding(b);
    if (!g) continue;
    const style = distinguishEstimated ? buildingStyleOf(b) : 'mapped';
    const bucket = buckets[style];
    bucket.geoms.push(g);
    bucket.ranges.push(b.id, (g.getAttribute('position') as BufferAttribute).count / 3);
    if (distinguishEstimated && style === 'estimated') roofEdges(b, edges);
  }
  const groups: BuildingGroup[] = [];
  let triangles = 0;
  for (const style of ['mapped', 'estimated'] as const) {
    const { geoms, ranges } = buckets[style];
    if (geoms.length === 0) continue;
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    if (!merged) continue;
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    groups.push({ style, geometry: merged, ranges });
    triangles += ranges.triangleCount;
  }
  return { groups, estimatedRoofEdges: new Float32Array(edges), triangles };
}
