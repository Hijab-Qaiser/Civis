import { beforeAll, describe, expect, it } from 'vitest';
import { pointInMultiPolygon, type CivisEngine } from '@civis/engine';
import { createTestEngine, expectOk } from '../../../tests/test-engine.tsx';
import { placementRequest, toolAcceptsKind } from '../../../stores/build.ts';
import { buildInfrastructureMesh } from '../../../scene/geometry/infrastructure.ts';
import { findSitePoint, insideRing, siteCandidates } from './site-search.ts';

describe('site search', () => {
  const square = [0, 0, 100, 0, 100, 60, 0, 60];

  it('proposes the centre first, then points inside the zone only', () => {
    const cands = siteCandidates(square);
    expect(cands[0]).toEqual({ x: 50, z: 30 });
    for (const p of cands) expect(insideRing(square, p.x, p.z)).toBe(true);
    expect(insideRing(square, 101, 30)).toBe(false);
  });

  it('returns the first accepted point, or the centre when nothing is accepted', () => {
    expect(findSitePoint(square, (p) => p.x < 20)).toMatchObject({ accepted: true });
    expect(findSitePoint(square, (p) => p.x < 20).point.x).toBeLessThan(20);
    expect(findSitePoint(square, () => false)).toEqual({ point: { x: 50, z: 30 }, accepted: false });
    expect(findSitePoint(square, null).accepted).toBe(false);
  });
});

describe('placement requests', () => {
  it('maps each tool and mode to the engine request it needs', () => {
    const base = { cursor: { x: 1, z: 2 }, target: 'way/1', rotationDeg: 30 };
    expect(placementRequest({ ...base, tool: { kind: 'catalog', definitionId: 'd', mode: 'site', name: 'n' } })).toEqual({ definitionId: 'd', position: { x: 1, z: 2 }, rotationDeg: 30 });
    expect(placementRequest({ ...base, tool: { kind: 'catalog', definitionId: 'd', mode: 'roadside', name: 'n' } })).toEqual({ definitionId: 'd', position: { x: 1, z: 2 } });
    expect(placementRequest({ ...base, tool: { kind: 'catalog', definitionId: 'd', mode: 'road-retrofit', name: 'n' } })).toEqual({ definitionId: 'd', targetFeatureId: 'way/1' });
    expect(placementRequest({ ...base, tool: { kind: 'catalog', definitionId: 'd', mode: 'proposed-road', name: 'n' } })).toEqual({ definitionId: 'd', proposedRoadId: 'way/1' });
    expect(placementRequest({ ...base, tool: { kind: 'blueprint', blueprintId: 'b', name: 'n' } })).toEqual({ blueprintId: 'b', position: { x: 1, z: 2 }, rotationDeg: 30 });
    expect(placementRequest({ ...base, cursor: null, tool: { kind: 'blueprint', blueprintId: 'b', name: 'n' } })).toBeNull();
    expect(placementRequest({ ...base, tool: { kind: 'move', infrastructureId: 'i', name: 'n' } })).toBeNull();
  });

  it('routes map clicks to the target kind the tool needs', () => {
    expect(toolAcceptsKind({ kind: 'catalog', definitionId: 'd', mode: 'road-retrofit', name: 'n' }, 'road')).toBe(true);
    expect(toolAcceptsKind({ kind: 'catalog', definitionId: 'd', mode: 'road-retrofit', name: 'n' }, 'building')).toBe(false);
    expect(toolAcceptsKind({ kind: 'catalog', definitionId: 'd', mode: 'site', name: 'n' }, 'road')).toBe(false);
  });
});

describe.each(['kalma-chowk', 'gulberg-liberty', 'lakshmi-chowk'])('construction in %s (real data, real engine)', (regionId) => {
  let engine: CivisEngine;
  beforeAll(async () => {
    engine = createTestEngine().engine;
    expectOk(await engine.createGame({ mode: 'sandbox', regionId }));
  });

  it('site search finds an engine-accepted spot for a road-access design, and the mesh sits in its footprint', () => {
    const bp = expectOk(engine.createBlueprint({ name: 'Stop', baseId: 'base-bus-station', components: [{ componentId: 'mat-concrete', count: 1 }, { componentId: 'roof-standard', count: 1 }] })).blueprint;
    const zones = expectOk(engine.getEditableZones()).zones;
    let placed = false;
    for (const z of zones) {
      const { point, accepted } = findSitePoint(z.polygon, (p) => engine.validatePlacement({ blueprintId: bp.id, position: p, rotationDeg: 0 }).ok);
      if (!accepted) continue;
      expectOk(engine.placeInfrastructure({ blueprintId: bp.id, position: point, rotationDeg: 0 }));
      placed = true;
      break;
    }
    expect(placed).toBe(true);

    const state = expectOk(engine.getGameState());
    const changeSet = expectOk(engine.getChangeSet());
    const definitions = new Map(engine.getInfrastructureCatalog().map((e) => [e.definition.id, e.definition]));
    const region = expectOk(engine.getRegionGeometry()).region;
    const mesh = buildInfrastructureMesh({ state, changeSet, region, definitions });
    const item = state.infrastructure[0]!;
    const range = mesh.ranges.rangeOf(item.id)!;
    expect(range).toBeTruthy();
    const footprint = changeSet.newAssets.find((a) => a.id === item.id)!.footprint!;
    // Every vertex at ground level lies inside the engine's footprint (0.05 m tolerance).
    const pos = mesh.geometry!.getAttribute('position');
    const grown = footprint.slice();
    const cx = footprint.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) / (footprint.length / 2);
    const cz = footprint.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0) / (footprint.length / 2);
    for (let i = 0; i < grown.length; i += 2) {
      const dx = grown[i]! - cx;
      const dz = grown[i + 1]! - cz;
      const len = Math.hypot(dx, dz);
      grown[i] = cx + (dx * (len + 0.05)) / len;
      grown[i + 1] = cz + (dz * (len + 0.05)) / len;
    }
    for (let v = range.start * 3; v < (range.start + range.count) * 3; v++) {
      expect(pointInMultiPolygon(pos.getX(v), pos.getZ(v), [[grown]])).toBe(true);
    }
  });
});
