/**
 * Creates the one CivisEngine the browser app uses. The engine is the source of truth for every
 * gameplay value; the UI never recalculates outcomes.
 */
import { CivisEngine, createFetchRegionSource, createLocalStorageAdapter, createMemoryStorage, type StorageAdapter } from '@civis/engine';

/** Where the map data is served from (see build/civis-map-data.ts). */
export const MAP_DATA_URL = `${import.meta.env.BASE_URL}data/lahore/`;

/**
 * LocalStorage when the browser allows it, otherwise an in-memory store (private browsing or
 * blocked storage). `persistent` tells the UI whether saves survive a reload.
 */
export function createBrowserStorage(): { storage: StorageAdapter; persistent: boolean } {
  try {
    const ls = window.localStorage;
    const probe = '__civis_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { storage: createLocalStorageAdapter(ls), persistent: true };
  } catch {
    return { storage: createMemoryStorage(), persistent: false };
  }
}

export interface BrowserEngine {
  readonly engine: CivisEngine;
  readonly persistentSaves: boolean;
  readonly storage: StorageAdapter;
}

export function createBrowserEngine(): BrowserEngine {
  const { storage, persistent } = createBrowserStorage();
  const engine = new CivisEngine({
    regionSource: createFetchRegionSource(MAP_DATA_URL),
    storage,
    // The app's own autosave (autosave.ts) covers every change, not only turns.
    autosave: 'off',
  });
  return { engine, persistentSaves: persistent, storage };
}
