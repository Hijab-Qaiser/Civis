/**
 * Player infrastructure as one merged, vertex-coloured mesh (one draw call however many items
 * are built), with triangle ranges for picking. Everything is drawn from the engine's state and
 * change set: site and roadside items at their engine position and rotation, road retrofits on
 * the mapped road's own surface, roof retrofits on the mapped roof. Mapped geometry is never
 * edited; retrofits are drawn on top of it.
 */
import { BufferGeometry, Color, Float32BufferAttribute, ShapeGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildingFeature, ChangeSet, GameState, InfrastructureDefinition, PlacedInfrastructure, RegionFile, RoadFeature } from '@civis/engine';
import { FeatureRanges } from './feature-ranges.ts';
import { appendRibbon, nodeRoadIndex, roadSurface } from './roads.ts';
import { polygonToShape } from './shapes.ts';
import { blueprintModel, catalogModel, PALETTE, type Footprint, type Part } from '../models/parts.ts';
import { partsGeometry } from '../models/geometry.ts';

export interface InfrastructureMesh {
  readonly geometry: BufferGeometry | null;
  readonly ranges: FeatureRanges;
  readonly triangles: number;
}

/** Footprint size of a site or roadside item (before rotation). */
export function itemFootprint(item: PlacedInfrastructure, definitions: ReadonlyMap<string, InfrastructureDefinition>): Footprint | null {
  if (item.blueprint) return { width: item.blueprint.stats.footprint.width, depth: item.blueprint.stats.footprint.depth };
  return definitions.get(item.definitionId)?.placement.footprint ?? null;
}

/** The model parts of a site, roadside or blueprint item, in its own frame. */
export function itemParts(item: Pick<PlacedInfrastructure, 'assetId' | 'blueprint' | 'upgrades'>, footprint: Footprint): Part[] {
  if (item.blueprint) return blueprintModel({ baseId: item.blueprint.baseId, footprint, components: item.blueprint.components });
  return catalogModel(item.assetId, footprint, item.upgrades);
}

function colored(positions: number[], color: string): BufferGeometry | null {
  if (positions.length === 0) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  const c = new Color(color);
  const n = positions.length / 3;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return g;
}

/** A polyline shifted sideways by `offset` metres (positive = right of travel), per-vertex. */
export function offsetLine(line: readonly number[], offset: number): number[] {
  const n = line.length / 2;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let nz = 0;
    for (const [a, b] of [
      [i - 1, i],
      [i, i + 1],
    ] as const) {
      if (a < 0 || b >= n) continue;
      const dx = (line[b * 2] as number) - (line[a * 2] as number);
      const dz = (line[b * 2 + 1] as number) - (line[a * 2 + 1] as number);
      const len = Math.hypot(dx, dz) || 1;
      // Right-hand normal in an x-east, z-south frame.
      nx += -dz / len;
      nz += dx / len;
    }
    const len = Math.hypot(nx, nz) || 1;
    out.push((line[i * 2] as number) + (nx / len) * offset, (line[i * 2 + 1] as number) + (nz / len) * offset);
  }
  return out;
}

function stripes(line: readonly number[], ys: readonly number[], roadWidth: number, stripWidth: number, color: string, lift: number, inset = 0): BufferGeometry | null {
  const pos: number[] = [];
  const y = ys.map((v) => v + lift);
  for (const side of [-1, 1]) appendRibbon(pos, offsetLine(line, side * (roadWidth / 2 - stripWidth / 2 - inset)), stripWidth, y);
  return colored(pos, color);
}

/** Points every `spacing` metres along a line (with the Y at each point). */
function alongLine(line: readonly number[], ys: readonly number[], spacing: number): { x: number; z: number; y: number }[] {
  const out: { x: number; z: number; y: number }[] = [];
  let carry = spacing / 2;
  for (let i = 0; i + 1 < line.length / 2; i++) {
    const x0 = line[i * 2] as number;
    const z0 = line[i * 2 + 1] as number;
    const x1 = line[i * 2 + 2] as number;
    const z1 = line[i * 2 + 3] as number;
    const len = Math.hypot(x1 - x0, z1 - z0);
    let s = carry;
    while (s < len) {
      const t = s / len;
      out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, y: (ys[i] as number) + ((ys[i + 1] as number) - (ys[i] as number)) * t });
      s += spacing;
    }
    carry = s - len;
  }
  return out;
}

