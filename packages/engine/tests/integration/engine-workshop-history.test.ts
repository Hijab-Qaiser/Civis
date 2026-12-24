/**
 * Infrastructure Workshop and undo/redo through the public engine API.
 */
import { describe, expect, it } from 'vitest';
import { codesOf, createTestEngine, expectOk, findSitePosition } from '../helpers/engine.ts';
import type { BlueprintDraftInput, CivisEngine } from '../../src/index.ts';

const PAVILION: BlueprintDraftInput = {
  name: 'Shaded solar pavilion',
  baseId: 'base-park-pavilion',
  components: [
    { componentId: 'mat-low-carbon-brick', count: 1 },
    { componentId: 'roof-solar-ready', count: 1 },
    { componentId: 'energy-solar', count: 1 },
    { componentId: 'amenity-shade-trees', count: 1 },
  ],
};

async function sandbox(historyLimit?: number): Promise<CivisEngine> {
  const { engine } = createTestEngine(historyLimit ? { historyLimit } : {});
  expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty', seed: 11 }));
  return engine;
}

describe('workshop', () => {
  it('validates drafts: incomplete designs are savable but not valid', async () => {
    const engine = await sandbox();
    expect(engine.validateBlueprint(PAVILION)).toMatchObject({ valid: true, savable: true, issues: [] });
    const incomplete = engine.validateBlueprint({ ...PAVILION, components: [] });
    expect(incomplete.valid).toBe(false);
    expect(incomplete.savable).toBe(true);
    expect(incomplete.issues.map((i) => i.code)).toContain('MISSING_REQUIRED_COMPONENT');
    const clash = engine.validateBlueprint({ ...PAVILION, components: [...PAVILION.components, { componentId: 'roof-green', count: 1 }] });
    expect(clash.savable).toBe(false);
    expect(clash.issues.map((i) => i.code)).toContain('INCOMPATIBLE_COMPONENTS');
    expect(engine.validateBlueprint({ ...PAVILION, components: [{ componentId: 'nope', count: 1 }] }).issues.map((i) => i.code)).toContain('UNKNOWN_COMPONENT');
    expect(engine.validateBlueprint({ ...PAVILION, components: [{ componentId: 'cap-extended-platform', count: 1 }, { componentId: 'mat-concrete', count: 1 }] }).valid).toBe(false);
    expect(engine.validateBlueprint({ ...PAVILION, name: '   ' }).issues.map((i) => i.code)).toContain('INVALID_NAME');
  });

  it('calculates stats from components', async () => {
    const engine = await sandbox();
    const plain = engine.calculateBlueprintStats({ baseId: 'base-park-pavilion', components: [{ componentId: 'mat-concrete', count: 1 }] });
    const solar = engine.calculateBlueprintStats(PAVILION);
    expect(solar.valid).toBe(true);
    expect(solar.constructionCost).toBeGreaterThan(plain.constructionCost);
    expect(solar.renewableMWh).toBeGreaterThan(plain.renewableMWh);
    expect(solar.sustainabilityScore).toBeGreaterThan(plain.sustainabilityScore);
    expect(solar.costBreakdown.reduce((a, c) => a + c.cost, 0)).toBeCloseTo(solar.constructionCost, 0);
  });

  it('scales base effects by the capacity ratio, not by absolute capacity', async () => {
    const engine = await sandbox();
    const effect = (stats: ReturnType<CivisEngine['calculateBlueprintStats']>, factor: string) => stats.effects.find((e) => e.factor === factor)?.amount;
    const pavilion = engine.calculateBlueprintStats({ baseId: 'base-park-pavilion', components: [{ componentId: 'mat-concrete', count: 1 }] });
    expect(pavilion.capacity).toBe(150);
    expect(effect(pavilion, 'greenAreaM2')).toBe(700);
    expect(effect(pavilion, 'perviousAreaM2')).toBe(600);
    const station = engine.calculateBlueprintStats({ baseId: 'base-bus-station', components: [{ componentId: 'mat-concrete', count: 1 }, { componentId: 'roof-standard', count: 1 }] });
    expect(effect(station, 'transitCapacity')).toBe(station.capacity);
    const bigger = engine.calculateBlueprintStats({ baseId: 'base-bus-station', components: [{ componentId: 'mat-concrete', count: 1 }, { componentId: 'roof-standard', count: 1 }, { componentId: 'cap-seating', count: 2 }] });
    expect(bigger.capacity).toBeCloseTo(450 * 1.2 ** 2, 2);
    expect(effect(bigger, 'transitCapacity')).toBeCloseTo(bigger.capacity, 1);
    expect(effect(bigger, 'energyDemandMWh')).toBeCloseTo(4 * 1.2, 2);
  });

  it('creates, versions, duplicates and deletes blueprints for free', async () => {
    const engine = await sandbox();
    const balance = expectOk(engine.getGameState()).budget.balance;
    const { blueprint } = expectOk(engine.createBlueprint(PAVILION));
    expect(blueprint).toMatchObject({ id: 'bp-1', version: 1, name: PAVILION.name });
    const updated = expectOk(engine.updateBlueprint({ id: blueprint.id, name: 'Renamed pavilion' })).blueprint;
    expect(updated.version).toBe(2);
    const copy = expectOk(engine.duplicateBlueprint(blueprint.id)).blueprint;
    expect(copy.id).toBe('bp-2');
    expect(copy.version).toBe(1);
    expect(copy.name).toBe('Renamed pavilion (copy)');
    expectOk(engine.deleteBlueprint(copy.id));
    expect(expectOk(engine.listBlueprints()).map((b) => b.id)).toEqual(['bp-1']);
    expect(expectOk(engine.getGameState()).budget.balance).toBe(balance);
    expect(codesOf(engine.deleteBlueprint('bp-99'))).toEqual(['NOT_FOUND']);
    expect(codesOf(engine.updateBlueprint({ id: blueprint.id, components: [{ componentId: 'roof-green', count: 1 }, { componentId: 'energy-solar', count: 1 }] }))).toContain('INCOMPATIBLE_COMPONENTS');
  });

  it('merges duplicate component entries', async () => {
    const engine = await sandbox();
    const tank = { componentId: 'water-underground-tank', count: 1 };
    const { blueprint } = expectOk(engine.createBlueprint({ ...PAVILION, components: [...PAVILION.components, tank, tank] }));
    expect(blueprint.components.filter((c) => c.componentId === tank.componentId)).toEqual([{ ...tank, count: 2 }]);
    // Merged counts are still checked against the component's maximum.
    expect(codesOf(engine.createBlueprint({ ...PAVILION, components: [...PAVILION.components, tank, tank, tank] }))).toContain('BLUEPRINT_INVALID');
  });

  it('refuses to construct an incomplete draft', async () => {
    const engine = await sandbox();
    const { blueprint } = expectOk(engine.createBlueprint({ ...PAVILION, components: [] }));
    const zone = expectOk(engine.getEditableZones()).zones[0]!;
    const res = engine.placeBlueprint({ blueprintId: blueprint.id, position: { x: zone.polygon[0]! + 30, z: zone.polygon[1]! - 30 } });
    expect(res.ok).toBe(false);
  });

  it('constructed instances keep a frozen snapshot through edits and deletion', async () => {
    const engine = await sandbox();
    const { blueprint } = expectOk(engine.createBlueprint(PAVILION));
    const req = findSitePosition(engine, { blueprintId: blueprint.id })!;
    expect(req).not.toBeNull();
    const preview = expectOk(engine.validatePlacement(req));
    expect(preview.constructionCost).toBe(engine.calculateBlueprintStats(PAVILION).constructionCost);
    const placed = expectOk(engine.placeInfrastructure(req));
    const item = () => expectOk(engine.getGameState()).infrastructure.find((i) => i.id === placed.infrastructureId)!;
    const snapshot = item().blueprint!;
    expect(item().origin).toBe('blueprint');
    expect(snapshot).toMatchObject({ blueprintId: blueprint.id, version: 1 });
    const metrics = expectOk(engine.calculateMetrics()).metrics;

    expectOk(engine.updateBlueprint({ id: blueprint.id, components: [{ componentId: 'mat-concrete', count: 1 }] }));
    expect(item().blueprint).toEqual(snapshot);
    expect(expectOk(engine.calculateMetrics()).metrics).toEqual(metrics);

    expectOk(engine.deleteBlueprint(blueprint.id));
    expect(item().blueprint).toEqual(snapshot);
    expect(expectOk(engine.calculateMetrics()).metrics).toEqual(metrics);

    // It can still be moved (using its snapshot) after the blueprint is gone.
    expectOk(engine.advanceTurn());
    const moved = engine.rotateInfrastructure({ id: placed.infrastructureId!, rotationDeg: 90 });
    if (!moved.ok) expect(codesOf(moved)).not.toContain('NOT_FOUND');
    // And placing the deleted blueprint again is refused.
    expect(engine.placeInfrastructure(req).ok).toBe(false);
  });

  it('blueprints count as workshop creations in the report', async () => {
    const engine = await sandbox();
    const { blueprint } = expectOk(engine.createBlueprint(PAVILION));
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { blueprintId: blueprint.id })!));
    const report = expectOk(engine.generateCityReport());
    expect(report.customDesigns.length).toBe(1);
  });
});

