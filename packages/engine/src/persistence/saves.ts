/**
 * Versioned save files, migrations, storage adapters and save slots.
 *
 * A save stores only the player layer (GameState) plus the settings needed to rebuild the game
 * environment. The immutable basemap is never copied: the save records the region id and
 * dataset version, and loading rejects saves made for a different map version unless an
 * explicit dataset migration exists. Saves contain no personal information.
 */
import { engineError, fail, ok, type EngineError, type Result } from '../core/errors.ts';
import type { Difficulty, GameMode, GameState } from '../types/game.ts';
import { validateGameState } from './validate-state.ts';

export const SAVE_FORMAT = 'civis-save' as const;
export const SAVE_VERSION = 1;
export const MAX_SAVE_CHARS = 1_500_000;
export const AUTOSAVE_SLOT = 'autosave';
export const SAVE_KEY_PREFIX = 'civis:save:';
const SLOT_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** Settings needed to rebuild the game environment around a saved state. */
export interface SaveSettings {
  readonly mode: GameMode;
  readonly scenarioId: string | null;
  readonly regionId: string;
  readonly difficulty: Difficulty;
  readonly unlimitedBudget: boolean;
}

export interface SaveSummary {
  readonly turn: number;
  readonly status: GameState['status'];
  readonly balance: number;
  readonly infrastructureCount: number;
}

export interface SaveFile {
  readonly format: typeof SAVE_FORMAT;
  readonly saveVersion: number;
  readonly engineVersion: string;
  /** ISO 8601 time supplied by the host clock. */
  readonly savedAt: string;
  /** Player-chosen label for the slot (not personal data; never required). */
  readonly label: string;
  readonly regionId: string;
  readonly datasetVersion: string;
  readonly settings: SaveSettings;
  readonly summary: SaveSummary;
  readonly state: GameState;
}

/** Upgrades raw save JSON from version N to N + 1. */
export type SaveMigration = (raw: Record<string, unknown>) => Record<string, unknown>;

/** Registered save migrations, keyed by the version they upgrade FROM. */
export const SAVE_MIGRATIONS: Readonly<Record<number, SaveMigration>> = {};

/** Map-data migrations: a save from dataset `from` may be rewritten for dataset `to`. */
export interface DatasetMigration {
  readonly from: string;
  readonly to: string;
  readonly migrate: (state: GameState) => GameState;
}

export function buildSaveFile(state: GameState, settings: SaveSettings, meta: { engineVersion: string; savedAt: string; label: string }): SaveFile {
  return {
    format: SAVE_FORMAT,
    saveVersion: SAVE_VERSION,
    engineVersion: meta.engineVersion,
    savedAt: meta.savedAt,
    label: meta.label.slice(0, 80),
    regionId: state.regionId,
    datasetVersion: state.datasetVersion,
    settings,
    summary: { turn: state.turn, status: state.status, balance: state.budget.balance, infrastructureCount: state.infrastructure.length },
    state,
  };
}

