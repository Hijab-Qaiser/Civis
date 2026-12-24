/**
 * Placement validation: decides whether an item may be built where the player asked, and
 * resolves the request into a concrete footprint, quantity and cost. Pure: it never changes
 * state. All geometric checks use the mapped data as published (buildings with holes, road
 * widths, water, railways); tunnels are ignored as obstacles, bridges and flyovers are not.
 */
import { engineError, fail, ok, type EngineError, type Result } from '../core/errors.ts';
import {
  boundsContainPoint,
  distanceToFlat,
  pointInRing,
  rectangleFootprint,
  ringOverlapsMultiPolygon,
  ringOverlapsPolygon,
  ringPolylineDistance,
  ringEdgesIntersect,
  boundsOf,
  vertexCount,
} from '../geography/geometry.ts';
import type { InfrastructureDefinition, PlacementRules } from '../catalog/types.ts';
import type { FlatRing, LocalPoint } from '../types/geometry.ts';
import type { ExtensionZone, GameState, Placement, PlacedInfrastructure } from '../types/game.ts';
import type { BuildingFeature, PointOfInterest, RoadFeature } from '../types/region.ts';
import type { RegionContext } from '../world/region-context.ts';
import type { InterventionZone, ProposedRoad, RegionSites } from '../world/sites.ts';

/** Anything that can be placed: a catalog definition or a workshop blueprint. */
export interface PlaceableItem {
  readonly definitionId: string;
  readonly placement: PlacementRules;
  /** Effective footprint (blueprints may be larger than their base). */
  readonly footprint: { readonly width: number; readonly depth: number } | null;
  readonly cost: InfrastructureDefinition['cost'];
  readonly maxPerGame: number | null;
}

export function placeableFromDefinition(def: InfrastructureDefinition): PlaceableItem {
  return { definitionId: def.id, placement: def.placement, footprint: def.placement.footprint, cost: def.cost, maxPerGame: def.maxPerGame };
}

export interface PlacementRequest {
  readonly position?: LocalPoint | null;
  readonly rotationDeg?: number | null;
  readonly targetFeatureId?: string | null;
  readonly proposedRoadId?: string | null;
}

export interface PlacementWorld {
  readonly ctx: RegionContext;
  readonly sites: RegionSites;
  readonly state: Pick<GameState, 'infrastructure' | 'extensionZones'>;
}

export interface ResolvedPlacement {
  readonly placement: Placement;
  readonly footprint: FlatRing | null;
  /** Metres of road, m² of roof, or 1. */
  readonly quantity: number;
  readonly constructionCost: number;
  readonly maintenancePerTurn: number;
  /** Representative point for catchment-based effects. */
  readonly anchor: LocalPoint;
  /** Polyline for linear items (road retrofits, new links), used by the mobility model. */
  readonly line: readonly number[] | null;
  /** True when the item sits in a fictional sandbox extension zone. */
  readonly inExtensionZone: boolean;
}

export interface PlacementOptions {
  /** Ignore this placed item in collision/duplicate checks (used when moving it). */
  readonly ignoreInfrastructureId?: string;
}

/** Roadside items must be centred within road half-width + this distance of an eligible road. */
export const ROADSIDE_REACH_M = 6;
/** Clearance kept between a new road link and any placed footprint. */
const LINK_CLEARANCE_M = 3;
/** Kinds every sandbox extension zone accepts. */
const EXTENSION_ZONE_KINDS: readonly string[] = ['general', 'large'];

const round2 = (n: number) => Math.round(n * 100) / 100;

export function normalizeRotation(deg: number): number {
  const r = ((deg % 360) + 360) % 360;
  return r === 360 ? 0 : round2(r);
}

