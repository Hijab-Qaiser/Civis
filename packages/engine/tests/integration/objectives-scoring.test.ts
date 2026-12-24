/**
 * Objective conditions, completion rules, scoring, achievements and the city report.
 */
import { describe, expect, it } from 'vitest';
import {
  completionStatus,
  computeScore,
  DEFAULT_SCENARIOS,
  evaluateAchievements,
  evaluateCondition,
  REPORT_DISCLAIMER,
  type GameState,
  type ObjectiveProgress,
  type SimulationResult,
} from '../../src/index.ts';
import { createTestEngine, expectOk, findSitePosition } from '../helpers/engine.ts';

async function context(): Promise<{ state: GameState; sim: SimulationResult }> {
  const { engine } = createTestEngine();
  expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'floodproof', difficulty: 'standard', seed: 3 }));
  return { state: expectOk(engine.getGameState()), sim: expectOk(engine.calculateMetrics()) };
}

const per = <T,>(v: T) => ({ beginner: v, standard: v, expert: v });
const withMetric = (sim: SimulationResult, m: keyof SimulationResult['metrics'], v: number): SimulationResult => ({ ...sim, metrics: { ...sim.metrics, [m]: v } });

describe('conditions', () => {
  it('metric-at-least', async () => {
    const { state, sim } = await context();
    const c = { type: 'metric-at-least', metric: 'floodResilience', target: per(60) } as const;
    expect(evaluateCondition(c, 'standard', state, withMetric(sim, 'floodResilience', 59.9))).toMatchObject({ met: false, failed: false, current: 59.9, target: 60 });
    expect(evaluateCondition(c, 'standard', state, withMetric(sim, 'floodResilience', 60)).met).toBe(true);
    expect(evaluateCondition(c, 'standard', state, withMetric(sim, 'floodResilience', 30)).progress).toBe(0.5);
  });

  it('difficulty selects the target', async () => {
    const { state, sim } = await context();
    const c = { type: 'metric-at-least', metric: 'floodResilience', target: { beginner: 40, standard: 60, expert: 80 } } as const;
    const s = withMetric(sim, 'floodResilience', 50);
    expect(evaluateCondition(c, 'beginner', state, s).met).toBe(true);
    expect(evaluateCondition(c, 'standard', state, s).met).toBe(false);
  });

  it('max-expenditure fails permanently once exceeded', async () => {
    const { state, sim } = await context();
    const c = { type: 'max-expenditure', limit: per(1000) } as const;
    expect(evaluateCondition(c, 'standard', { ...state, budget: { ...state.budget, spentConstruction: 1000 } }, sim)).toMatchObject({ met: true, failed: false });
    expect(evaluateCondition(c, 'standard', { ...state, budget: { ...state.budget, spentConstruction: 1000.5 } }, sim)).toMatchObject({ met: false, failed: true });
  });

  it('build-count and workshop-built count matching items', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty', seed: 1 }));
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'pocket-park' })!));
    const { blueprint } = expectOk(engine.createBlueprint({ name: 'Pavilion', baseId: 'base-park-pavilion', components: [{ componentId: 'mat-concrete', count: 1 }] }));
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { blueprintId: blueprint.id })!));
    const state = expectOk(engine.getGameState());
    const sim = expectOk(engine.calculateMetrics());
    expect(evaluateCondition({ type: 'build-count', categories: ['environment'], count: per(1) }, 'standard', state, sim).current).toBeGreaterThanOrEqual(1);
    expect(evaluateCondition({ type: 'build-count', definitionIds: ['pocket-park'], count: per(2) }, 'standard', state, sim)).toMatchObject({ met: false, current: 1, target: 2 });
    expect(evaluateCondition({ type: 'workshop-built', count: per(1) }, 'standard', state, sim).met).toBe(true);
    expect(evaluateCondition({ type: 'workshop-built', categories: ['transportation'], count: per(1) }, 'standard', state, sim).met).toBe(false);
  });

  it('hotspot-exposure-at-most uses the worst simulated hotspot', async () => {
    const { state, sim } = await context();
    const worst = Math.max(...sim.floodHotspots.map((h) => h.exposure));
    expect(evaluateCondition({ type: 'hotspot-exposure-at-most', limit: per(worst) }, 'standard', state, sim).met).toBe(true);
    expect(evaluateCondition({ type: 'hotspot-exposure-at-most', limit: per(worst / 2) }, 'standard', state, sim)).toMatchObject({ met: false, failed: false });
  });

  it('all-of combines children', async () => {
    const { state, sim } = await context();
    const c = { type: 'all', conditions: [{ type: 'metric-at-least', metric: 'floodResilience', target: per(0) }, { type: 'max-expenditure', limit: per(-1) }] } as const;
    const p = evaluateCondition(c, 'standard', state, sim);
    expect(p).toMatchObject({ met: false, failed: true, current: 1, target: 2 });
    expect(p.children).toHaveLength(2);
  });
});

