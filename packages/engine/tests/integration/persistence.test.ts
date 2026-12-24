/**
 * Saving, loading, export/import, migrations and corrupted-save handling.
 */
import { describe, expect, it } from 'vitest';
import {
  createLocalStorageAdapter,
  createMemoryStorage,
  MAX_SAVE_CHARS,
  migrateSave,
  parseSave,
  SAVE_KEY_PREFIX,
  SAVE_VERSION,
  type WebStorageLike,
} from '../../src/index.ts';
import { codesOf, createTestEngine, expectOk, findSitePosition } from '../helpers/engine.ts';

const DATASET = 'lahore-osm-20261221-v2';

async function playedGame(storage = createMemoryStorage()) {
  const { engine } = createTestEngine({ storage });
  expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'floodproof', difficulty: 'standard', seed: 9 }));
  expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'pocket-park' })!));
  const { blueprint } = expectOk(engine.createBlueprint({ name: 'Tank kiosk', baseId: 'base-park-pavilion', components: [{ componentId: 'mat-concrete', count: 1 }, { componentId: 'water-underground-tank', count: 1 }] }));
  expectOk(engine.placeInfrastructure(findSitePosition(engine, { blueprintId: blueprint.id })!));
  expectOk(engine.advanceTurn());
  return { engine, storage };
}

function fakeLocalStorage(quota = Infinity): WebStorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > quota) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k) => void map.delete(k),
  };
}