/** Construction cost and maintenance for a quantity, applying the per-retrofit cap. */
export function costFor(item: PlaceableItem, quantity: number): { construction: number; maintenance: number } {
  const q = item.cost.unit === 'each' ? 1 : quantity;
  let construction = item.cost.construction * q;
  if (item.cost.maxConstruction !== null) construction = Math.min(construction, item.cost.maxConstruction);
  return { construction: Math.round(construction), maintenance: round2(item.cost.maintenance * q) };
}

function others(world: PlacementWorld, opts: PlacementOptions): readonly PlacedInfrastructure[] {
  return world.state.infrastructure.filter((p) => p.id !== opts.ignoreInfrastructureId);
}

function checkMaxPerGame(world: PlacementWorld, item: PlaceableItem, opts: PlacementOptions): EngineError | null {
  if (item.maxPerGame === null) return null;
  const n = others(world, opts).filter((p) => p.definitionId === item.definitionId).length;
  return n >= item.maxPerGame
    ? engineError('MAX_QUANTITY_REACHED', `At most ${item.maxPerGame} of this item can be built.`, { details: { max: item.maxPerGame } })
    : null;
}

function validPoint(p: LocalPoint | null | undefined): p is LocalPoint {
  return !!p && typeof p.x === 'number' && typeof p.z === 'number' && Number.isFinite(p.x) && Number.isFinite(p.z);
}

/** Every vertex inside and no edge crossings = contained (touching the boundary counts as outside). */
function ringInsideRing(inner: FlatRing, outer: FlatRing): boolean {
  for (let i = 0; i < vertexCount(inner); i++) if (!pointInRing(inner[i * 2] as number, inner[i * 2 + 1] as number, outer)) return false;
  return !ringEdgesIntersect(inner, outer);
}

/** Finds the zone (scenario or sandbox extension) that fully contains a footprint. */
function containingZone(world: PlacementWorld, ring: FlatRing): { zone: InterventionZone | ExtensionZone; kinds: readonly string[]; extension: boolean } | null {
  for (const z of world.sites.zones) if (ringInsideRing(ring, z.polygon)) return { zone: z, kinds: z.kinds, extension: false };
  for (const z of world.state.extensionZones) if (ringInsideRing(ring, z.polygon)) return { zone: z, kinds: EXTENSION_ZONE_KINDS, extension: true };
  return null;
}

/** Shared obstacle checks for footprint items (site and roadside). */
function footprintObstacles(world: PlacementWorld, item: PlaceableItem, ring: FlatRing, opts: PlacementOptions, ignoreRoads: boolean): EngineError[] {
  const { ctx, sites } = world;
  const box = boundsOf(ring);
  const errors: EngineError[] = [];
  const hitBuilding = ctx.buildingIndex.query(box).find((b) => ringOverlapsMultiPolygon(ring, b.polygons));
  if (hitBuilding) errors.push(engineError('COLLISION_BUILDING', `Overlaps a mapped building${hitBuilding.name ? ` (${hitBuilding.name})` : ''}.`, { details: { featureId: hitBuilding.id } }));
  for (const a of ctx.areaIndex.query(box)) {
    if (!ringOverlapsMultiPolygon(ring, a.polygons)) continue;
    if (a.kind === 'water') errors.push(engineError('COLLISION_WATER', 'Overlaps mapped water.', { details: { featureId: a.id } }));
    else if (a.kind === 'landuse' && sites.restricted.landUse.includes(a.category)) errors.push(engineError('RESTRICTED_AREA', `Not allowed on ${a.category} land.`, { details: { featureId: a.id } }));
    else if (a.kind === 'green' && sites.restricted.greenCategories.includes(a.category)) errors.push(engineError('RESTRICTED_AREA', `Not allowed in a ${a.category}.`, { details: { featureId: a.id } }));
    else if (a.kind === 'green' && !item.placement.allowedOnGreen) errors.push(engineError('RESTRICTED_AREA', 'Not allowed on an existing mapped green area.', { details: { featureId: a.id } }));
  }
  if (!ignoreRoads) {
    const road = ctx.roadIndex.query(box).find((r) => !r.tunnel && ringPolylineDistance(ring, r.polyline) < r.width / 2);
    if (road) errors.push(engineError('COLLISION_ROAD', `Overlaps a mapped road${road.name ? ` (${road.name})` : ''}.`, { details: { featureId: road.id } }));
    const rail = ctx.region.railways.find((r) => !r.tunnel && ringPolylineDistance(ring, r.polyline) < 4);
    if (rail) errors.push(engineError('COLLISION_ROAD', 'Overlaps a mapped railway corridor.', { details: { featureId: rail.id } }));
    for (const p of others(world, opts)) {
      if (p.placement.mode !== 'proposed-road') continue;
      const link = sites.proposedRoads.find((l) => l.id === p.placement.proposedRoadId);
      if (link && ringPolylineDistance(ring, link.polyline) < LINK_CLEARANCE_M) errors.push(engineError('COLLISION_ROAD', `Overlaps ${p.name}.`, { details: { infrastructureId: p.id } }));
    }
  }
  const hitItem = others(world, opts).find((p) => p.footprint !== null && ringOverlapsPolygon(ring, [p.footprint]));
  if (hitItem) errors.push(engineError('COLLISION_INFRASTRUCTURE', `Overlaps ${hitItem.name}.`, { details: { infrastructureId: hitItem.id } }));
  return errors;
}

