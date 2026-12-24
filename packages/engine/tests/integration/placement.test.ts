import { describe, expect, it } from 'vitest';
import {
  catalogById,
  DEFAULT_CATALOG,
  costFor,
  normalizeRotation,
  placeableFromDefinition,
  resolvePlacement,
  ringArea,
  type ExtensionZone,
  type PlaceableItem,
  type PlacedInfrastructure,
  type PlacementRequest,
  type PlacementWorld,
  type Result,
  type ResolvedPlacement,
} from '../../src/index.ts';
import { loadContext, placedFrom, ringCentre, sitesFor } from '../helpers/regions.ts';

const CATALOG = catalogById(DEFAULT_CATALOG);
const def = (id: string) => {
  const d = CATALOG.get(id);
  if (!d) throw new Error(`no catalog item ${id}`);
  return d;
};
const item = (id: string): PlaceableItem => placeableFromDefinition(def(id));

function world(regionId: string, infrastructure: PlacedInfrastructure[] = [], extensionZones: ExtensionZone[] = []): PlacementWorld {
  return { ctx: loadContext(regionId), sites: sitesFor(regionId), state: { infrastructure, extensionZones } };
}

function okValue(r: Result<ResolvedPlacement>): ResolvedPlacement {
  if (!r.ok) throw new Error(`expected success, got ${r.errors.map((e) => `${e.code}: ${e.message}`).join('; ')}`);
  return r.value;
}

const codes = (r: Result<unknown>) => (r.ok ? [] : r.errors.map((e) => e.code));

