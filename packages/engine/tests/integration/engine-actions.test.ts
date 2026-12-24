/**
 * Economy and player actions through the public engine API: unaffordable actions never mutate
 * state, the balance never goes negative, refunds cannot be exploited, fees, upgrades,
 * move/rotate and end-of-game behaviour.
 */
import { describe, expect, it } from 'vitest';
import { codesOf, createTestEngine, expectOk, findSitePosition } from '../helpers/engine.ts';
import type { CivisEngine, PlacementRequestInput } from '../../src/index.ts';

async function sandbox(startingBudget = 30000, unlimitedBudget = false): Promise<CivisEngine> {
  const { engine } = createTestEngine();
  expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty', startingBudget, unlimitedBudget, seed: 7 }));
  return engine;
}

function parkRequest(engine: CivisEngine): PlacementRequestInput {
  const req = findSitePosition(engine, { definitionId: 'pocket-park' });
  if (!req) throw new Error('no pocket-park site');
  return req;
}

describe('no active game', () => {
  it('rejects actions before a game exists', () => {
    const { engine } = createTestEngine();
    expect(codesOf(engine.getGameState())).toEqual(['NO_ACTIVE_GAME']);
    expect(codesOf(engine.placeInfrastructure({ definitionId: 'pocket-park', position: { x: 0, z: 0 } }))).toEqual(['NO_ACTIVE_GAME']);
    expect(codesOf(engine.advanceTurn())).toEqual(['NO_ACTIVE_GAME']);
    expect(codesOf(engine.undo())).toEqual(['NO_ACTIVE_GAME']);
  });

  it('rejects unknown scenarios and regions', async () => {
    const { engine } = createTestEngine();
    expect(codesOf(await engine.createGame({ mode: 'scenario', scenarioId: 'nope' }))).toEqual(['UNKNOWN_SCENARIO']);
    expect(codesOf(await engine.createGame({ mode: 'sandbox', regionId: 'atlantis' }))).toContain('UNKNOWN_REGION');
  });
});

describe('budget', () => {
  it('rejects an unaffordable action without changing anything', async () => {
    const engine = await sandbox(100);
    const before = expectOk(engine.getGameState());
    const req = parkRequest(engine);
    const preview = expectOk(engine.validatePlacement(req));
    expect(preview.constructionCost).toBeGreaterThan(100);
    expect(preview.affordable).toBe(false);
    expect(codesOf(engine.placeInfrastructure(req))).toEqual(['INSUFFICIENT_FUNDS']);
    expect(expectOk(engine.getGameState())).toBe(before);
    expect(engine.getHistoryStatus().canUndo).toBe(false);
  });

  it('charges exactly the previewed cost and never goes negative', async () => {
    const engine = await sandbox(1000);
    for (let i = 0; i < 10; i++) {
      const req = findSitePosition(engine, { definitionId: 'pocket-park' });
      if (!req) break;
      const balance = expectOk(engine.getGameState()).budget.balance;
      const preview = expectOk(engine.validatePlacement(req));
      const res = engine.placeInfrastructure(req);
      if (!res.ok) {
        expect(codesOf(res)).toEqual(['INSUFFICIENT_FUNDS']);
        break;
      }
      expect(res.value.cost).toBe(preview.constructionCost);
      expect(res.value.state.budget.balance).toBeCloseTo(balance - preview.constructionCost, 2);
    }
    const s = expectOk(engine.getGameState());
    expect(s.budget.balance).toBeGreaterThanOrEqual(0);
    expect(s.infrastructure.length).toBe(Math.floor(1000 / 320));
  });

  it('never reduces an unlimited sandbox budget but still records spending', async () => {
    const engine = await sandbox(0, true);
    const before = expectOk(engine.getGameState()).budget;
    expect(before.unlimited).toBe(true);
    const res = expectOk(engine.placeInfrastructure(parkRequest(engine)));
    expect(res.state.budget.balance).toBe(before.balance);
    expect(res.state.budget.spentConstruction).toBe(320);
    expect(expectOk(engine.advanceTurn()).state.budget.balance).toBe(before.balance);
  });

  it('charges retrofits per metre of the mapped road', async () => {
    const engine = await sandbox();
    const road = expectOk(engine.getRegionGeometry()).region.roads.find((r) => r.lengthM > 100 && engine.validatePlacement({ definitionId: 'street-trees', targetFeatureId: r.id }).ok)!;
    const preview = expectOk(engine.validatePlacement({ definitionId: 'street-trees', targetFeatureId: road.id }));
    expect(preview.quantity).toBeCloseTo(road.lengthM, 1);
    expect(preview.constructionCost).toBe(Math.round(0.3 * road.lengthM));
    const res = expectOk(engine.retrofitInfrastructure({ definitionId: 'street-trees', targetFeatureId: road.id }));
    expect(res.cost).toBe(preview.constructionCost);
  });
});

