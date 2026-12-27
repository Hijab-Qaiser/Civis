import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStorage, type CivisEngine, type StorageAdapter } from '@civis/engine';
import { createTestEngine, expectOk } from '../tests/test-engine.tsx';
import { attachAutosave, autosaveSlot, previousSlot } from './autosave.ts';
import { resumableSaves } from './session.ts';

let detach: (() => void) | null = null;
afterEach(() => {
  detach?.();
  detach = null;
});

function setup(storage: StorageAdapter = createMemoryStorage(), onFailure = vi.fn()) {
  detach?.();
  const { engine } = createTestEngine({ storage, autosave: 'off' });
  detach = attachAutosave(engine, storage, { onFailure });
  return { engine, storage, onFailure };
}

/** A fresh page over the same storage, continuing the newest save. */
async function reloadAndContinue(storage: StorageAdapter) {
  const { engine } = setup(storage);
  expectOk(await engine.loadManifest());
  const latest = resumableSaves(engine)[0];
  if (!latest) throw new Error('nothing to continue');
  return { engine, latest, state: expectOk(await engine.loadGame(latest.slot)) };
}

/** Places a kiosk at the first zone the engine accepts. */
function buildKiosk(engine: CivisEngine) {
  for (const z of expectOk(engine.getEditableZones()).zones) {
    const xs = z.polygon.filter((_, i) => i % 2 === 0);
    const zs = z.polygon.filter((_, i) => i % 2 === 1);
    const position = { x: xs.reduce((a, b) => a + b, 0) / xs.length, z: zs.reduce((a, b) => a + b, 0) / zs.length };
    const r = engine.placeInfrastructure({ definitionId: 'public-amenity-kiosk', position, rotationDeg: 0 });
    if (r.ok) return r.value;
  }
  throw new Error('no zone accepted a kiosk');
}

const gridlock = { mode: 'scenario', scenarioId: 'gridlock' } as const;

describe('autosave', () => {
  it('saves a new game before anything has happened in it', async () => {
    const { engine, storage } = setup();
    const state = expectOk(await engine.createGame(gridlock));
    expect((await reloadAndContinue(storage)).state).toEqual(state);
  });

  it('keeps construction, undo, redo and blueprints made since the last turn', async () => {
    const { engine, storage } = setup();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    buildKiosk(engine);
    expect((await reloadAndContinue(storage)).state.infrastructure).toHaveLength(1);

    const second = setup(storage).engine;
    expectOk(await second.loadGame(autosaveSlot({ scenarioId: null, regionId: 'kalma-chowk' })));
    expectOk(second.createBlueprint({ name: 'Shelter', baseId: 'base-bus-station', components: [{ componentId: 'mat-recycled', count: 1 }] }));
    expect((await reloadAndContinue(storage)).state.blueprints).toHaveLength(1);

    const third = setup(storage).engine;
    expectOk(await third.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    buildKiosk(third);
    expectOk(third.undo());
    expect((await reloadAndContinue(storage)).state.infrastructure).toHaveLength(0);
  });

  it('gives every scenario and sandbox region its own autosave', async () => {
    const { engine, storage } = setup();
    expectOk(await engine.createGame(gridlock));
    expectOk(engine.advanceTurn());
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'floodproof' }));
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    const check = setup(storage).engine;
    expect(expectOk(await check.loadGame(autosaveSlot({ scenarioId: 'gridlock', regionId: 'kalma-chowk' }))).turn).toBe(1);
  });

  it('keeps the earlier city when the same challenge is started again', async () => {
    const { engine, storage } = setup();
    expectOk(await engine.createGame(gridlock));
    expectOk(engine.advanceTurn());
    expectOk(engine.advanceTurn());
    const earlier = expectOk(engine.getGameState());
    expectOk(await engine.createGame(gridlock));
    // Restarting once more: the untouched new game must not push the earlier city out.
    expectOk(await engine.createGame(gridlock));
    const kept = resumableSaves(engine).find((s) => s.slot === previousSlot(earlier));
    expect(kept?.label).toContain('previous');
    expect(expectOk(await setup(storage).engine.loadGame(previousSlot(earlier)))).toEqual(earlier);
  });

  it('keeps newer autosaved progress when an older manual save is opened', async () => {
    const { engine, storage } = setup();
    expectOk(await engine.createGame(gridlock));
    expectOk(engine.saveGame('manual', 'Old'));
    expectOk(engine.advanceTurn());
    const newer = expectOk(engine.getGameState());
    expectOk(await engine.loadGame('manual'));
    expect(expectOk(await setup(storage).engine.loadGame(previousSlot(newer)))).toEqual(newer);
  });

  it('saves an imported game', async () => {
    const { engine } = setup();
    expectOk(await engine.createGame(gridlock));
    expectOk(engine.advanceTurn());
    const json = expectOk(engine.exportGame());
    const { engine: other, storage } = setup();
    const state = expectOk(await other.importGame(json));
    expect((await reloadAndContinue(storage)).state).toEqual(state);
  });

  it('reports a failing autosave once, keeps the game running and recovers', async () => {
    const memory = createMemoryStorage();
    let full = true;
    const storage: StorageAdapter = {
      ...memory,
      setItem: (k, v) => {
        if (full) throw new Error('QuotaExceededError');
        memory.setItem(k, v);
      },
    };
    const { engine, onFailure } = setup(storage);
    expectOk(await engine.createGame(gridlock));
    expectOk(engine.advanceTurn());
    expect(onFailure).toHaveBeenCalledTimes(1);
    full = false;
    expectOk(engine.advanceTurn());
    expect((await reloadAndContinue(storage)).state.turn).toBe(2);
  });

  it('never overwrites earlier progress that could not be set aside', async () => {
    const memory = createMemoryStorage();
    let full = false;
    const storage: StorageAdapter = {
      ...memory,
      setItem: (k, v) => {
        if (full && k.includes('prev-')) throw new Error('QuotaExceededError');
        memory.setItem(k, v);
      },
    };
    const { engine, onFailure } = setup(storage);
    expectOk(await engine.createGame(gridlock));
    expectOk(engine.advanceTurn());
    const earlier = expectOk(engine.getGameState());
    full = true;
    expectOk(await engine.createGame(gridlock));
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(expectOk(await setup(storage).engine.loadGame(autosaveSlot(earlier)))).toEqual(earlier);
  });
});
