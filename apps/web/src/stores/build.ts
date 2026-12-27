/**
 * The active construction tool: what is being placed, where the pointer is, and the engine's
 * preview for that spot. The preview always comes from `validatePlacement`; this store never
 * decides whether a placement is allowed.
 */
import { create } from 'zustand';
import type { CivisEngine, EngineError, LocalPoint, PlacementMode, PlacementPreview } from '@civis/engine';

export type BuildTool =
  | { readonly kind: 'catalog'; readonly definitionId: string; readonly mode: PlacementMode; readonly name: string }
  | { readonly kind: 'blueprint'; readonly blueprintId: string; readonly name: string }
  | { readonly kind: 'move'; readonly infrastructureId: string; readonly name: string };

/** What the pointer must point at for a tool. */
export type ToolTarget = 'ground' | 'road' | 'building' | 'poi' | 'proposed-road';

export function toolTarget(tool: BuildTool): ToolTarget {
  if (tool.kind !== 'catalog') return 'ground';
  switch (tool.mode) {
    case 'road-retrofit':
      return 'road';
    case 'building-retrofit':
      return 'building';
    case 'facility-retrofit':
      return 'poi';
    case 'proposed-road':
      return 'proposed-road';
    default:
      return 'ground';
  }
}

export type PreviewState = { readonly status: 'idle' } | { readonly status: 'valid'; readonly preview: PlacementPreview } | { readonly status: 'invalid'; readonly errors: readonly EngineError[] };

interface BuildStore {
  tool: BuildTool | null;
  rotationDeg: number;
  /** Ground point under the pointer (site, roadside, blueprint, move). */
  cursor: LocalPoint | null;
  /** Mapped feature or proposed road under the pointer (retrofits, new links). */
  target: string | null;
  /** Touch: the position is pinned and waits for an explicit "Build here". */
  pinned: boolean;
  preview: PreviewState;
  /** Set by the simulator: runs the engine action for the current tool. */
  commit: (() => boolean) | null;
  start(tool: BuildTool, rotationDeg?: number): void;
  cancel(): void;
  rotate(deltaDeg: number): void;
  setCursor(p: LocalPoint | null): void;
  setTarget(id: string | null): void;
  setPinned(on: boolean): void;
  setPreview(p: PreviewState): void;
  /** A click or tap on the map while a tool is active: touch pins, a mouse builds at once. */
  activate(pointerType: string): void;
}

export const useBuild = create<BuildStore>()((set, get) => ({
  tool: null,
  rotationDeg: 0,
  cursor: null,
  target: null,
  pinned: false,
  preview: { status: 'idle' },
  commit: null,
  start: (tool, rotationDeg = 0) => set({ tool, rotationDeg, cursor: null, target: null, pinned: false, preview: { status: 'idle' } }),
  cancel: () => set({ tool: null, cursor: null, target: null, pinned: false, preview: { status: 'idle' } }),
  rotate: (delta) => set({ rotationDeg: (((get().rotationDeg + delta) % 360) + 360) % 360 }),
  setCursor: (cursor) => {
    const c = get().cursor;
    if (c && cursor && Math.abs(c.x - cursor.x) < 1e-6 && Math.abs(c.z - cursor.z) < 1e-6) return;
    set({ cursor });
  },
  setTarget: (target) => {
    if (get().target !== target) set({ target });
  },
  setPinned: (pinned) => set({ pinned }),
  setPreview: (preview) => set({ preview }),
  activate: (pointerType) => {
    if (pointerType === 'touch' || pointerType === 'pen') {
      set({ pinned: true });
      return;
    }
    get().commit?.();
  },
}));

/** Does a click on a mapped feature of `kind` count as choosing the active tool's target? */
export function toolAcceptsKind(tool: BuildTool, kind: string): boolean {
  const t = toolTarget(tool);
  return (t === 'road' && kind === 'road') || (t === 'building' && kind === 'building') || (t === 'poi' && kind === 'poi');
}

/** Rounds a ground point to 0.5 m so the preview does not change on every sub-pixel move. */
export function snapPoint(x: number, z: number): LocalPoint {
  return { x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2 };
}

/** The placement request for the current tool state, or null when it is incomplete. */
export function placementRequest(s: Pick<BuildStore, 'tool' | 'cursor' | 'target' | 'rotationDeg'>): Parameters<CivisEngine['validatePlacement']>[0] | null {
  const { tool, cursor, target, rotationDeg } = s;
  if (!tool || tool.kind === 'move') return null;
  if (tool.kind === 'blueprint') return cursor ? { blueprintId: tool.blueprintId, position: cursor, rotationDeg } : null;
  switch (tool.mode) {
    case 'site':
      return cursor ? { definitionId: tool.definitionId, position: cursor, rotationDeg } : null;
    case 'roadside':
      return cursor ? { definitionId: tool.definitionId, position: cursor } : null;
    case 'proposed-road':
      return target ? { definitionId: tool.definitionId, proposedRoadId: target } : null;
    default:
      return target ? { definitionId: tool.definitionId, targetFeatureId: target } : null;
  }
}