describe('save and load', () => {
  it('round-trips a game through a slot exactly', async () => {
    const { engine, storage } = await playedGame();
    const state = expectOk(engine.getGameState());
    const metrics = expectOk(engine.calculateMetrics()).metrics;
    expectOk(engine.saveGame('slot-1', 'Before monsoon'));
    const { engine: other } = createTestEngine({ storage });
    const loaded = expectOk(await other.loadGame('slot-1'));
    expect(loaded).toEqual(state);
    expect(expectOk(other.calculateMetrics()).metrics).toEqual(metrics);
    // The loaded game continues identically (same RNG).
    expect(expectOk(other.advanceTurn()).state).toEqual(expectOk(engine.advanceTurn()).state);
  });

  it('autosaves after each turn by default', async () => {
    const { storage } = await playedGame();
    expect(storage.data.has(`${SAVE_KEY_PREFIX}autosave`)).toBe(true);
  });

  it('lists slots, including corrupted ones as unreadable, and deletes them', async () => {
    const { engine, storage } = await playedGame();
    expectOk(engine.saveGame('good'));
    storage.setItem(`${SAVE_KEY_PREFIX}broken`, '{"format":"civis-save", "saveVersion": 1, "state": ');
    const slots = expectOk(engine.listSaves());
    const good = slots.find((s) => s.slot === 'good')!;
    expect(good).toMatchObject({ readable: true, compatible: true, regionId: 'lakshmi-chowk' });
    expect(good.summary.infrastructureCount).toBe(2);
    expect(slots.find((s) => s.slot === 'broken')).toMatchObject({ readable: false, compatible: false });
    expect(codesOf(await engine.loadGame('broken'))).toEqual(['SAVE_INVALID']);
    expectOk(engine.deleteSave('broken'));
    expect(codesOf(engine.deleteSave('broken'))).toEqual(['NOT_FOUND']);
    expect(codesOf(await engine.loadGame('missing'))).toEqual(['NOT_FOUND']);
  });

  it('rejects invalid slot names', async () => {
    const { engine } = await playedGame();
    for (const bad of ['', 'Has Space', '../etc', 'x'.repeat(41), 'UPPER']) expect(codesOf(engine.saveGame(bad))).toEqual(['INVALID_INPUT']);
  });

  it('reports storage failures instead of throwing', async () => {
    const { engine } = await playedGame();
    const { engine: tiny } = createTestEngine({ storage: createLocalStorageAdapter(fakeLocalStorage(100)) });
    expectOk(await tiny.importGame(expectOk(engine.exportGame())));
    expect(codesOf(tiny.saveGame('x'))).toEqual(['STORAGE_ERROR']);
    const { engine: none } = createTestEngine({ storage: undefined as never });
    expect(codesOf(none.listSaves())).toEqual(['STORAGE_ERROR']);
  });

  it('works over a LocalStorage-compatible object', async () => {
    const ls = fakeLocalStorage();
    const storage = createLocalStorageAdapter(ls);
    const { engine } = await playedGame(storage as ReturnType<typeof createMemoryStorage>);
    expectOk(engine.saveGame('manual'));
    expect([...ls.map.keys()].sort()).toEqual([`${SAVE_KEY_PREFIX}autosave`, `${SAVE_KEY_PREFIX}manual`]);
    const { engine: other } = createTestEngine({ storage });
    expect(expectOk(await other.loadGame()).turn).toBe(1);
  });

  it('saves contain no personal information', async () => {
    const { engine } = await playedGame();
    const json = expectOk(engine.exportGame());
    const save = JSON.parse(json) as Record<string, unknown>;
    expect(Object.keys(save).sort()).toEqual(['datasetVersion', 'engineVersion', 'format', 'label', 'regionId', 'saveVersion', 'savedAt', 'settings', 'state', 'summary']);
    expect(json).not.toMatch(/@|user(name)?"|email|author/i);
  });
});

describe('export and import', () => {
  it('round-trips through JSON', async () => {
    const { engine } = await playedGame();
    const json = expectOk(engine.exportGame());
    const { engine: other } = createTestEngine();
    expect(expectOk(await other.importGame(json))).toEqual(expectOk(engine.getGameState()));
    expect(other.getHistoryStatus().canUndo).toBe(false);
  });

  it('rejects corrupted, foreign and tampered files without changing the current game', async () => {
    const { engine } = await playedGame();
    const json = expectOk(engine.exportGame());
    const { engine: other } = await playedGame();
    const current = expectOk(other.getGameState());
    const tamper = (f: (s: Record<string, any>) => void) => {
      const s = JSON.parse(json) as Record<string, any>;
      f(s);
      return JSON.stringify(s);
    };
    const cases: [string, string, string][] = [
      ['truncated', json.slice(0, json.length / 2), 'SAVE_INVALID'],
      ['not json', 'hello', 'SAVE_INVALID'],
      ['other format', JSON.stringify({ format: 'something-else' }), 'SAVE_INVALID'],
      ['negative balance', tamper((s) => (s.state.budget.balance = -500)), 'SAVE_INVALID'],
      ['bad metric', tamper((s) => (s.state.history[0].metrics.airQuality = 'high')), 'SAVE_INVALID'],
      ['settings mismatch', tamper((s) => (s.settings.difficulty = 'beginner')), 'SAVE_INVALID'],
      ['unknown item', tamper((s) => (s.state.infrastructure[0].definitionId = 'death-ray')), 'SAVE_INVALID'],
      ['missing feature', tamper((s) => (s.state.infrastructure[0].placement.mode = 'building-retrofit', s.state.infrastructure[0].placement.targetFeatureId = 'way/1')), 'SAVE_INVALID'],
      ['newer version', tamper((s) => (s.saveVersion = SAVE_VERSION + 1)), 'SAVE_UNSUPPORTED_VERSION'],
      ['other map version', tamper((s) => (s.state.datasetVersion = 'lahore-osm-20250101-v1')), 'INCOMPATIBLE_MAP_VERSION'],
      ['unknown scenario', tamper((s) => ((s.settings.scenarioId = 'zzz'), (s.state.scenarioId = 'zzz'))), 'UNKNOWN_SCENARIO'],
    ];
    for (const [name, bad, code] of cases) {
      const res = await other.importGame(bad);
      expect(res.ok, name).toBe(false);
      expect(codesOf(res), name).toContain(code);
      expect(expectOk(other.getGameState()), name).toBe(current);
    }
    expect(codesOf(await other.importGame('x'.repeat(MAX_SAVE_CHARS + 1)))).toEqual(['SAVE_TOO_LARGE']);
  });

  it('accepts an older map version only with a registered dataset migration', async () => {
    const { engine } = await playedGame();
    const old = JSON.parse(expectOk(engine.exportGame())) as Record<string, any>;
    old.state.datasetVersion = 'lahore-osm-20260101-v1';
    const { engine: other } = createTestEngine({ datasetMigrations: [{ from: 'lahore-osm-20260101-v1', to: DATASET, migrate: (s) => ({ ...s, datasetVersion: DATASET }) }] });
    expect(expectOk(await other.importGame(JSON.stringify(old))).datasetVersion).toBe(DATASET);
  });
});

describe('save migrations', () => {
  it('applies registered migrations in order', () => {
    const migrated = migrateSave({ saveVersion: 1, a: 1 }, { 1: (r) => ({ ...r, saveVersion: 2, b: 2 }), 2: (r) => ({ ...r, saveVersion: 3 }) }, 3);
    expect(expectOk(migrated)).toEqual({ saveVersion: 3, a: 1, b: 2 });
  });

  it('fails cleanly on missing, broken or throwing migrations', () => {
    expect(codesOf(migrateSave({ saveVersion: 1 }, {}, 2))).toEqual(['SAVE_UNSUPPORTED_VERSION']);
    expect(codesOf(migrateSave({ saveVersion: 1 }, { 1: (r) => ({ ...r, saveVersion: 5 }) }, 2))).toEqual(['SAVE_INVALID']);
    expect(codesOf(migrateSave({ saveVersion: 1 }, { 1: () => { throw new Error('boom'); } }, 2))).toEqual(['SAVE_INVALID']);
    expect(codesOf(migrateSave({ saveVersion: 'one' }))).toEqual(['SAVE_INVALID']);
  });

  it('parseSave never throws on hostile input', () => {
    for (const input of ['null', '[]', '{}', '{"format":"civis-save"}', '{"format":"civis-save","saveVersion":1,"settings":{},"state":{}}', '"str"', '1e999']) {
      expect(parseSave(input, { datasetVersion: DATASET }).ok).toBe(false);
    }
  });
});