function roadRetrofit(assetId: string, road: RoadFeature, line: readonly number[], ys: readonly number[]): BufferGeometry | null {
  const w = road.width;
  switch (assetId) {
    case 'asset.road.bus-lane':
      return stripes(line, ys, w, Math.min(3.3, w * 0.3), PALETTE.busRed, 0.05);
    case 'asset.road.cycle-lane':
      return stripes(line, ys, w, Math.min(2, w * 0.22), PALETTE.cycleGreen, 0.05);
    case 'asset.water.drainage':
      return stripes(line, ys, w, 0.7, PALETTE.water, 0.06, 0.2);
    case 'asset.water.permeable': {
      const pos: number[] = [];
      appendRibbon(pos, line, w * 0.94, ys.map((y) => y + 0.04));
      return colored(pos, '#9fb0bd');
    }
    case 'asset.road.widening': {
      const pos: number[] = [];
      const y = ys.map((v) => v + 0.02);
      for (const side of [-1, 1]) appendRibbon(pos, offsetLine(line, side * (w / 2 + 1.1)), 2.4, y);
      return colored(pos, '#6a6f78');
    }
    case 'asset.green.street-trees': {
      const parts: Part[] = [];
      for (const side of [-1, 1]) {
        for (const p of alongLine(offsetLine(line, side * (w / 2 + 1.6)), ys, 12)) {
          parts.push({ shape: 'cylinder', x: p.x, y: p.y + 1.2, z: p.z, w: 0.45, h: 2.4, d: 0.45, color: PALETTE.trunk, group: 'item' });
          parts.push({ shape: 'sphere', x: p.x, y: p.y + 3.8, z: p.z, w: 3.4, h: 3.4, d: 3.4, color: PALETTE.greenDark, group: 'item' });
        }
      }
      return partsGeometry(parts);
    }
    default:
      return stripes(line, ys, w, 1.2, PALETTE.lavender, 0.05);
  }
}

