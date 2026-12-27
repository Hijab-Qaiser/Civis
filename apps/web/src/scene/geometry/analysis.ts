/**
 * Data for the map analysis overlays. Nothing here simulates anything: flood exposure comes from
 * the engine's `calculateMetrics().floodHotspots`, coverage radii from the effects the engine
 * attaches to each catalog item or blueprint snapshot, and transport and eligibility from the
 * mapped region and the game's own build-site data.
 */
import type { ChangeSet, Effect, GameState, InfrastructureCategory, InfrastructureDefinition, PlacedInfrastructure, RegionFile } from '@civis/engine';
import { appendRibbon, nodeRoadIndex, roadSurface } from './roads.ts';

export const CATEGORY_COLORS: Readonly<Record<InfrastructureCategory, string>> = {
  environment: '#b3e7d2',
  'renewable-energy': '#b3e7d2',
  transportation: '#a9cef5',
  'water-management': '#a9cef5',
  accessibility: '#c9b8f5',
  'public-facilities': '#c9b8f5',
};

export interface CoverageCircle {
  readonly id: string;
  readonly name: string;
  readonly category: InfrastructureCategory;
  readonly x: number;
  readonly z: number;
  /** Largest local effect radius of the item, in metres. */
  readonly radiusM: number;
}

export interface Coverage {
  readonly circles: readonly CoverageCircle[];
  /** Items whose effects apply across the whole region (no radius). */
  readonly regionWide: readonly { readonly id: string; readonly name: string }[];
}

function itemEffects(item: PlacedInfrastructure, definitions: ReadonlyMap<string, InfrastructureDefinition>): readonly Effect[] {
  if (item.blueprint) return item.blueprint.stats.effects;
  const def = definitions.get(item.definitionId);
  if (!def) return [];
  const upgrades = def.upgrades.filter((u) => item.upgrades.includes(u.id)).flatMap((u) => u.extraEffects);
  return [...def.effects, ...upgrades];
}

/** Middle of a polyline by length. */
export function polylineMidpoint(line: readonly number[]): { x: number; z: number } | null {
  const n = line.length / 2;
  if (n === 0) return null;
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot((line[i * 2] as number) - (line[i * 2 - 2] as number), (line[i * 2 + 1] as number) - (line[i * 2 - 1] as number));
  let walked = 0;
  for (let i = 1; i < n; i++) {
    const ax = line[i * 2 - 2] as number, az = line[i * 2 - 1] as number, bx = line[i * 2] as number, bz = line[i * 2 + 1] as number;
    const seg = Math.hypot(bx - ax, bz - az);
    if (walked + seg >= total / 2 && seg > 0) {
      const t = (total / 2 - walked) / seg;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t };
    }
    walked += seg;
  }
  return { x: line[0] as number, z: line[1] as number };
}

function ringCentre(ring: readonly number[]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  const n = ring.length / 2;
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i] as number;
    z += ring[i + 1] as number;
  }
  return { x: x / n, z: z / n };
}

/** Where an item acts: its own position, or the mapped feature (or new link) it was built on. */
export function itemAnchor(item: PlacedInfrastructure, region: Pick<RegionFile, 'roads' | 'buildings' | 'pois'>, changeSet: ChangeSet): { x: number; z: number } | null {
  if (item.placement.position) return item.placement.position;
  const target = item.placement.targetFeatureId;
  if (target) {
    const road = region.roads.find((r) => r.id === target);
    if (road) return polylineMidpoint(road.polyline);
    const b = region.buildings.find((r) => r.id === target);
    const ring = b?.polygons[0]?.[0];
    if (ring) return ringCentre(ring);
    const p = region.pois.find((r) => r.id === target);
    if (p) return { x: p.x, z: p.z };
  }
  const line = changeSet.newAssets.find((a) => a.id === item.id)?.line;
  return line ? polylineMidpoint(line) : null;
}

export function coverageOf(state: Pick<GameState, 'infrastructure'>, region: Pick<RegionFile, 'roads' | 'buildings' | 'pois'>, changeSet: ChangeSet, definitions: ReadonlyMap<string, InfrastructureDefinition>): Coverage {
  const circles: CoverageCircle[] = [];
  const regionWide: { id: string; name: string }[] = [];
  for (const item of state.infrastructure) {
    const effects = itemEffects(item, definitions);
    const radius = Math.max(0, ...effects.map((e) => e.radiusM ?? 0));
    const anchor = itemAnchor(item, region, changeSet);
    if (radius > 0 && anchor) circles.push({ id: item.id, name: item.name, category: item.category, x: anchor.x, z: anchor.z, radiusM: radius });
    else if (effects.length > 0) regionWide.push({ id: item.id, name: item.name });
  }
  return { circles, regionWide };
}

/** Colour for a simulated hotspot's flood exposure (0–1): soft blue when coping, pink when not. */
export function exposureColor(exposure: number): string {
  return exposure >= 0.5 ? '#f4bbd0' : exposure >= 0.2 ? '#c9b8f5' : '#a9cef5';
}

export function exposureLabel(exposure: number): string {
  return exposure >= 0.5 ? 'Floods' : exposure >= 0.2 ? 'Partly flooded' : 'Copes';
}

export interface TransportData {
  /** Ribbon triangles (x, y, z) for mapped roads that carry a mapped transit route. */
  readonly routeRoads: Float32Array;
  /** Ribbon triangles for other main roads (trunk to tertiary). */
  readonly mainRoads: Float32Array;
  readonly stops: readonly { readonly id: string; readonly x: number; readonly z: number; readonly name: string | null }[];
  readonly routeCount: number;
}

const MAIN = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);

export function transportData(region: RegionFile): TransportData {
  const onRoute = new Set(region.transitRoutes.flatMap((r) => r.featureIds));
  const stopIds = new Set(region.transitRoutes.flatMap((r) => r.stopIds));
  const nodeRoads = nodeRoadIndex(region.roads);
  const route: number[] = [];
  const main: number[] = [];
  for (const r of region.roads) {
    const isRoute = onRoute.has(r.id);
    if (!isRoute && !MAIN.has(r.roadClass)) continue;
    const { line, ys } = roadSurface(r, region, nodeRoads);
    appendRibbon(isRoute ? route : main, line, isRoute ? Math.max(4, r.width * 0.55) : Math.max(2.5, r.width * 0.35), ys.map((y) => y + 0.25));
  }
  const stops = region.pois.filter((p) => stopIds.has(p.id) || /bus_stop|bus_station|station|platform/.test(p.category)).map((p) => ({ id: p.id, x: p.x, z: p.z, name: p.name }));
  return { routeRoads: new Float32Array(route), mainRoads: new Float32Array(main), stops, routeCount: region.transitRoutes.length };
}
