/**
 * A read-only window handle for end-to-end tests (`window.__civis`). It exists only in dev and in
 * the dedicated `e2e` build mode; production builds compile it away. Tests use it to check real
 * engine state after clicking real controls, never to perform actions.
 */
import type { CivisEngine } from '@civis/engine';
import { useMapUi } from '../stores/map-ui.ts';

export interface SceneTestHandle {
  /** Screen position (CSS pixels, relative to the canvas) of a local map point, or null if off-screen. */
  worldToScreen(x: number, z: number, y?: number): { x: number; y: number } | null;
  /** Number of draw calls and triangles in the last rendered frame. */
  renderInfo(): { calls: number; triangles: number; geometries: number; textures: number };
}

export interface CivisTestHandle {
  readonly state: () => unknown;
  readonly metrics: () => unknown;
  readonly objectives: () => unknown;
  readonly history: () => unknown;
  readonly saves: () => unknown;
  readonly blueprints: () => unknown;
  /** The map feature currently selected in the interface (id and kind), or null. */
  readonly selection: () => unknown;
  scene: SceneTestHandle | null;
}

declare global {
  interface Window {
    __civis?: CivisTestHandle;
  }
}

export const TEST_HANDLE_ENABLED = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

export function installTestHandle(engine: CivisEngine): void {
  if (!TEST_HANDLE_ENABLED) return;
  const value = <T>(r: { ok: true; value: T } | { ok: false }) => (r.ok ? r.value : null);
  window.__civis = {
    state: () => value(engine.getGameState()),
    metrics: () => value(engine.calculateMetrics()),
    objectives: () => value(engine.getObjectiveProgress()),
    history: () => engine.getHistoryStatus(),
    saves: () => value(engine.listSaves()),
    blueprints: () => value(engine.listBlueprints()),
    selection: () => useMapUi.getState().selected,
    scene: null,
  };
}

/** Called by the 3D scene so tests can aim clicks at map coordinates. */
export function registerSceneTestHandle(handle: SceneTestHandle | null): void {
  if (!TEST_HANDLE_ENABLED || !window.__civis) return;
  window.__civis.scene = handle;
}