describe('refunds and fees cannot be exploited', () => {
  it('refunds in full only in the build turn', async () => {
    const engine = await sandbox();
    const start = expectOk(engine.getGameState()).budget;
    const placed = expectOk(engine.placeInfrastructure(parkRequest(engine)));
    const removed = expectOk(engine.removeInfrastructure(placed.infrastructureId!));
    expect(removed.cost).toBe(-320);
    expect(removed.state.budget.balance).toBe(start.balance);
    expect(removed.state.budget.spentConstruction).toBe(0);
    expect(removed.state.budget.refunds).toBe(320);
  });

  it('charges a 10% demolition fee after the build turn and returns nothing', async () => {
    const engine = await sandbox();
    const placed = expectOk(engine.placeInfrastructure(parkRequest(engine)));
    expectOk(engine.advanceTurn());
    const before = expectOk(engine.getGameState()).budget;
    const removed = expectOk(engine.removeInfrastructure(placed.infrastructureId!));
    expect(removed.cost).toBe(32);
    expect(removed.state.budget.balance).toBeCloseTo(before.balance - 32, 2);
    expect(removed.state.budget.refunds).toBe(0);
  });

  it('repeated build/remove cycles never increase the balance', async () => {
    const engine = await sandbox(5000);
    const req = parkRequest(engine);
    let balance = expectOk(engine.getGameState()).budget.balance;
    for (let i = 0; i < 5; i++) {
      const id = expectOk(engine.placeInfrastructure(req)).infrastructureId!;
      expectOk(engine.removeInfrastructure(id));
      const now = expectOk(engine.getGameState()).budget.balance;
      expect(now).toBeLessThanOrEqual(balance);
      balance = now;
    }
    // Across turns every cycle costs the demolition fee.
    for (let i = 0; i < 3; i++) {
      const id = expectOk(engine.placeInfrastructure(req)).infrastructureId!;
      const afterTurn = expectOk(engine.advanceTurn()).state.budget.balance;
      const removed = expectOk(engine.removeInfrastructure(id));
      expect(removed.state.budget.balance).toBeLessThan(afterTurn);
    }
  });

  it('moves freely in the build turn, then charges a relocation fee', async () => {
    const engine = await sandbox();
    const req = parkRequest(engine);
    const id = expectOk(engine.placeInfrastructure(req)).infrastructureId!;
    const target = { x: req.position!.x + 4, z: req.position!.z };
    const free = engine.moveInfrastructure({ id, position: target });
    if (free.ok) expect(free.value.cost).toBe(0);
    expectOk(engine.advanceTurn());
    const back = expectOk(engine.moveInfrastructure({ id, position: req.position! }));
    expect(back.cost).toBe(Math.round(320 * 0.15));
    const rotated = expectOk(engine.rotateInfrastructure({ id, rotationDeg: 90 }));
    expect(rotated.state.infrastructure.find((i) => i.id === id)!.placement.rotationDeg).toBe(90);
  });

  it('a failed move leaves the state untouched', async () => {
    const engine = await sandbox();
    const id = expectOk(engine.placeInfrastructure(parkRequest(engine))).infrastructureId!;
    const before = expectOk(engine.getGameState());
    const res = engine.moveInfrastructure({ id, position: { x: 1e6, z: 1e6 } });
    expect(res.ok).toBe(false);
    expect(expectOk(engine.getGameState())).toBe(before);
    expect(codesOf(engine.moveInfrastructure({ id: 'inf-999', position: { x: 0, z: 0 } }))).toEqual(['NOT_FOUND']);
  });

  it('retrofits cannot be moved', async () => {
    const engine = await sandbox();
    const road = expectOk(engine.getRegionGeometry()).region.roads.find((r) => engine.validatePlacement({ definitionId: 'street-trees', targetFeatureId: r.id }).ok)!;
    const id = expectOk(engine.retrofitInfrastructure({ definitionId: 'street-trees', targetFeatureId: road.id })).infrastructureId!;
    expect(codesOf(engine.moveInfrastructure({ id, position: { x: 0, z: 0 } }))).toEqual(['INVALID_OPERATION']);
  });
});