describe('completion', () => {
  const obj = (required: boolean, met: boolean, failed = false): ObjectiveProgress => ({ id: 'x', title: '', description: '', required, met, failed, progress: met ? 1 : 0, condition: {} as never });
  it('completes when every required objective is met, ignoring optional ones', () => {
    expect(completionStatus([obj(true, true), obj(false, false)])).toBe('completed');
    expect(completionStatus([obj(true, true), obj(true, false)])).toBe('active');
    expect(completionStatus([obj(true, false, true), obj(true, true)])).toBe('failed');
    expect(completionStatus([obj(false, true)])).toBe('active');
  });
});

describe('scoring', () => {
  it('is bounded, transparent and rewards better metrics', async () => {
    const { state, sim } = await context();
    const scenario = DEFAULT_SCENARIOS.find((s) => s.id === 'floodproof')!;
    const low = computeScore(scenario, state, sim, []);
    const high = computeScore(scenario, state, withMetric(sim, 'floodResilience', 100), []);
    expect(high.total).toBeGreaterThan(low.total);
    for (const s of [low, high]) {
      expect(s.total).toBeGreaterThanOrEqual(0);
      expect(s.total).toBeLessThanOrEqual(100);
      expect(s.components.map((c) => c.id)).toEqual(['metrics', 'objectives', 'budget']);
      expect(s.components.reduce((a, c) => a + c.points, 0)).toBeCloseTo(s.total, 0);
    }
  });

  it('penalizes unpaid maintenance', async () => {
    const { state, sim } = await context();
    const scenario = DEFAULT_SCENARIOS.find((s) => s.id === 'floodproof')!;
    const paid = computeScore(scenario, { ...state, turn: 3 }, sim, []);
    const unpaid = computeScore(scenario, { ...state, turn: 3, budget: { ...state.budget, unpaidMaintenance: 50 }, maintenanceDeficit: 3 }, sim, []);
    expect(unpaid.total).toBeLessThan(paid.total);
  });
});

describe('achievements', () => {
  it('awards Flood Guardian only for low exposure everywhere', async () => {
    const { state, sim } = await context();
    const safe = { ...withMetric(sim, 'floodResilience', 80), floodHotspots: sim.floodHotspots.map((h) => ({ ...h, exposure: 0.1 })) };
    const ids = (s: SimulationResult) => evaluateAchievements({ state, sim: s, initialMetrics: sim.metrics }).map((a) => a.id);
    expect(ids(safe)).toContain('flood-guardian');
    expect(ids(sim)).not.toContain('flood-guardian');
  });
});

describe('city report', () => {
  it('describes the game with attribution, disclaimer and share card', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock', difficulty: 'standard', seed: 4 }));
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'bus-station' })!));
    expectOk(engine.advanceTurn());
    const r = expectOk(engine.generateCityReport());
    expect(r.region.id).toBe('kalma-chowk');
    expect(r.region.attribution).toMatch(/OpenStreetMap/);
    expect(r.region.license).toMatch(/ODbL/);
    expect(r.disclaimer).toBe(REPORT_DISCLAIMER);
    expect(r.scenario).toEqual({ id: 'gridlock', name: 'Gridlock' });
    expect(r.infrastructure.total).toBe(1);
    expect(r.infrastructure.byCategory.transportation).toBe(1);
    expect(r.finances.constructionSpending).toBeGreaterThan(0);
    for (const [m, v] of Object.entries(r.metricChange)) expect(v).toBeCloseTo(r.finalMetrics[m as keyof typeof r.finalMetrics] - r.initialMetrics[m as keyof typeof r.initialMetrics], 5);
    expect(r.keyDecisions.length).toBeGreaterThan(0);
    expect(r.keyDecisions.length).toBeLessThanOrEqual(5);
    expect(r.shareCard.title.length).toBeGreaterThan(0);
    expect(JSON.stringify(r)).not.toMatch(/@/);
  });
});