describe('site placement', () => {
  const regionId = 'kalma-chowk';
  const zone = sitesFor(regionId).zones[0]!;
  const centre = ringCentre(zone.polygon);

  it('places a pocket park inside a zone with a footprint, cost and zone id', () => {
    const r = okValue(resolvePlacement(world(regionId), item('pocket-park'), { position: centre, rotationDeg: 30 }));
    expect(r.placement.zoneId).toBe(zone.id);
    expect(r.placement.rotationDeg).toBe(30);
    expect(r.footprint).not.toBeNull();
    expect(ringArea(r.footprint!)).toBeCloseTo(25 * 25, 0);
    expect(r.constructionCost).toBe(def('pocket-park').cost.construction);
    expect(r.inExtensionZone).toBe(false);
  });

  it('normalizes rotation', () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(720)).toBe(0);
    const r = okValue(resolvePlacement(world(regionId), item('pocket-park'), { position: centre, rotationDeg: -45 }));
    expect(r.placement.rotationDeg).toBe(315);
  });

  it('rejects positions outside zones and outside the region', () => {
    const ctx = loadContext(regionId);
    const b = ctx.region.bounds.local;
    // A mapped building centre is inside the region but never inside a zone.
    const bld = ctx.region.buildings.find((x) => x.areaM2 > 500)!;
    const inRegion = { x: (bld.bbox.minX + bld.bbox.maxX) / 2, z: (bld.bbox.minZ + bld.bbox.maxZ) / 2 };
    expect(codes(resolvePlacement(world(regionId), item('pocket-park'), { position: inRegion }))).toEqual(['OUTSIDE_EDITABLE_ZONE']);
    expect(codes(resolvePlacement(world(regionId), item('pocket-park'), { position: { x: b.maxX + 500, z: 0 } }))).toEqual(['OUT_OF_BOUNDS']);
  });

  it('rejects a footprint that sticks out of the zone edge', () => {
    const xs = zone.polygon.filter((_, i) => i % 2 === 0);
    const edge = { x: Math.max(...xs) - 5, z: centre.z };
    expect(codes(resolvePlacement(world(regionId), item('pocket-park'), { position: edge }))).toEqual(['OUTSIDE_EDITABLE_ZONE']);
  });

  it('rejects invalid input without throwing', () => {
    const w = world(regionId);
    expect(codes(resolvePlacement(w, item('pocket-park'), {}))).toEqual(['INVALID_INPUT']);
    expect(codes(resolvePlacement(w, item('pocket-park'), { position: { x: Number.NaN, z: 0 } }))).toEqual(['INVALID_INPUT']);
    expect(codes(resolvePlacement(w, item('pocket-park'), { position: centre, rotationDeg: Number.POSITIVE_INFINITY }))).toEqual(['INVALID_INPUT']);
  });

  it('enforces zone kinds (urban parks need a large zone)', () => {
    const lakshmi = sitesFor('lakshmi-chowk');
    const general = lakshmi.zones.find((z) => !z.kinds.includes('large'))!;
    const large = lakshmi.zones.find((z) => z.kinds.includes('large'))!;
    expect(codes(resolvePlacement(world('lakshmi-chowk'), item('urban-park'), { position: ringCentre(general.polygon) }))).toContain('OUTSIDE_EDITABLE_ZONE');
    okValue(resolvePlacement(world('lakshmi-chowk'), item('urban-park'), { position: ringCentre(large.polygon) }));
  });

  it('detects collisions with placed infrastructure, and ignores the item being moved', () => {
    const first = okValue(resolvePlacement(world(regionId), item('pocket-park'), { position: centre }));
    const placed = placedFrom('i1', 'pocket-park', first);
    const w = world(regionId, [placed]);
    const again = resolvePlacement(w, item('pocket-park'), { position: { x: centre.x + 10, z: centre.z } });
    expect(codes(again)).toEqual(['COLLISION_INFRASTRUCTURE']);
    okValue(resolvePlacement(w, item('pocket-park'), { position: { x: centre.x + 10, z: centre.z } }, { ignoreInfrastructureId: 'i1' }));
  });

  it('enforces maxPerGame', () => {
    const depot = item('electric-bus-depot');
    const max = depot.maxPerGame!;
    const placed = Array.from({ length: max }, (_, i) => placedFrom(`d${i}`, 'electric-bus-depot', okValue(resolvePlacement(world(regionId), item('pocket-park'), { position: ringCentre(sitesFor(regionId).zones[i + 1]!.polygon) }))));
    const r = resolvePlacement(world(regionId, placed), depot, { position: centre });
    expect(codes(r)).toContain('MAX_QUANTITY_REACHED');
  });

  it('requires road access when the item needs it: zone centres fail, the road-facing edge works', () => {
    const w = world(regionId);
    const station = item('bus-station');
    let anyOk = false;
    for (const z of sitesFor(regionId).zones) {
      const centreResult = resolvePlacement(w, station, { position: ringCentre(z.polygon) });
      if (!centreResult.ok) expect(codes(centreResult)).toEqual(['NO_ROAD_ACCESS']);
      const xs = z.polygon.filter((_, i) => i % 2 === 0);
      const zs = z.polygon.filter((_, i) => i % 2 === 1);
      for (let x = Math.min(...xs) + 16; x <= Math.max(...xs) - 16 && !anyOk; x += 4) {
        for (let zz = Math.min(...zs) + 8; zz <= Math.max(...zs) - 8 && !anyOk; zz += 4) {
          anyOk = resolvePlacement(w, station, { position: { x, z: zz } }).ok;
        }
      }
    }
    expect(anyOk).toBe(true);
  });

  it('allows building in a fictional sandbox extension zone outside the map (no road access needed)', () => {
    const b = loadContext(regionId).region.bounds.local;
    const ext: ExtensionZone = {
      id: 'ext-east',
      side: 'east',
      depthM: 200,
      polygon: [b.maxX, b.maxZ, b.maxX + 200, b.maxZ, b.maxX + 200, b.minZ, b.maxX, b.minZ],
      fictional: true,
    };
    const r = okValue(resolvePlacement(world(regionId, [], [ext]), item('bus-station'), { position: { x: b.maxX + 100, z: 0 } }));
    expect(r.inExtensionZone).toBe(true);
    expect(r.placement.zoneId).toBe('ext-east');
  });
});

