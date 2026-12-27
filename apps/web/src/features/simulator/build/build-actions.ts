/**
 * Construction actions: keeps the placement preview in step with the engine and runs the
 * engine action when the player confirms. Every rule, cost and refusal comes from the engine.
 */
import { useEffect } from 'react';
import type { ActionResponse, CivisEngine, PlacedInfrastructure, Result } from '@civis/engine';
import { DEFAULT_ECONOMY_RULES } from '@civis/engine';
import { placementRequest, useBuild, type PreviewState } from '../../../stores/build.ts';
import { useMapUi } from '../../../stores/map-ui.ts';
import { toast } from '../../../stores/toasts.ts';
import { presentErrors } from '../../../engine-adapter/errors.ts';
import { formatPC } from '../../../utilities/format.ts';

function computePreview(engine: CivisEngine): PreviewState {
  const s = useBuild.getState();
  const request = placementRequest(s);
  if (!request) return { status: 'idle' };
  const r = engine.validatePlacement(request);
  return r.ok ? { status: 'valid', preview: r.value } : { status: 'invalid', errors: r.errors };
}

/** Recomputes the preview whenever the tool, pointer, rotation or game state changes. */
export function useBuildPreview(engine: CivisEngine): void {
  useEffect(() => {
    let key = '';
    const refresh = (force: boolean) => {
      const s = useBuild.getState();
      const next = JSON.stringify([s.tool, s.cursor, s.target, s.rotationDeg]);
      if (!force && next === key) return;
      key = next;
      useBuild.getState().setPreview(computePreview(engine));
    };
    const offStore = useBuild.subscribe(() => refresh(false));
    const offEngine = engine.onChange(() => refresh(true));
    refresh(true);
    return () => {
      offStore();
      offEngine();
    };
  }, [engine]);
}

function costLine(r: ActionResponse): string {
  if (r.cost > 0) return `−${formatPC(r.cost)}`;
  if (r.cost < 0) return `+${formatPC(-r.cost)} refunded`;
  return 'No cost';
}

function report(r: Result<ActionResponse>, success: (v: ActionResponse) => string): boolean {
  if (r.ok) {
    toast({ tone: 'success', title: success(r.value), body: costLine(r.value) });
    return true;
  }
  const p = presentErrors(r.errors);
  toast({ tone: 'error', title: p.headline, ...(p.items.length > 1 ? { body: p.items.slice(1).map((i) => i.message).join(' ') } : {}) });
  return false;
}

/** Runs the active tool's action. Returns true when something was built or moved. */
export function commitBuild(engine: CivisEngine): boolean {
  const s = useBuild.getState();
  const tool = s.tool;
  if (!tool) return false;
  if (tool.kind === 'move') {
    if (!s.cursor) return false;
    const ok = report(engine.moveInfrastructure({ id: tool.infrastructureId, position: s.cursor, rotationDeg: s.rotationDeg }), () => `Moved ${tool.name}`);
    if (ok) {
      s.cancel();
      useMapUi.getState().select({ id: tool.infrastructureId, kind: 'infrastructure' });
    }
    return ok;
  }
  const request = placementRequest(s);
  if (!request) return false;
  const r = engine.placeInfrastructure(request);
  const ok = report(r, () => `Built ${tool.name}`);
  if (ok) {
    useBuild.setState({ pinned: false, target: null });
    // Retrofits and links are one-offs per target; keep the tool for the next spot.
  }
  return ok;
}

/** Engine fee rules applied to an item (the same formulas the engine uses). */
export function feeFor(item: PlacedInfrastructure, currentTurn: number): { removal: { refund: number; fee: number }; relocation: number } {
  const sameTurn = item.builtTurn === currentTurn;
  return {
    removal: sameTurn ? { refund: item.totalInvested, fee: 0 } : { refund: 0, fee: Math.round(item.totalInvested * DEFAULT_ECONOMY_RULES.demolitionFeeRate) },
    relocation: sameTurn ? 0 : Math.round(item.totalInvested * DEFAULT_ECONOMY_RULES.relocationFeeRate),
  };
}

export function runAction(r: Result<ActionResponse>, success: string): boolean {
  return report(r, () => success);
}
