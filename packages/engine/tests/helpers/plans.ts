/** A winning strategy per scenario, shared by the balance tests and the web app's end-to-end tests. */
import { DEFAULT_SCENARIOS, type CivisEngine, type Difficulty, type PlacementRequestInput, type RoadClass } from '../../src/index.ts';
import { expectOk, findRoadsidePosition, findSitePosition, type PlanStep } from './engine.ts';

const MAIN: RoadClass[] = ['trunk', 'primary', 'secondary', 'tertiary'];

/** Next valid retrofit on mapped roads, ordered by `rank` (lower first). */
function roadRetrofit(definitionId: string, classes: readonly RoadClass[] | null, rank: (engine: CivisEngine, line: readonly number[], length: number) => number) {
  return (engine: CivisEngine): PlacementRequestInput | null => {
    const roads = expectOk(engine.getRegionGeometry()).region.roads
      .filter((r) => !r.tunnel && !r.bridge && (!classes || classes.includes(r.roadClass)))
      .map((r) => ({ r, k: rank(engine, r.polyline, r.lengthM) }))
      .sort((a, b) => a.k - b.k || (a.r.id < b.r.id ? -1 : 1));
    for (const { r } of roads) {
      const req = { definitionId, targetFeatureId: r.id };
      if (engine.validatePlacement(req).ok) return req;
    }
    return null;
  };
}
const longestFirst = (_e: CivisEngine, _l: readonly number[], len: number) => -len;
/** Distance to the currently worst-exposed simulated hotspot (what the flood overlay shows). */
const nearWorstHotspot = (engine: CivisEngine, line: readonly number[]) => {
  const hs = [...expectOk(engine.calculateMetrics()).floodHotspots].sort((a, b) => b.exposure - a.exposure);
  const h = hs[0]!;
  let best = Infinity;
  for (let i = 0; i < line.length; i += 2) best = Math.min(best, Math.hypot((line[i] as number) - h.x, (line[i + 1] as number) - h.z));
  return best;
};

/** The zone position whose previewed impact on `metric` is largest (the UI's impact preview). */
function bestSiteByPreview(definitionId: string, metric: 'floodResilience') {
  return (engine: CivisEngine): PlacementRequestInput | null => {
    let best: { req: PlacementRequestInput; gain: number } | null = null;
    for (const z of expectOk(engine.getEditableZones()).zones) {
      const xs = z.polygon.filter((_, i) => i % 2 === 0);
      const zs = z.polygon.filter((_, i) => i % 2 === 1);
      for (let x = Math.min(...xs) + 22; x <= Math.max(...xs) - 22; x += 12) {
        for (let zz = Math.min(...zs) + 17; zz <= Math.max(...zs) - 17; zz += 12) {
          const req = { definitionId, position: { x, z: zz } };
          const p = engine.validatePlacement(req);
          if (p.ok && (p.value.predictedMetricChange[metric] ?? 0) > (best?.gain ?? 0)) best = { req, gain: p.value.predictedMetricChange[metric] ?? 0 };
        }
      }
    }
    return best?.req ?? null;
  };
}

/** Next valid roof retrofit, largest roofs first. */
function roofRetrofit(definitionId: string) {
  return (engine: CivisEngine): PlacementRequestInput | null => {
    const buildings = [...expectOk(engine.getRegionGeometry()).region.buildings].sort((a, b) => b.areaM2 - a.areaM2 || (a.id < b.id ? -1 : 1));
    for (const b of buildings) {
      const req = { definitionId, targetFeatureId: b.id };
      if (engine.validatePlacement(req).ok) return req;
    }
    return null;
  };
}

const times = (n: number, label: string, f: PlanStep['request']): PlanStep[] => Array.from({ length: n }, (_, i) => ({ label: `${label} ${i + 1}`, request: f }));