function roofRetrofit(assetId: string, b: BuildingFeature): BufferGeometry | null {
  const y = b.height + 0.12;
  if (assetId === 'asset.access.ramp') {
    // A ramp beside the middle of the footprint's longest outer edge.
    const ring = b.polygons[0]?.[0];
    if (!ring) return null;
    let best = { len: 0, x: 0, z: 0, a: 0 };
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      const dx = (ring[j] as number) - (ring[i] as number);
      const dz = (ring[j + 1] as number) - (ring[i + 1] as number);
      const len = Math.hypot(dx, dz);
      if (len > best.len) best = { len, x: (ring[i] as number) + dx / 2, z: (ring[i + 1] as number) + dz / 2, a: Math.atan2(-dz, dx) };
    }
    return partsGeometry([{ shape: 'box', x: 0, y: 0.3, z: 1.4, w: 4, h: 0.6, d: 2.4, color: PALETTE.lavender, group: 'item' }], { x: best.x, z: best.z, rotationDeg: (best.a * 180) / Math.PI });
  }
  const color = assetId === 'asset.roof.solar' ? PALETTE.solar : assetId === 'asset.roof.green' ? PALETTE.green : assetId === 'asset.roof.rainwater' ? '#9cc3e8' : PALETTE.lavender;
  const pieces: BufferGeometry[] = [];
  for (const polygon of b.polygons) {
    const shape = polygonToShape(polygon);
    if (!shape) continue;
    let g: BufferGeometry = new ShapeGeometry(shape, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    const c = new Color(color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(g);
  }
  if (assetId === 'asset.roof.rainwater') {
    const cx = (b.bbox.minX + b.bbox.maxX) / 2;
    const cz = (b.bbox.minZ + b.bbox.maxZ) / 2;
    const tank = partsGeometry([{ shape: 'cylinder', x: 0, y: 1.1, z: 0, w: 2.2, h: 2.2, d: 2.2, color: PALETTE.blue, group: 'item' }], { x: cx, y: b.height, z: cz, rotationDeg: 0 });
    if (tank) pieces.push(tank);
  }
  if (pieces.length === 0) return null;
  const merged = mergeGeometries(pieces, false);
  for (const p of pieces) if (p !== merged) p.dispose();
  return merged;
}

export interface InfrastructureInput {
  readonly state: Pick<GameState, 'infrastructure'>;
  readonly changeSet: ChangeSet;
  readonly region: RegionFile;
  readonly definitions: ReadonlyMap<string, InfrastructureDefinition>;
}

export function buildInfrastructureMesh({ state, changeSet, region, definitions }: InfrastructureInput): InfrastructureMesh {
  const ranges = new FeatureRanges();
  const pieces: BufferGeometry[] = [];
  const assets = new Map(changeSet.newAssets.map((a) => [a.id, a]));
  const roads = new Map(region.roads.map((r) => [r.id, r]));
  const buildings = new Map(region.buildings.map((b) => [b.id, b]));
  const pois = new Map(region.pois.map((p) => [p.id, p]));
  let nodeRoads: ReturnType<typeof nodeRoadIndex> | null = null;

  for (const item of state.infrastructure) {
    const asset = assets.get(item.id);
    const mode = item.placement.mode;
    let g: BufferGeometry | null = null;
    if ((mode === 'site' || mode === 'roadside') && item.placement.position) {
      const f = itemFootprint(item, definitions);
      if (f) g = partsGeometry(itemParts(item, f), { x: item.placement.position.x, z: item.placement.position.z, rotationDeg: item.placement.rotationDeg });
    } else if (mode === 'road-retrofit' && item.placement.targetFeatureId) {
      const road = roads.get(item.placement.targetFeatureId);
      if (road) {
        nodeRoads ??= nodeRoadIndex(region.roads);
        const { line, ys } = roadSurface(road, region, nodeRoads);
        g = roadRetrofit(item.assetId, road, line, ys);
      }
    } else if (mode === 'building-retrofit' && item.placement.targetFeatureId) {
      const b = buildings.get(item.placement.targetFeatureId);
      if (b) g = roofRetrofit(item.assetId, b);
    } else if (mode === 'facility-retrofit' && item.placement.targetFeatureId) {
      const p = pois.get(item.placement.targetFeatureId);
      if (p) g = partsGeometry([{ shape: 'cylinder', x: 0, y: 0.1, z: 0, w: 7, h: 0.2, d: 7, color: PALETTE.lavender, group: 'item' }, { shape: 'box', x: 2.6, y: 1.3, z: 0, w: 0.3, h: 2.6, d: 1.2, color: PALETTE.blue, group: 'item' }], { x: p.x, z: p.z, rotationDeg: 0 });
    } else if (mode === 'proposed-road' && asset?.line) {
      const pos: number[] = [];
      appendRibbon(pos, asset.line, 7, 0.07);
      const road = colored(pos, '#7d828c');
      const centre: number[] = [];
      appendRibbon(centre, asset.line, 0.25, 0.1);
      const mark = colored(centre, PALETTE.white);
      g = road && mark ? mergeGeometries([road, mark], false) : road;
      road?.dispose();
      mark?.dispose();
    }
    if (!g) continue;
    ranges.push(item.id, g.getAttribute('position').count / 3);
    pieces.push(g);
  }
  if (pieces.length === 0) return { geometry: null, ranges, triangles: 0 };
  const geometry = mergeGeometries(pieces, false);
  for (const p of pieces) p.dispose();
  return { geometry, ranges, triangles: ranges.triangleCount };
}