export function serializeSave(save: SaveFile): Result<string> {
  const json = JSON.stringify(save);
  if (json.length > MAX_SAVE_CHARS) return fail(engineError('SAVE_TOO_LARGE', `Save is ${json.length} characters; the limit is ${MAX_SAVE_CHARS}.`));
  return ok(json);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Applies registered migrations until the current save version is reached. */
export function migrateSave(raw: Record<string, unknown>, migrations: Readonly<Record<number, SaveMigration>> = SAVE_MIGRATIONS, target = SAVE_VERSION): Result<Record<string, unknown>> {
  let current = raw;
  let version = current['saveVersion'];
  if (!Number.isInteger(version) || (version as number) < 1) return fail(engineError('SAVE_INVALID', 'Save has no valid saveVersion.'));
  if ((version as number) > target) return fail(engineError('SAVE_UNSUPPORTED_VERSION', `Save version ${String(version)} is newer than this engine supports (${target}).`));
  while ((version as number) < target) {
    const m = migrations[version as number];
    if (!m) return fail(engineError('SAVE_UNSUPPORTED_VERSION', `No migration from save version ${String(version)}.`));
    try {
      current = m(current);
    } catch {
      return fail(engineError('SAVE_INVALID', `Migration from save version ${String(version)} failed.`));
    }
    const next = current['saveVersion'];
    if (next !== (version as number) + 1) return fail(engineError('SAVE_INVALID', `Migration from version ${String(version)} did not produce version ${(version as number) + 1}.`));
    version = next;
  }
  return ok(current);
}

export interface ParseOptions {
  /** Dataset version of the bundled map; saves for other versions are rejected or migrated. */
  readonly datasetVersion: string;
  readonly migrations?: Readonly<Record<number, SaveMigration>>;
  readonly datasetMigrations?: readonly DatasetMigration[];
}

/** Parses, migrates and validates untrusted save JSON. Never throws. */
export function parseSave(json: string, opts: ParseOptions): Result<SaveFile> {
  if (typeof json !== 'string') return fail(engineError('SAVE_INVALID', 'Save data must be a JSON string.'));
  if (json.length > MAX_SAVE_CHARS) return fail(engineError('SAVE_TOO_LARGE', 'Save data is too large.'));
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return fail(engineError('SAVE_INVALID', 'Save data is not valid JSON (it may be corrupted).'));
  }
  if (!isObj(raw) || raw['format'] !== SAVE_FORMAT) return fail(engineError('SAVE_INVALID', 'This is not a Civis save file.'));
  const migrated = migrateSave(raw, opts.migrations);
  if (!migrated.ok) return migrated;
  const m = migrated.value;
  const errors: EngineError[] = [];
  const settings = m['settings'];
  if (!isObj(settings) || !['scenario', 'sandbox'].includes(settings['mode'] as string) || typeof settings['regionId'] !== 'string' || !['beginner', 'standard', 'expert'].includes(settings['difficulty'] as string) || typeof settings['unlimitedBudget'] !== 'boolean' || !(settings['scenarioId'] === null || typeof settings['scenarioId'] === 'string')) {
    errors.push(engineError('SAVE_INVALID', 'Save settings are missing or invalid.'));
  }
  if (typeof m['savedAt'] !== 'string' || typeof m['engineVersion'] !== 'string' || typeof m['label'] !== 'string') errors.push(engineError('SAVE_INVALID', 'Save metadata is missing.'));
  const stateResult = validateGameState(m['state']);
  if (!stateResult.ok) errors.push(...stateResult.errors);
  if (errors.length) return fail(...errors);
  let state = (stateResult as { ok: true; value: GameState }).value;
  const s = settings as unknown as SaveSettings;
  if (state.regionId !== s.regionId || state.mode !== s.mode || state.scenarioId !== s.scenarioId || state.difficulty !== s.difficulty || state.budget.unlimited !== s.unlimitedBudget) {
    return fail(engineError('SAVE_INVALID', 'Save settings do not match the saved game state.'));
  }
  if (state.datasetVersion !== opts.datasetVersion) {
    const dm = opts.datasetMigrations?.find((d) => d.from === state.datasetVersion && d.to === opts.datasetVersion);
    if (!dm) {
      return fail(engineError('INCOMPATIBLE_MAP_VERSION', `This save was made with map data ${state.datasetVersion}; the bundled map is ${opts.datasetVersion}.`, { details: { saved: state.datasetVersion, bundled: opts.datasetVersion } }));
    }
    const revalidated = validateGameState(dm.migrate(state));
    if (!revalidated.ok) return revalidated;
    state = revalidated.value;
  }
  return ok({ ...(m as unknown as SaveFile), datasetVersion: state.datasetVersion, state });
}

// ---------------------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------------------

/** Minimal synchronous key-value storage. */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): string[];
}

export function createMemoryStorage(): StorageAdapter & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    keys: () => [...data.keys()],
  };
}

/** The subset of the Web Storage API used here (window.localStorage satisfies it). */
export interface WebStorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Adapter over browser LocalStorage. Pass `window.localStorage` (or any compatible object). */
export function createLocalStorageAdapter(storage?: WebStorageLike): StorageAdapter {
  const s = storage ?? (globalThis as { localStorage?: WebStorageLike }).localStorage;
  if (!s) throw new Error('LocalStorage is not available in this environment; use createMemoryStorage().');
  return {
    getItem: (k) => s.getItem(k),
    setItem: (k, v) => s.setItem(k, v),
    removeItem: (k) => s.removeItem(k),
    keys: () => {
      const out: string[] = [];
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i);
        if (k !== null) out.push(k);
      }
      return out;
    },
  };
}