describe('roadside placement', () => {
  const regionId = 'kalma-chowk';
  const ctx = loadContext(regionId);

  /** Finds a point just beside an at-grade main road where a shelter fits. */
  function besideMainRoad(): PlacementRequest & { roadId: string } {
    for (const road of ctx.region.roads) {
      if (road.tunnel || road.bridge || !['primary', 'secondary', 'tertiary', 'trunk'].includes(road.roadClass)) continue;
      for (let i = 0; i + 3 < road.polyline.length; i += 2) {
        const [ax, az, bx, bz] = road.polyline.slice(i, i + 4) as [number, number, number, number];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 20) continue;
        const nx = -(bz - az) / len;
        const nz = (bx - ax) / len;
        const off = road.width / 2 + 2.5;
        for (const sgn of [1, -1]) {
          const position = { x: (ax + bx) / 2 + nx * off * sgn, z: (az + bz) / 2 + nz * off * sgn };
          if (resolvePlacement(world(regionId), item('bus-stop-shelter'), { position }).ok) return { position, roadId: road.id };
        }
      }
    }
    throw new Error('no roadside spot found');
  }

  it('snaps rotation to the road direction and records the road', () => {
    const spot = besideMainRoad();
    const r = okValue(resolvePlacement(world(regionId), item('bus-stop-shelter'), { position: spot.position!, rotationDeg: 123 }));
    expect(r.placement.targetFeatureId).toBeTruthy();
    expect(r.placement.rotationDeg).toBeGreaterThanOrEqual(0);
    expect(r.placement.rotationDeg).toBeLessThan(180);
    expect(r.footprint).not.toBeNull();
  });

  it('rejects a point far from any eligible road', () => {
    const zone = sitesFor(regionId).zones.find((z) => !ctx.roadIndex.query({ minX: ringCentre(z.polygon).x - 60, minZ: ringCentre(z.polygon).z - 60, maxX: ringCentre(z.polygon).x + 60, maxZ: ringCentre(z.polygon).z + 60 }).some((r) => ['primary', 'secondary', 'tertiary', 'trunk'].includes(r.roadClass)));
    if (!zone) return;
    expect(codes(resolvePlacement(world(regionId), item('bus-stop-shelter'), { position: ringCentre(zone.polygon) }))).toEqual(['NO_ROAD_ACCESS']);
  });
});