function nearestRoad(roads: readonly RoadFeature[], x: number, z: number): { road: RoadFeature; distance: number } | null {
  let best: { road: RoadFeature; distance: number } | null = null;
  for (const r of roads) {
    const d = distanceToFlat(x, z, r.polyline, false);
    if (!best || d < best.distance) best = { road: r, distance: d };
  }
  return best;
}

/** Bearing (rotationDeg convention) of the road segment nearest to (x, z). */
function roadAlignment(road: RoadFeature, x: number, z: number): number {
  let best = Infinity;
  let deg = 0;
  const l = road.polyline;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const ax = l[i] as number;
    const az = l[i + 1] as number;
    const bx = l[i + 2] as number;
    const bz = l[i + 3] as number;
    const d = distanceToFlat(x, z, [ax, az, bx, bz], false);
    if (d < best) {
      best = d;
      deg = (Math.atan2(-(bz - az), bx - ax) * 180) / Math.PI;
    }
  }
  // A rectangle is symmetric under 180°, so keep the angle in [0, 180).
  return normalizeRotation(((deg % 180) + 180) % 180);
}

function resolveSite(world: PlacementWorld, item: PlaceableItem, req: PlacementRequest, opts: PlacementOptions): Result<ResolvedPlacement> {
  const fp = item.footprint;
  if (!fp) return fail(engineError('INVALID_INPUT', 'This item has no footprint.'));
  if (!validPoint(req.position)) return fail(engineError('INVALID_INPUT', 'A finite position {x, z} is required.', { field: 'position' }));
  const raw = req.rotationDeg ?? 0;
  if (!Number.isFinite(raw)) return fail(engineError('INVALID_INPUT', 'rotationDeg must be a finite number.', { field: 'rotationDeg' }));
  const rotationDeg = item.placement.rotatable ? normalizeRotation(raw) : 0;
  const { x, z } = req.position;
  const ring = rectangleFootprint(x, z, fp.width, fp.depth, rotationDeg).map(round2);
  const zone = containingZone(world, ring);
  if (!zone) {
    const inRegion = boundsContainPoint(world.ctx.region.bounds.local, x, z);
    return fail(inRegion
      ? engineError('OUTSIDE_EDITABLE_ZONE', 'The footprint must lie entirely inside an intervention zone.', { field: 'position' })
      : engineError('OUT_OF_BOUNDS', 'Outside the playable area.', { field: 'position' }));
  }
  if (item.placement.zoneKinds.length > 0 && !item.placement.zoneKinds.some((k) => zone.kinds.includes(k))) {
    return fail(engineError('OUTSIDE_EDITABLE_ZONE', `Needs a zone of type: ${item.placement.zoneKinds.join(' or ')}.`, { field: 'position', details: { zoneId: zone.zone.id } }));
  }
  const errors = footprintObstacles(world, item, ring, opts, false);
  // Road access. Extension zones are fictional and assumed to be served by fictional access roads.
  const access = item.placement.roadAccessWithinM;
  if (access !== null && !zone.extension) {
    const box = { minX: x - access - 60, minZ: z - access - 60, maxX: x + access + 60, maxZ: z + access + 60 };
    const reachable = world.ctx.roadIndex.query(box).some((r) => !r.tunnel && !r.bridge && (item.placement.roadClasses.length === 0 || item.placement.roadClasses.includes(r.roadClass)) && ringPolylineDistance(ring, r.polyline) - r.width / 2 <= access);
    if (!reachable) errors.push(engineError('NO_ROAD_ACCESS', `Needs an at-grade ${item.placement.roadClasses.length ? item.placement.roadClasses.join('/') + ' ' : ''}road within ${access} m.`, { field: 'position', details: { withinM: access } }));
  }
  const max = checkMaxPerGame(world, item, opts);
  if (max) errors.push(max);
  if (errors.length > 0) return fail(...errors);
  const cost = costFor(item, 1);
  return ok({
    placement: { mode: 'site', position: { x: round2(x), z: round2(z) }, rotationDeg, targetFeatureId: null, proposedRoadId: null, zoneId: zone.zone.id },
    footprint: ring,
    quantity: 1,
    constructionCost: cost.construction,
    maintenancePerTurn: cost.maintenance,
    anchor: { x: round2(x), z: round2(z) },
    line: null,
    inExtensionZone: zone.extension,
  });
}