export interface SaveSlotInfo {
  readonly slot: string;
  readonly label: string;
  readonly savedAt: string;
  readonly regionId: string;
  readonly datasetVersion: string;
  readonly settings: SaveSettings;
  readonly summary: SaveSummary;
  /** False when the slot could not be read (corrupted); it can still be deleted. */
  readonly readable: boolean;
  readonly compatible: boolean;
}

export function validateSlotName(slot: string): EngineError | null {
  return typeof slot === 'string' && SLOT_PATTERN.test(slot) ? null : engineError('INVALID_INPUT', 'Slot names use 1–40 lowercase letters, digits, "-" or "_".', { field: 'slot' });
}

export function writeSlot(storage: StorageAdapter, slot: string, save: SaveFile): Result<{ bytes: number }> {
  const bad = validateSlotName(slot);
  if (bad) return fail(bad);
  const json = serializeSave(save);
  if (!json.ok) return json;
  try {
    storage.setItem(SAVE_KEY_PREFIX + slot, json.value);
  } catch (e) {
    return fail(engineError('STORAGE_ERROR', `Could not write the save (storage may be full): ${e instanceof Error ? e.message : String(e)}`));
  }
  return ok({ bytes: json.value.length });
}

export function readSlot(storage: StorageAdapter, slot: string, opts: ParseOptions): Result<SaveFile> {
  const bad = validateSlotName(slot);
  if (bad) return fail(bad);
  let json: string | null;
  try {
    json = storage.getItem(SAVE_KEY_PREFIX + slot);
  } catch (e) {
    return fail(engineError('STORAGE_ERROR', `Could not read the save: ${e instanceof Error ? e.message : String(e)}`));
  }
  if (json === null) return fail(engineError('NOT_FOUND', `No save in slot "${slot}".`, { field: 'slot' }));
  return parseSave(json, opts);
}

export function deleteSlot(storage: StorageAdapter, slot: string): Result<true> {
  const bad = validateSlotName(slot);
  if (bad) return fail(bad);
  try {
    if (storage.getItem(SAVE_KEY_PREFIX + slot) === null) return fail(engineError('NOT_FOUND', `No save in slot "${slot}".`, { field: 'slot' }));
    storage.removeItem(SAVE_KEY_PREFIX + slot);
  } catch (e) {
    return fail(engineError('STORAGE_ERROR', `Could not delete the save: ${e instanceof Error ? e.message : String(e)}`));
  }
  return ok(true);
}

/** Lists save slots; corrupted slots are listed as unreadable rather than throwing. */
export function listSlots(storage: StorageAdapter, opts: ParseOptions): SaveSlotInfo[] {
  const out: SaveSlotInfo[] = [];
  let keys: string[] = [];
  try {
    keys = storage.keys().filter((k) => k.startsWith(SAVE_KEY_PREFIX)).sort();
  } catch {
    return out;
  }
  for (const key of keys) {
    const slot = key.slice(SAVE_KEY_PREFIX.length);
    const r = readSlot(storage, slot, opts);
    if (r.ok) {
      out.push({ slot, label: r.value.label, savedAt: r.value.savedAt, regionId: r.value.regionId, datasetVersion: r.value.datasetVersion, settings: r.value.settings, summary: r.value.summary, readable: true, compatible: true });
    } else {
      const incompatible = r.errors.some((e) => e.code === 'INCOMPATIBLE_MAP_VERSION');
      out.push({ slot, label: '', savedAt: '', regionId: '', datasetVersion: '', settings: { mode: 'sandbox', scenarioId: null, regionId: '', difficulty: 'standard', unlimitedBudget: false }, summary: { turn: 0, status: 'active', balance: 0, infrastructureCount: 0 }, readable: incompatible, compatible: false });
    }
  }
  return out;
}