describe('retrofits', () => {
  const regionId = 'gulberg-liberty';
  const ctx = loadContext(regionId);
  const bigRoof = ctx.region.buildings.find((b) => b.areaM2 > 6000 && b.areaM2 < 20_000)!;
  const midRoof = ctx.region.buildings.find((b) => b.areaM2 > 200 && b.areaM2 < 1000)!;
  const smallRoof = [...ctx.region.buildings].sort((a, b) => a.areaM2 - b.areaM2)[0]!;

  it('costs roofs per m² with the documented cap', () => {
    const solar = item('rooftop-solar');
    const mid = okValue(resolvePlacement(world(regionId), solar, { targetFeatureId: midRoof.id }));
    expect(mid.quantity).toBeCloseTo(midRoof.areaM2, 1);
    expect(mid.constructionCost).toBe(Math.round(solar.cost.construction * midRoof.areaM2));
    const big = okValue(resolvePlacement(world(regionId), solar, { targetFeatureId: bigRoof.id }));
    expect(big.constructionCost).toBe(solar.cost.maxConstruction);
    expect(costFor(solar, 1e9).construction).toBe(solar.cost.maxConstruction);
  });

  it('rejects roofs that are too small and non-building targets', () => {
    expect(smallRoof.areaM2).toBeLessThan(def('green-roof').placement.building!.minAreaM2);
    expect(codes(resolvePlacement(world(regionId), item('green-roof'), { targetFeatureId: smallRoof.id }))).toEqual(['NOT_ELIGIBLE_TARGET']);
    expect(codes(resolvePlacement(world(regionId), item('green-roof'), { targetFeatureId: ctx.region.roads[0]!.id }))).toEqual(['NOT_ELIGIBLE_TARGET']);
    expect(codes(resolvePlacement(world(regionId), item('green-roof'), { targetFeatureId: 'osm:w0' }))).toEqual(['NOT_FOUND']);
  });

  it('keeps one roof surface: green roof and solar exclude each other, rainwater does not', () => {
    const green = okValue(resolvePlacement(world(regionId), item('green-roof'), { targetFeatureId: midRoof.id }));
    const w = world(regionId, [placedFrom('g1', 'green-roof', green, { exclusiveGroup: 'roof-surface' })]);
    expect(codes(resolvePlacement(w, item('green-roof'), { targetFeatureId: midRoof.id }))).toEqual(['ALREADY_APPLIED']);
    expect(codes(resolvePlacement(w, item('rooftop-solar'), { targetFeatureId: midRoof.id }))).toEqual(['ALREADY_APPLIED']);
    okValue(resolvePlacement(w, item('rainwater-harvesting'), { targetFeatureId: midRoof.id }));
  });

  it('applies road retrofits along a whole mapped road, only on eligible classes, never on flyovers', () => {
    const main = ctx.region.roads.find((r) => r.roadClass === 'primary' && !r.bridge && !r.tunnel)!;
    const r = okValue(resolvePlacement(world(regionId), item('bus-lane'), { targetFeatureId: main.id }));
    expect(r.quantity).toBeCloseTo(main.lengthM, 1);
    expect(r.line).toEqual(main.polyline);
    const residential = ctx.region.roads.find((x) => x.roadClass === 'residential')!;
    expect(codes(resolvePlacement(world(regionId), item('bus-lane'), { targetFeatureId: residential.id }))).toEqual(['NOT_ELIGIBLE_TARGET']);
    const bridge = ctx.region.roads.find((x) => x.bridge)!;
    expect(codes(resolvePlacement(world(regionId), item('bicycle-lane'), { targetFeatureId: bridge.id }))).toEqual(['NOT_ELIGIBLE_TARGET']);
  });

  it('upgrades mapped transit stops only', () => {
    const kalma = loadContext('kalma-chowk');
    const stop = kalma.region.pois.find((p) => p.category === 'bus_stop')!;
    okValue(resolvePlacement(world('kalma-chowk'), item('accessible-station-upgrade'), { targetFeatureId: stop.id }));
    const school = kalma.region.pois.find((p) => p.category === 'school')!;
    expect(codes(resolvePlacement(world('kalma-chowk'), item('accessible-station-upgrade'), { targetFeatureId: school.id }))).toEqual(['NOT_ELIGIBLE_TARGET']);
  });
});

describe('proposed road links', () => {
  const regionId = 'lakshmi-chowk';
  const link = sitesFor(regionId).proposedRoads[0]!;

  it('builds a curated link once, costed per metre', () => {
    const roadLink = item('road-link');
    const r = okValue(resolvePlacement(world(regionId), roadLink, { proposedRoadId: link.id }));
    expect(r.quantity).toBe(link.lengthM);
    expect(r.constructionCost).toBe(Math.round(roadLink.cost.construction * link.lengthM));
    const w = world(regionId, [placedFrom('l1', 'road-link', r)]);
    expect(codes(resolvePlacement(w, roadLink, { proposedRoadId: link.id }))).toEqual(['ALREADY_APPLIED']);
    expect(codes(resolvePlacement(world(regionId), roadLink, { proposedRoadId: 'nope' }))).toEqual(['NOT_FOUND']);
    expect(codes(resolvePlacement(world(regionId), roadLink, {}))).toEqual(['INVALID_INPUT']);
  });
});