function resolveRoadside(world: PlacementWorld, item: PlaceableItem, req: PlacementRequest, opts: PlacementOptions): Result<ResolvedPlacement> {
  const fp = item.footprint;
  if (!fp) return fail(engineError('INVALID_INPUT', 'This item has no footprint.'));
  if (!validPoint(req.position)) return fail(engineError('INVALID_INPUT', 'A finite position {x, z} is required.', { field: 'position' }));
  const { x, z } = req.position;
  if (!boundsContainPoint(world.ctx.region.bounds.local, x, z)) return fail(engineError('OUT_OF_BOUNDS', 'Outside the mapped region.', { field: 'position' }));
  const reach = 40;
  const candidates = world.ctx.roadIndex
    .query({ minX: x - reach, minZ: z - reach, maxX: x + reach, maxZ: z + reach })
    .filter((r) => !r.tunnel && !r.bridge && item.placement.roadClasses.includes(r.roadClass));
  const near = nearestRoad(candidates, x, z);
  if (!near || near.distance > near.road.width / 2 + ROADSIDE_REACH_M) {
    return fail(engineError('NO_ROAD_ACCESS', `Must be placed beside an at-grade ${item.placement.roadClasses.join('/')} road.`, { field: 'position' }));
  }
  // Roadside items always follow the road direction (width along the road).
  const rotationDeg = roadAlignment(near.road, x, z);
  const ring = rectangleFootprint(x, z, fp.width, fp.depth, rotationDeg).map(round2);
  const errors = footprintObstacles(world, item, ring, opts, true);
  const max = checkMaxPerGame(world, item, opts);
  if (max) errors.push(max);
  if (errors.length > 0) return fail(...errors);
  const cost = costFor(item, 1);
  return ok({
    placement: { mode: 'roadside', position: { x: round2(x), z: round2(z) }, rotationDeg, targetFeatureId: near.road.id, proposedRoadId: null, zoneId: null },
    footprint: ring,
    quantity: 1,
    constructionCost: cost.construction,
    maintenancePerTurn: cost.maintenance,
    anchor: { x: round2(x), z: round2(z) },
    line: null,
    inExtensionZone: false,
  });
}

