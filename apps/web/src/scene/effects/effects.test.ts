import { beforeAll, describe, expect, it } from 'vitest';
import type { CivisEngine, GameState, RegionRenderData } from '@civis/engine';
import { createTestEngine, expectOk } from '../../tests/test-engine.tsx';
import { samplePath, vehiclePaths, type VehiclePath } from './traffic-paths.ts';
import { ambientFor, CALM } from './ambient.ts';
import { coverageOf, exposureColor, exposureLabel, transportData } from '../geometry/analysis.ts';
import { findSitePoint } from '../../features/simulator/build/site-search.ts';

const straight = (oneway: boolean): VehiclePath => ({
  id: 'p',
  xs: new Float32Array([0, 0]),
  ys: new Float32Array([1, 1]),
  zs: new Float32Array([0, 100]),
  cum: new Float32Array([0, 100]),
  length: 100,
  oneway,
  laneOffset: oneway ? 0 : 2,
});

describe('decorative traffic paths', () => {
  it('drives on the left of the direction of travel and faces along the road', () => {
    const out = { x: 0, y: 0, z: 0, heading: 0 };
    // Heading south (+z): left is east (+x).
    samplePath(straight(false), 25, 1, out);
    expect(out.z).toBeCloseTo(25);
    expect(out.x).toBeCloseTo(2);
    expect(out.heading).toBeCloseTo(0);
    // The opposite direction uses the other lane (west) and faces north.
    samplePath(straight(false), 25, -1, out);
    expect(out.z).toBeCloseTo(75);
    expect(out.x).toBeCloseTo(-2);
    expect(Math.abs(out.heading)).toBeCloseTo(Math.PI);
    // Distances wrap, so vehicles loop.
    samplePath(straight(true), 130, 1, out);
    expect(out.z).toBeCloseTo(30);
    expect(out.x).toBeCloseTo(0);
  });
});

describe('effects and overlays from real Lahore data', () => {
  let engine: CivisEngine;
  let data: RegionRenderData;
  beforeAll(async () => {
    engine = createTestEngine().engine;
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'floodproof', difficulty: 'standard' }));
    data = expectOk(engine.getRegionGeometry());
  });

  it('routes vehicles only along mapped drivable roads, at road level', () => {
    const paths = vehiclePaths(data.region);
    expect(paths.length).toBeGreaterThan(10);
    const drivable = new Set(data.region.roads.filter((r) => ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'busway'].some((c) => r.roadClass.startsWith(c))).map((r) => r.id));
    for (const p of paths) {
      expect(drivable.has(p.id)).toBe(true);
      expect(p.length).toBeGreaterThanOrEqual(60);
    }
  });

  it('is calm without events, rains only while a storm event is active, and names the event', () => {
    const state = expectOk(engine.getGameState());
    expect(ambientFor(state, null)).toMatchObject({ rain: 0, haze: 0, events: [] });
    const stormy: GameState = {
      ...state,
      events: [{ turn: state.turn, eventId: 'monsoon-downpour', label: 'Monsoon downpour', description: '', provenance: 'simulated', cost: 0, satisfactionPenalty: 0 } as GameState['events'][number]],
      modifiers: [{ id: `monsoon-downpour@${state.turn}`, untilTurn: state.turn, backgroundPollutionDelta: 0, demandMultiplier: 1, stormMultiplier: 1.25, satisfactionDelta: 0 }],
    };
    const a = ambientFor(stormy, null);
    expect(a.rain).toBeGreaterThan(0);
    expect(a.events).toEqual(['Monsoon downpour']);
    // Once the modifier has expired the rain stops.
    expect(ambientFor({ ...stormy, turn: state.turn + 1 }, null).rain).toBe(0);
    expect(CALM.events).toEqual([]);
  });

  it('shows coverage circles for what was built, with radii from the engine definitions', () => {
    const catalog = engine.getInfrastructureCatalog();
    const defs = new Map(catalog.map((c) => [c.definition.id, c.definition]));
    const site = catalog.find((c) => c.definition.placement.mode === 'site' && c.definition.effects.some((e) => (e.radiusM ?? 0) > 0));
    expect(site).toBeTruthy();
    const zones = expectOk(engine.getEditableZones()).zones;
    let placed = false;
    for (const z of zones) {
      const { point, accepted } = findSitePoint(z.polygon, (p) => engine.validatePlacement({ definitionId: site!.definition.id, position: p, rotationDeg: 0 }).ok);
      if (!accepted) continue;
      expectOk(engine.placeInfrastructure({ definitionId: site!.definition.id, position: point, rotationDeg: 0 }));
      placed = true;
      break;
    }
    expect(placed).toBe(true);
    const state = expectOk(engine.getGameState());
    const cov = coverageOf(state, data.region, expectOk(engine.getChangeSet()), defs);
    expect(cov.circles).toHaveLength(1);
    const maxRadius = Math.max(...site!.definition.effects.map((e) => e.radiusM ?? 0));
    expect(cov.circles[0]!.radiusM).toBe(maxRadius);
    expect(cov.circles[0]!.category).toBe(site!.definition.category);
  });

  it('labels flood exposure without colour alone, and counts mapped transit', () => {
    expect(exposureLabel(0.7)).not.toBe(exposureLabel(0.1));
    expect(exposureColor(0.7)).not.toBe(exposureColor(0.1));
    const t = transportData(data.region);
    expect(t.routeCount).toBe(data.region.transitRoutes.length);
    for (const s of t.stops) expect(data.region.pois.some((p) => p.x === s.x && p.z === s.z)).toBe(true);
  });
});