export const PLANS: Record<string, (engine: CivisEngine) => PlanStep[]> = {
  'clean-air': () => [
    ...times(2, 'rooftop solar', roofRetrofit('rooftop-solar')),
    ...times(8, 'street trees', roadRetrofit('street-trees', MAIN, longestFirst)),
    ...times(3, 'bus shelter', (e) => findRoadsidePosition(e, 'bus-stop-shelter')),
    { label: 'electric bus depot', request: (e) => findSitePosition(e, { definitionId: 'electric-bus-depot' }) },
    ...times(4, 'bicycle lane', roadRetrofit('bicycle-lane', MAIN, longestFirst)),
    { label: 'urban park', request: (e) => findSitePosition(e, { definitionId: 'urban-park' }) },
    ...times(12, 'street trees', roadRetrofit('street-trees', null, longestFirst)),
    ...times(2, 'pocket park', (e) => findSitePosition(e, { definitionId: 'pocket-park' })),
    ...times(3, 'green roof', roofRetrofit('green-roof')),
  ],
  floodproof: () => [
    { label: 'retention pond', request: bestSiteByPreview('retention-pond', 'floodResilience') },
    { label: 'retention pond', request: bestSiteByPreview('retention-pond', 'floodResilience') },
    ...times(16, 'drainage', roadRetrofit('drainage-upgrade', null, nearWorstHotspot)),
    ...times(2, 'pocket park', (e) => findSitePosition(e, { definitionId: 'pocket-park' })),
    ...times(4, 'rainwater harvesting', roofRetrofit('rainwater-harvesting')),
    ...times(6, 'permeable pavement', roadRetrofit('permeable-pavement', null, nearWorstHotspot)),
    ...times(8, 'drainage', roadRetrofit('drainage-upgrade', null, nearWorstHotspot)),
    { label: 'community centre', request: (e) => findSitePosition(e, { definitionId: 'community-centre' }) },
  ],
  gridlock: (engine) => {
    const bp = expectOk(engine.createBlueprint({
      name: 'Kalma Solar Transit Hub',
      baseId: 'base-bus-station',
      components: [
        { componentId: 'mat-recycled', count: 1 },
        { componentId: 'roof-solar-ready', count: 1 },
        { componentId: 'energy-solar', count: 1 },
        { componentId: 'access-ramp', count: 1 },
        { componentId: 'cap-seating', count: 1 },
        { componentId: 'water-rainwater', count: 1 },
      ],
    })).blueprint;
    return [
      { label: 'custom transit hub', request: (e) => findSitePosition(e, { blueprintId: bp.id }) },
      { label: 'bus station', request: (e) => findSitePosition(e, { definitionId: 'bus-station' }) },
      ...times(3, 'bicycle lane', roadRetrofit('bicycle-lane', MAIN, longestFirst)),
      ...times(3, 'road link', (e) => {
        for (const l of expectOk(e.getEditableZones()).proposedRoads) {
          const req = { definitionId: 'road-link', proposedRoadId: l.id };
          if (e.validatePlacement(req).ok) return req;
        }
        return null;
      }),
      ...times(4, 'bus lane', roadRetrofit('bus-lane', MAIN, longestFirst)),
      ...times(3, 'pedestrian crossing', (e) => findRoadsidePosition(e, 'pedestrian-crossing')),
      { label: 'mixed use', request: (e) => findSitePosition(e, { definitionId: 'mixed-use-block' }) },
      ...times(2, 'street trees', roadRetrofit('street-trees', MAIN, longestFirst)),
      ...times(2, 'accessible station', (e) => {
        for (const p of expectOk(e.getRegionGeometry()).region.pois) {
          const req = { definitionId: 'accessible-station-upgrade', targetFeatureId: p.id };
          if (e.validatePlacement(req).ok) return req;
        }
        return null;
      }),
      ...times(2, 'bicycle lane', roadRetrofit('bicycle-lane', MAIN, longestFirst)),
    ];
  },
};

export function spendingLimit(scenarioId: string, d: Difficulty): number {
  const s = DEFAULT_SCENARIOS.find((x) => x.id === scenarioId)!;
  for (const o of s.objectives) if (o.condition.type === 'max-expenditure') return o.condition.limit[d];
  return Infinity;
}