/** Retrofits on one mapped feature: the same item twice, or two items of one exclusive group. */
function alreadyApplied(world: PlacementWorld, item: PlaceableItem, featureId: string, opts: PlacementOptions): EngineError | null {
  const group = item.placement.exclusiveGroup;
  const clash = others(world, opts).find((p) => {
    if (p.placement.targetFeatureId !== featureId || p.placement.mode !== item.placement.mode) return false;
    if (p.definitionId === item.definitionId) return true;
    return group !== undefined && p.exclusiveGroup === group;
  });
  if (!clash) return null;
  return engineError('ALREADY_APPLIED', clash.definitionId === item.definitionId ? 'Already applied to this feature.' : `Conflicts with ${clash.name} on the same feature.`, { field: 'targetFeatureId', details: { infrastructureId: clash.id } });
}

function resolveRetrofit(world: PlacementWorld, item: PlaceableItem, req: PlacementRequest, opts: PlacementOptions): Result<ResolvedPlacement> {
  const id = req.targetFeatureId;
  if (typeof id !== 'string' || id.length === 0) return fail(engineError('INVALID_INPUT', 'targetFeatureId is required.', { field: 'targetFeatureId' }));
  const feature = world.ctx.features.get(id);
  if (!feature) return fail(engineError('NOT_FOUND', `No mapped feature ${id}.`, { field: 'targetFeatureId' }));
  const mode = item.placement.mode;
  let quantity = 1;
  let anchor: LocalPoint;
  let line: readonly number[] | null = null;
  if (mode === 'road-retrofit') {
    if (feature.kind !== 'road') return fail(engineError('NOT_ELIGIBLE_TARGET', 'Choose a road.', { field: 'targetFeatureId' }));
    const road: RoadFeature = feature;
    if (road.tunnel || road.bridge) return fail(engineError('NOT_ELIGIBLE_TARGET', 'Not available on bridges, flyovers or tunnels.', { field: 'targetFeatureId' }));
    if (!item.placement.roadClasses.includes(road.roadClass)) return fail(engineError('NOT_ELIGIBLE_TARGET', `Only for ${item.placement.roadClasses.join('/')} roads.`, { field: 'targetFeatureId', details: { roadClass: road.roadClass } }));
    quantity = round2(road.lengthM);
    const mid = Math.floor(vertexCount(road.polyline) / 2);
    anchor = { x: road.polyline[mid * 2] as number, z: road.polyline[mid * 2 + 1] as number };
    line = road.polyline;
  } else if (mode === 'building-retrofit') {
    if (feature.kind !== 'building') return fail(engineError('NOT_ELIGIBLE_TARGET', 'Choose a building.', { field: 'targetFeatureId' }));
    const b: BuildingFeature = feature;
    const rule = item.placement.building;
    if (rule && (b.areaM2 < rule.minAreaM2 || b.areaM2 > rule.maxAreaM2)) return fail(engineError('NOT_ELIGIBLE_TARGET', `Needs a building footprint between ${rule.minAreaM2} and ${rule.maxAreaM2} m².`, { field: 'targetFeatureId', details: { areaM2: b.areaM2 } }));
    if (rule && rule.types.length > 0 && !rule.types.includes(b.buildingType)) return fail(engineError('NOT_ELIGIBLE_TARGET', `Only for building types: ${rule.types.join(', ')}.`, { field: 'targetFeatureId' }));
    quantity = round2(b.areaM2);
    anchor = { x: (b.bbox.minX + b.bbox.maxX) / 2, z: (b.bbox.minZ + b.bbox.maxZ) / 2 };
  } else {
    if (feature.kind !== 'poi') return fail(engineError('NOT_ELIGIBLE_TARGET', 'Choose a mapped facility.', { field: 'targetFeatureId' }));
    const poi: PointOfInterest = feature;
    if (!item.placement.facilityCategories.includes(poi.category)) return fail(engineError('NOT_ELIGIBLE_TARGET', `Only for: ${item.placement.facilityCategories.join(', ')}.`, { field: 'targetFeatureId', details: { category: poi.category } }));
    anchor = { x: poi.x, z: poi.z };
  }
  const errors: EngineError[] = [];
  const dup = alreadyApplied(world, item, id, opts);
  if (dup) errors.push(dup);
  const max = checkMaxPerGame(world, item, opts);
  if (max) errors.push(max);
  if (errors.length > 0) return fail(...errors);
  const cost = costFor(item, quantity);
  return ok({
    placement: { mode, position: null, rotationDeg: 0, targetFeatureId: id, proposedRoadId: null, zoneId: null },
    footprint: null,
    quantity,
    constructionCost: cost.construction,
    maintenancePerTurn: cost.maintenance,
    anchor: { x: round2(anchor.x), z: round2(anchor.z) },
    line,
    inExtensionZone: false,
  });
}

