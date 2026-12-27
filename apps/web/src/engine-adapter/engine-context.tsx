/**
 * React bindings for the engine. The engine instance lives outside React (created once in
 * main.tsx), so moving between the simulator, workshop and dashboard never restarts a game.
 */
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { CivisEngine, GameState } from '@civis/engine';

interface EngineContextValue {
  readonly engine: CivisEngine;
  readonly persistentSaves: boolean;
}

const EngineContext = createContext<EngineContextValue | null>(null);

export function EngineProvider({ engine, persistentSaves = true, children }: { engine: CivisEngine; persistentSaves?: boolean; children: ReactNode }) {
  const value = useMemo(() => ({ engine, persistentSaves }), [engine, persistentSaves]);
  return <EngineContext.Provider value={value}>{children}</EngineContext.Provider>;
}

function useEngineContext(): EngineContextValue {
  const ctx = useContext(EngineContext);
  if (!ctx) throw new Error('useEngine must be used inside <EngineProvider>');
  return ctx;
}

export function useEngine(): CivisEngine {
  return useEngineContext().engine;
}

/** Whether saves survive a reload (false when the browser blocks LocalStorage). */
export function usePersistentSaves(): boolean {
  return useEngineContext().persistentSaves;
}

/**
 * The authoritative game state, or null before a game starts. Re-renders on every committed
 * change, undo, redo and load. The snapshot is the engine's own immutable state object, so
 * components can compare by reference.
 */
export function useGameState(): GameState | null {
  const engine = useEngine();
  const subscribe = useCallback((onStoreChange: () => void) => engine.onChange(() => onStoreChange()), [engine]);
  const snapshot = useCallback(() => {
    const r = engine.getGameState();
    return r.ok ? r.value : null;
  }, [engine]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * Reads something from the engine and caches it until the game state changes. Use it for
 * derived engine reads (metrics, objectives, catalog, history status), never to compute
 * gameplay values in the UI.
 */
export function useEngineRead<T>(read: (engine: CivisEngine, state: GameState | null) => T, extraDeps: readonly unknown[] = []): T {
  const engine = useEngine();
  const state = useGameState();
  // Keyed by the engine, the authoritative state and the caller's own dependencies.
  return useMemo(() => read(engine, state), [engine, state, ...extraDeps]);
}
