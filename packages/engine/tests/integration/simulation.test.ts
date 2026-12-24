/**
 * Simulation rules on the real regions: determinism, bounds, monotonic benefits, diminishing
 * returns, location dependence, trade-offs, maintenance deficits and event modifiers.
 */
import { describe, expect, it } from 'vitest';
import {
  catalogById,
  computeSimulation,
  DEFAULT_CATALOG,
  DEFAULT_SCENARIOS,
  METRIC_IDS,
  placeableFromDefinition,
  resolvePlacement,
  SIMULATION_DISCLAIMER,
  type PlacedInfrastructure,
  type PlacementRequest,
  type SimulationResult,
  type TemporaryModifier,
} from '../../src/index.ts';
import { loadContext, placedFrom, ringCentre, sitesFor } from '../helpers/regions.ts';

const CATALOG = catalogById(DEFAULT_CATALOG);
const registry = { catalog: CATALOG };
const scenarioFor = (regionId: string) => DEFAULT_SCENARIOS.find((s) => s.regionId === regionId)!;

function simulate(regionId: string, infrastructure: readonly PlacedInfrastructure[] = [], extra: { modifiers?: TemporaryModifier[]; maintenanceDeficit?: number; turn?: number } = {}): SimulationResult {
  return computeSimulation({
    ctx: loadContext(regionId),
    sites: sitesFor(regionId),
    registry,
    assumptions: scenarioFor(regionId).assumptions,
    infrastructure,
    modifiers: extra.modifiers ?? [],
    maintenanceDeficit: extra.maintenanceDeficit ?? 0,
    turn: extra.turn ?? 5,
    maintenanceMultiplier: 1,
  });
}

let counter = 0;
function build(regionId: string, definitionId: string, req: PlacementRequest, builtTurn = 0): PlacedInfrastructure {
  const def = CATALOG.get(definitionId)!;
  const r = resolvePlacement({ ctx: loadContext(regionId), sites: sitesFor(regionId), state: { infrastructure: [], extensionZones: [] } }, placeableFromDefinition(def), req);
  if (!r.ok) throw new Error(`${definitionId}: ${r.errors.map((e) => e.code).join(',')}`);
  return placedFrom(`inf-${++counter}`, definitionId, r.value, { category: def.category, builtTurn });
}

/** First mapped road on which the retrofit is valid, optionally ranked. */
function roadTarget(regionId: string, definitionId: string, rank: (line: readonly number[]) => number = () => 0): string {
  const def = CATALOG.get(definitionId)!;
  const w = { ctx: loadContext(regionId), sites: sitesFor(regionId), state: { infrastructure: [], extensionZones: [] } };
  const roads = [...loadContext(regionId).region.roads].sort((a, b) => rank(a.polyline) - rank(b.polyline) || b.lengthM - a.lengthM);
  for (const r of roads) if (resolvePlacement(w, placeableFromDefinition(def), { targetFeatureId: r.id }).ok) return r.id;
  throw new Error(`no target for ${definitionId}`);
}

const distTo = (p: { x: number; z: number }) => (line: readonly number[]) => {
  let best = Infinity;
  for (let i = 0; i < line.length; i += 2) best = Math.min(best, Math.hypot(line[i]! - p.x, line[i + 1]! - p.z));
  return best;
};

describe('baseline', () => {
  for (const regionId of ['gulberg-liberty', 'lakshmi-chowk', 'kalma-chowk']) {
    it(`${regionId}: bounded metrics with explainable breakdowns`, () => {
      const sim = simulate(regionId);
      for (const m of METRIC_IDS) {
        expect(sim.metrics[m]).toBeGreaterThanOrEqual(0);
        expect(sim.metrics[m]).toBeLessThanOrEqual(100);
        const b = sim.breakdowns[m];
        expect(b.value).toBe(sim.metrics[m]);
        expect(b.provenance).toBe('simulated');
        expect(b.components.length).toBeGreaterThan(0);
        expect(b.summary.length).toBeGreaterThan(0);
      }
      expect(sim.disclaimer).toBe(SIMULATION_DISCLAIMER);
      expect(sim.floodHotspots.length).toBe(scenarioFor(regionId).assumptions.floodHotspots);
      for (const h of sim.floodHotspots) expect(h.provenance).toBe('simulated');
      expect(sim.infrastructureCount).toBe(0);
      expect(sim.maintenancePerTurn).toBe(0);
    });
  }

  it('is deterministic', () => {
    const zone = sitesFor('kalma-chowk').zones[0]!;
    const items = [build('kalma-chowk', 'pocket-park', { position: ringCentre(zone.polygon) })];
    expect(simulate('kalma-chowk', items)).toEqual(simulate('kalma-chowk', items));
  });
});