describe('upgrades', () => {
  it('applies a listed upgrade once and changes cost and maintenance', async () => {
    const engine = await sandbox();
    const id = expectOk(engine.placeInfrastructure(parkRequest(engine))).infrastructureId!;
    const maintBefore = expectOk(engine.calculateMetrics()).maintenancePerTurn;
    const floodBefore = expectOk(engine.calculateMetrics()).metrics.floodResilience;
    const up = expectOk(engine.upgradeInfrastructure({ id, upgradeId: 'rain-garden' }));
    expect(up.cost).toBe(120);
    const item = up.state.infrastructure.find((i) => i.id === id)!;
    expect(item.upgrades).toEqual(['rain-garden']);
    expect(item.totalInvested).toBe(440);
    expect(expectOk(engine.calculateMetrics()).maintenancePerTurn).toBeGreaterThan(maintBefore);
    expect(up.metrics.floodResilience).toBeGreaterThanOrEqual(floodBefore);
    expect(codesOf(engine.upgradeInfrastructure({ id, upgradeId: 'rain-garden' }))).toEqual(['ALREADY_APPLIED']);
    expect(codesOf(engine.upgradeInfrastructure({ id, upgradeId: 'battery' }))).toEqual(['UPGRADE_UNAVAILABLE']);
  });

  it('refunds upgrades together with the item in the same turn', async () => {
    const engine = await sandbox();
    const start = expectOk(engine.getGameState()).budget.balance;
    const id = expectOk(engine.placeInfrastructure(parkRequest(engine))).infrastructureId!;
    expectOk(engine.upgradeInfrastructure({ id, upgradeId: 'rain-garden' }));
    expect(expectOk(engine.removeInfrastructure(id)).state.budget.balance).toBe(start);
  });
});

describe('turns', () => {
  it('pays income, charges maintenance and records a snapshot', async () => {
    const engine = await sandbox(5000);
    expectOk(engine.placeInfrastructure(parkRequest(engine)));
    const before = expectOk(engine.getGameState());
    const { state, report } = expectOk(engine.advanceTurn());
    expect(state.turn).toBe(before.turn + 1);
    expect(report.income).toBeGreaterThan(0);
    expect(report.maintenanceDue).toBeGreaterThan(0);
    expect(report.maintenancePaid).toBe(report.maintenanceDue);
    expect(state.budget.balance).toBeCloseTo(before.budget.balance + report.income - report.maintenancePaid, 2);
    expect(state.history.at(-1)!.turn).toBe(state.turn);
  });

  it('refuses further actions once a scenario is over', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock', difficulty: 'beginner', seed: 1 }));
    let status = 'active';
    for (let i = 0; i < 20 && status === 'active'; i++) status = expectOk(engine.advanceTurn()).state.status;
    expect(status).toBe('failed');
    const s = expectOk(engine.getGameState());
    expect(s.turn).toBe(s.maxTurns);
    expect(codesOf(engine.advanceTurn())).toEqual(['GAME_OVER']);
    expect(codesOf(engine.placeInfrastructure({ definitionId: 'pocket-park', position: { x: 0, z: 0 } }))).toEqual(['GAME_OVER']);
    // The report is still available after the game ends.
    expect(expectOk(engine.generateCityReport()).status).toBe('failed');
  });
});