describe('undo / redo', () => {
  it('undoes and redoes placements, restoring budget and metrics exactly', async () => {
    const engine = await sandbox();
    const s0 = expectOk(engine.getGameState());
    const m0 = expectOk(engine.calculateMetrics()).metrics;
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'pocket-park' })!));
    const s1 = expectOk(engine.getGameState());
    expect(engine.getHistoryStatus()).toMatchObject({ canUndo: true, canRedo: false });
    expect(expectOk(engine.undo()).state).toBe(s0);
    expect(expectOk(engine.calculateMetrics()).metrics).toEqual(m0);
    expect(expectOk(engine.redo()).state).toBe(s1);
    expect(codesOf(engine.redo())).toEqual(['NOTHING_TO_REDO']);
  });

  it('undoes a whole turn including the RNG, events and income', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'clean-air', difficulty: 'standard', seed: 5 }));
    const before = expectOk(engine.getGameState());
    const first = expectOk(engine.advanceTurn()).state;
    expectOk(engine.undo());
    expect(expectOk(engine.getGameState())).toBe(before);
    // Replaying the turn gives the identical outcome (deterministic events).
    const again = expectOk(engine.advanceTurn()).state;
    expect(again.rngState).toBe(first.rngState);
    expect(again.events).toEqual(first.events);
    expect(again.budget).toEqual(first.budget);
  });

  it('a new action clears the redo stack', async () => {
    const engine = await sandbox();
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'pocket-park' })!));
    expectOk(engine.undo());
    expect(engine.getHistoryStatus().canRedo).toBe(true);
    expectOk(engine.createBlueprint(PAVILION));
    expect(engine.getHistoryStatus().canRedo).toBe(false);
  });

  it('is bounded by the history limit', async () => {
    const engine = await sandbox(3);
    for (let i = 0; i < 5; i++) expectOk(engine.advanceTurn());
    expect(engine.getHistoryStatus().sizes.undo).toBe(3);
    for (let i = 0; i < 3; i++) expectOk(engine.undo());
    expect(codesOf(engine.undo())).toEqual(['NOTHING_TO_UNDO']);
    expect(expectOk(engine.getGameState()).turn).toBe(2);
  });

  it('notifies listeners on changes, undo and redo', async () => {
    const engine = await sandbox();
    const seen: number[] = [];
    const off = engine.onChange((s) => seen.push(s?.turn ?? -1));
    expectOk(engine.advanceTurn());
    expectOk(engine.undo());
    expectOk(engine.redo());
    off();
    expectOk(engine.advanceTurn());
    expect(seen).toEqual([1, 0, 1]);
  });
});