function resolveProposedRoad(world: PlacementWorld, item: PlaceableItem, req: PlacementRequest, opts: PlacementOptions): Result<ResolvedPlacement> {
  const id = req.proposedRoadId;
  if (typeof id !== 'string') return fail(engineError('INVALID_INPUT', 'proposedRoadId is required.', { field: 'proposedRoadId' }));
  const link: ProposedRoad | undefined = world.sites.proposedRoads.find((l) => l.id === id);
  if (!link) return fail(engineError('NOT_FOUND', `No proposed link ${id} in this region.`, { field: 'proposedRoadId' }));
  const errors: EngineError[] = [];
  const built = others(world, opts).find((p) => p.placement.proposedRoadId === id);
  if (built) errors.push(engineError('ALREADY_APPLIED', 'This link is already built.', { field: 'proposedRoadId', details: { infrastructureId: built.id } }));
  const blocking = others(world, opts).find((p) => p.footprint !== null && ringPolylineDistance(p.footprint, link.polyline) < LINK_CLEARANCE_M);
  if (blocking) errors.push(engineError('COLLISION_INFRASTRUCTURE', `${blocking.name} blocks this link.`, { field: 'proposedRoadId', details: { infrastructureId: blocking.id } }));
  const max = checkMaxPerGame(world, item, opts);
  if (max) errors.push(max);
  if (errors.length > 0) return fail(...errors);
  const cost = costFor(item, link.lengthM);
  const p = link.polyline;
  return ok({
    placement: { mode: 'proposed-road', position: null, rotationDeg: 0, targetFeatureId: null, proposedRoadId: id, zoneId: null },
    footprint: null,
    quantity: link.lengthM,
    constructionCost: cost.construction,
    maintenancePerTurn: cost.maintenance,
    anchor: { x: round2(((p[0] as number) + (p[p.length - 2] as number)) / 2), z: round2(((p[1] as number) + (p[p.length - 1] as number)) / 2) },
    line: link.polyline,
    inExtensionZone: false,
  });
}

/**
 * Validates a placement request for an item and resolves it. Returns every independent problem
 * found (e.g. both a building collision and missing road access) so the UI can explain them.
 */
export function resolvePlacement(world: PlacementWorld, item: PlaceableItem, req: PlacementRequest, opts: PlacementOptions = {}): Result<ResolvedPlacement> {
  switch (item.placement.mode) {
    case 'site':
      return resolveSite(world, item, req, opts);
    case 'roadside':
      return resolveRoadside(world, item, req, opts);
    case 'road-retrofit':
    case 'building-retrofit':
    case 'facility-retrofit':
      return resolveRetrofit(world, item, req, opts);
    case 'proposed-road':
      return resolveProposedRoad(world, item, req, opts);
  }
}