describe('effects', () => {
  const regionId = 'gulberg-liberty';
  const zones = sitesFor(regionId).zones;

  it('a park improves air, sustainability and satisfaction and never worsens anything', () => {
    const base = simulate(regionId);
    const park = simulate(regionId, [build(regionId, 'urban-park', { position: ringCentre(zones.find((z) => z.kinds.includes('large'))!.polygon) })]);
    expect(park.metrics.airQuality).toBeGreaterThan(base.metrics.airQuality);
    expect(park.metrics.sustainability).toBeGreaterThan(base.metrics.sustainability);
    for (const m of METRIC_IDS) expect(park.metrics[m]).toBeGreaterThanOrEqual(base.metrics[m]);
    expect(park.items).toHaveLength(1);
    expect(park.items[0]!.effectiveness).toBeGreaterThan(0);
  });

  it('identical items have diminishing returns', () => {
    // Metrics are published to one decimal, so compare gains with that tolerance.
    const at = { position: ringCentre(zones.find((z) => z.kinds.includes('large'))!.polygon) };
    const gains: number[] = [];
    let prev = simulate(regionId).metrics.airQuality;
    const items: PlacedInfrastructure[] = [];
    for (let i = 0; i < 5; i++) {
      items.push(build(regionId, 'urban-park', at));
      const now = simulate(regionId, items).metrics.airQuality;
      gains.push(now - prev);
      prev = now;
    }
    expect(gains[0]).toBeGreaterThan(0.5);
    for (let i = 1; i < gains.length; i++) expect(gains[i]!).toBeLessThanOrEqual(gains[i - 1]! + 0.1 + 1e-9);
    expect(gains.at(-1)!).toBeLessThan(gains[0]! / 2);
    const factors = simulate(regionId, items).items.map((c) => c.stackingFactor);
    for (let i = 1; i < factors.length; i++) expect(factors[i]!).toBeLessThan(factors[i - 1]!);
  });

  it('the same item has a different impact in different places', () => {
    const results = zones.slice(0, 6).map((z) => simulate(regionId, [build(regionId, 'pocket-park', { position: ringCentre(z.polygon) })]).items[0]!.locationFactor);
    expect(new Set(results.map((r) => r.toFixed(3))).size).toBeGreaterThan(1);
    for (const f of results) {
      expect(f).toBeGreaterThanOrEqual(0.5);
      expect(f).toBeLessThanOrEqual(1.5);
    }
  });

  it('flood measures help most near the hotspot they protect', () => {
    const r = 'lakshmi-chowk';
    const base = simulate(r);
    const worst = [...base.floodHotspots].sort((a, b) => b.exposure - a.exposure)[0]!;
    const near = simulate(r, [build(r, 'drainage-upgrade', { targetFeatureId: roadTarget(r, 'drainage-upgrade', distTo(worst)) })]);
    const far = simulate(r, [build(r, 'drainage-upgrade', { targetFeatureId: roadTarget(r, 'drainage-upgrade', (l) => -distTo(worst)(l)) })]);
    const exposure = (s: SimulationResult) => s.floodHotspots.find((h) => h.id === worst.id)!.exposure;
    expect(exposure(near)).toBeLessThan(exposure(base));
    expect(exposure(near)).toBeLessThan(exposure(far));
    expect(near.metrics.floodResilience).toBeGreaterThan(base.metrics.floodResilience);
  });

  it('road widening trades mobility for runoff', () => {
    const r = 'lakshmi-chowk';
    const base = simulate(r);
    const worst = [...base.floodHotspots].sort((a, b) => b.exposure - a.exposure)[0]!;
    const widened = simulate(r, [build(r, 'road-upgrade', { targetFeatureId: roadTarget(r, 'road-upgrade', distTo(worst)) })]);
    expect(widened.metrics.mobility).toBeGreaterThan(base.metrics.mobility);
    expect(widened.metrics.floodResilience).toBeLessThan(base.metrics.floodResilience);
  });

  it('proposed links shorten detours on the real network', () => {
    const r = 'kalma-chowk';
    const link = sitesFor(r).proposedRoads[0]!;
    const base = simulate(r);
    const linked = simulate(r, [build(r, 'road-link', { proposedRoadId: link.id })]);
    expect(linked.traffic.circuity).toBeLessThan(base.traffic.circuity);
  });

  it('renewables raise the renewable share; solar has no flood effect', () => {
    const base = simulate(regionId);
    const roof = [...loadContext(regionId).region.buildings].sort((a, b) => b.areaM2 - a.areaM2)[0]!;
    const solar = simulate(regionId, [build(regionId, 'rooftop-solar', { targetFeatureId: roof.id })]);
    expect(solar.renewableMWh).toBeGreaterThan(base.renewableMWh);
    expect(solar.metrics.sustainability).toBeGreaterThan(base.metrics.sustainability);
    expect(solar.metrics.floodResilience).toBe(base.metrics.floodResilience);
  });
});

