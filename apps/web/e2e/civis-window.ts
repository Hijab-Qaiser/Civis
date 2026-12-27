/**
 * The parts of the read-only `window.__civis` test handle (src/engine-adapter/test-handle.ts)
 * that end-to-end tests use. Declared here so the Node-side test build does not compile app code.
 */
export interface E2eSceneHandle {
  worldToScreen(x: number, z: number, y?: number): { x: number; y: number } | null;
  renderInfo(): { calls: number; triangles: number; geometries: number; textures: number };
}

declare global {
  interface Window {
    __civis?: {
      state(): unknown;
      selection(): unknown;
      scene: E2eSceneHandle | null;
    };
  }
}
