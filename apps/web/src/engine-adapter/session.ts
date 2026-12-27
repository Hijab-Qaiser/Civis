/**
 * Session helpers: loading the dataset manifest once, starting games and resuming saves. Each
 * returns the engine's own Result so callers can show the engine's messages.
 */
import { useEffect, useState } from 'react';
import type { CivisEngine, DatasetManifest, EngineError, GameConfig, GameState, MapAttribution, Result, SaveSlotInfo } from '@civis/engine';
import { useEngine, useGameState } from './engine-context.tsx';

export type LoadStatus<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; errors: readonly EngineError[] };

const manifestCache = new WeakMap<CivisEngine, Promise<Result<DatasetManifest>>>();

/** Loads `manifest.json` once per engine (the engine caches it too). */
export function loadManifestOnce(engine: CivisEngine): Promise<Result<DatasetManifest>> {
  let p = manifestCache.get(engine);
  if (!p) {
    p = engine.loadManifest();
    manifestCache.set(engine, p);
    // A failed load (for example offline) may be retried later.
    void p.then((r) => {
      if (!r.ok) manifestCache.delete(engine);
    });
  }
  return p;
}

export function useManifest(): LoadStatus<DatasetManifest> {
  const engine = useEngine();
  const [state, setState] = useState<LoadStatus<DatasetManifest>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    void loadManifestOnce(engine).then((r) => {
      if (live) setState(r.ok ? { status: 'ready', value: r.value } : { status: 'error', errors: r.errors });
    });
    return () => {
      live = false;
    };
  }, [engine]);
  return state;
}

/** The dataset attribution from the engine, once the manifest is loaded. */
export function useMapAttribution(): MapAttribution | null {
  const engine = useEngine();
  const manifest = useManifest();
  if (manifest.status !== 'ready') return null;
  const r = engine.getMapAttribution();
  return r.ok ? r.value : null;
}

/** Readable, compatible saves, newest first. */
export function resumableSaves(engine: CivisEngine): SaveSlotInfo[] {
  const r = engine.listSaves();
  if (!r.ok) return [];
  return r.value.filter((s) => s.readable && s.compatible).sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
}

/**
 * Saves list. The engine checks saves against the dataset version, so it needs the manifest;
 * the list refreshes once the manifest is loaded and whenever the game changes (autosave writes
 * after every change). `refreshKey` lets callers refresh after deleting a save. Reading validates
 * every save, so screens that do not show the list pass `enabled: false`.
 */
export function useResumableSaves(refreshKey: unknown = 0, enabled = true): SaveSlotInfo[] {
  const engine = useEngine();
  const state = useGameState();
  const manifest = useManifest();
  const [saves, setSaves] = useState<SaveSlotInfo[]>(() => (enabled ? resumableSaves(engine) : []));
  useEffect(() => {
    if (enabled) setSaves(resumableSaves(engine));
  }, [engine, state, manifest.status, refreshKey, enabled]);
  return saves;
}

export async function startGame(engine: CivisEngine, config: GameConfig): Promise<Result<GameState>> {
  const m = await loadManifestOnce(engine);
  if (!m.ok) return m;
  return engine.createGame(config);
}

export async function resumeSave(engine: CivisEngine, slot: string): Promise<Result<GameState>> {
  const m = await loadManifestOnce(engine);
  if (!m.ok) return m;
  return engine.loadGame(slot);
}
