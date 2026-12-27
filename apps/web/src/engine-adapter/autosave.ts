/**
 * Browser autosave. The engine announces every committed change (new game, build, upgrade,
 * blueprint, turn, undo, redo, load and import), and each one is written straight away, so a
 * reload or a closed tab never loses more than the action in progress.
 *
 * Every scenario and sandbox region has its own autosave slot, so starting one game never
 * replaces another. When a different game begins in the same slot (a restart, or an older manual
 * save being opened), the progress already there is first set aside in a "previous" slot. One
 * previous city is kept per scenario or region.
 */
import { SAVE_KEY_PREFIX, type CivisEngine, type EngineError, type GameState, type SaveFile, type StorageAdapter } from '@civis/engine';

type GameIdentity = Pick<GameState, 'scenarioId' | 'regionId'>;

const slotFor = (kind: 'game' | 'auto' | 'prev', g: GameIdentity) =>
  `${kind}-${g.scenarioId ?? `sandbox-${g.regionId}`}`.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 40);

/** One manual slot per scenario (or sandbox region), so saving never overwrites another game. */
export const manualSlot = (g: GameIdentity) => slotFor('game', g);
export const autosaveSlot = (g: GameIdentity) => slotFor('auto', g);
export const previousSlot = (g: GameIdentity) => slotFor('prev', g);

function gameName(engine: CivisEngine, state: GameState): string {
  if (state.scenarioId) return engine.getAvailableScenarios().find((s) => s.id === state.scenarioId)?.name ?? state.scenarioId;
  const region = engine.getRegionMetadata();
  return region.ok ? `Sandbox ${region.value.entry.name}` : 'Sandbox';
}

const hasProgress = (s: GameState) => s.turn > 0 || s.infrastructure.length > 0 || s.blueprints.length > 0 || s.extensionZones.length > 0;

/** Copies the slot's current content aside unless it is empty, untouched or the same game state. */
function setAside(storage: StorageAdapter, current: GameState): void {
  const raw = storage.getItem(SAVE_KEY_PREFIX + autosaveSlot(current));
  if (raw === null) return;
  let save: SaveFile;
  try {
    save = JSON.parse(raw) as SaveFile;
    if (!hasProgress(save.state) || JSON.stringify(save.state) === JSON.stringify(current)) return;
  } catch {
    return; // Not a readable save: nothing to keep.
  }
  const label = `${save.label.replace(/ · autosave$/, '')} · previous city`;
  storage.setItem(SAVE_KEY_PREFIX + previousSlot(current), JSON.stringify({ ...save, label }));
}

export interface AutosaveOptions {
  /** Called when autosaving starts to fail (not again until it has worked once more). */
  readonly onFailure: (errors: readonly EngineError[]) => void;
}

/** Starts autosaving; create the engine with `autosave: 'off'`. Returns a function that stops it. */
export function attachAutosave(engine: CivisEngine, storage: StorageAdapter, { onFailure }: AutosaveOptions): () => void {
  let failing = false;
  let checkSlot = false;
  const failed = (errors: readonly EngineError[]) => {
    if (!failing) onFailure(errors);
    failing = true;
  };
  return engine.onChange((state) => {
    if (!state) return;
    // Only a game that was just created, loaded or imported has no undo and no redo steps.
    const { sizes } = engine.getHistoryStatus();
    if (sizes.undo === 0 && sizes.redo === 0) checkSlot = true;
    if (checkSlot) {
      try {
        setAside(storage, state);
        checkSlot = false;
      } catch (e) {
        // Storage is full or blocked: leave the earlier city alone and try again next time.
        failed([{ code: 'STORAGE_ERROR', message: e instanceof Error ? e.message : String(e) }]);
        return;
      }
    }
    const r = engine.saveGame(autosaveSlot(state), `${gameName(engine, state)} · turn ${state.turn} · autosave`);
    if (r.ok) failing = false;
    else failed(r.errors);
  });
}