describe('state effects', () => {
  const regionId = 'gulberg-liberty';
  const park = () => build(regionId, 'urban-park', { position: ringCentre(sitesFor(regionId).zones.find((z) => z.kinds.includes('large'))!.polygon) });

  it('unpaid maintenance reduces benefits and satisfaction', () => {
    const items = [park()];
    const paid = simulate(regionId, items);
    const unpaid = simulate(regionId, items, { maintenanceDeficit: 3 });
    expect(unpaid.metrics.airQuality).toBeLessThan(paid.metrics.airQuality);
    expect(unpaid.metrics.satisfaction).toBeLessThan(paid.metrics.satisfaction);
    expect(unpaid.items[0]!.effectiveness).toBeLessThan(paid.items[0]!.effectiveness);
  });

  it('construction disrupts satisfaction only in the build turn', () => {
    const during = simulate(regionId, [build(regionId, 'pocket-park', { position: ringCentre(sitesFor(regionId).zones[0]!.polygon) }, 5)], { turn: 5 });
    const after = simulate(regionId, [build(regionId, 'pocket-park', { position: ringCentre(sitesFor(regionId).zones[0]!.polygon) }, 5)], { turn: 6 });
    expect(during.metrics.satisfaction).toBeLessThan(after.metrics.satisfaction);
  });

  const modifier = (m: Partial<TemporaryModifier>): TemporaryModifier => ({ id: 'event', untilTurn: 99, backgroundPollutionDelta: 0, demandMultiplier: 1, stormMultiplier: 1, satisfactionDelta: 0, ...m });

  it('event modifiers change the matching metrics', () => {
    const base = simulate(regionId);
    expect(simulate(regionId, [], { modifiers: [modifier({ backgroundPollutionDelta: 6 })] }).metrics.airQuality).toBeLessThan(base.metrics.airQuality);
    expect(simulate(regionId, [], { modifiers: [modifier({ demandMultiplier: 1.1 })] }).metrics.mobility).toBeLessThan(base.metrics.mobility);
    expect(simulate(regionId, [], { modifiers: [modifier({ stormMultiplier: 1.3 })] }).metrics.floodResilience).toBeLessThan(base.metrics.floodResilience);
    expect(simulate(regionId, [], { modifiers: [modifier({ satisfactionDelta: -3 })] }).metrics.satisfaction).toBeLessThan(base.metrics.satisfaction);
  });

  it('runs fast enough for interactive previews', () => {
    const items = sitesFor(regionId).zones.map((z) => build(regionId, 'pocket-park', { position: ringCentre(z.polygon) }));
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) simulate(regionId, items);
    expect((performance.now() - t0) / 10).toBeLessThan(100);
  });
});
