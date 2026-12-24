import {
  CivisEngine,
  createMemoryStorage,
  createStaticRegionSource,
  type ActionResponse,
  type EngineOptions,
  type PlacementRequestInput,
  type Result,
} from '../../src/index.ts';
import { loadManifest, loadRegion, REGION_IDS } from './regions.ts';

export function createTestEngine(options: Partial<EngineOptions> = {}): { engine: CivisEngine; storage: ReturnType<typeof createMemoryStorage> } {
  const manifest = loadManifest();
  const regions = Object.fromEntries(REGION_IDS.map((id) => [id, loadRegion(id)]));
  const storage = createMemoryStorage();
  let t = Date.UTC(2026, 11, 22, 12, 0, 0);
  const engine = new CivisEngine({
    regionSource: createStaticRegionSource(manifest, regions),
    storage,
    clock: () => (t += 1000),
    regionCacheSize: 3,
    ...options,
  });
  return { engine, storage };
}

export function expectOk<T>(r: Result<T>, what = 'action'): T {
  if (!r.ok) throw new Error(`${what} failed: ${r.errors.map((e) => `${e.code} ${e.message}`).join('; ')}`);
  return r.value;
}

export const codesOf = (r: Result<unknown>) => (r.ok ? [] : r.errors.map((e) => e.code));

/** Candidate positions on a grid inside a polygon's bounding box. */
export function gridPositions(ring: readonly number[], step: number, inset = 0): { x: number; z: number }[] {
  const xs = ring.filter((_, i) => i % 2 === 0);
  const zs = ring.filter((_, i) => i % 2 === 1);
  const out: { x: number; z: number }[] = [];
  for (let x = Math.min(...xs) + inset; x <= Math.max(...xs) - inset; x += step) {
    for (let z = Math.min(...zs) + inset; z <= Math.max(...zs) - inset; z += step) out.push({ x, z });
  }
  return out;
}

/** First valid site position (searching zones in order) for a catalog item or blueprint. */
export function findSitePosition(engine: CivisEngine, req: Omit<PlacementRequestInput, 'position'>, step = 4): PlacementRequestInput | null {
  const zones = expectOk(engine.getEditableZones());
  for (const zone of [...zones.zones, ...zones.extensionZones]) {
    for (const rotationDeg of [0, 90]) {
      for (const position of gridPositions(zone.polygon, step, 2)) {
        const candidate = { ...req, position, rotationDeg };
        if (engine.validatePlacement(candidate).ok) return candidate;
      }
    }
  }
  return null;
}

/** Positions just beside eligible mapped roads (for roadside items). */
export function findRoadsidePosition(engine: CivisEngine, definitionId: string, skip = 0): PlacementRequestInput | null {
  const geo = expectOk(engine.getRegionGeometry());
  const def = engine.getInfrastructureCatalog().find((c) => c.definition.id === definitionId)?.definition;
  if (!def) return null;
  let found = 0;
  for (const road of geo.region.roads) {
    if (road.tunnel || road.bridge || !def.placement.roadClasses.includes(road.roadClass)) continue;
    for (let i = 0; i + 3 < road.polyline.length; i += 2) {
      const [ax, az, bx, bz] = road.polyline.slice(i, i + 4) as [number, number, number, number];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 20) continue;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      for (const sgn of [1, -1]) {
        const off = road.width / 2 + 2.5;
        const candidate = { definitionId, position: { x: (ax + bx) / 2 + nx * off * sgn, z: (az + bz) / 2 + nz * off * sgn } };
        if (engine.validatePlacement(candidate).ok) {
          if (found++ >= skip) return candidate;
        }
      }
    }
  }
  return null;
}

/** A planned step: produces a placement request (or null when none is possible). */
export type PlanStep = { readonly label: string; readonly request: (engine: CivisEngine) => PlacementRequestInput | null };

/**
 * Plays a scenario like a careful player: builds planned items strictly in priority order (saving
 * up when the next one is unaffordable) while spending stays within every max-expenditure objective, stops building once
 * all required metric objectives are met, and advances turns until the game ends.
 */
export function playScenario(engine: CivisEngine, plan: readonly PlanStep[], spendingLimit: number): { status: string; turns: number; built: string[] } {
  const built: string[] = [];
  const done = new Set<number>();
  for (let guard = 0; guard < 60; guard++) {
    const state = expectOk(engine.getGameState());
    if (state.status !== 'active') return { status: state.status, turns: state.turn, built };
    const needsWork = () => expectOk(engine.getObjectiveProgress()).some((p) => p.required && !p.met && p.condition.type !== 'max-expenditure');
    if (needsWork()) {
      for (const [i, step] of plan.entries()) {
        if (done.has(i)) continue;
        if (!needsWork()) break;
        const req = step.request(engine);
        if (!req) {
          done.add(i);
          continue;
        }
        const preview = engine.validatePlacement(req);
        if (!preview.ok) {
          done.add(i);
          continue;
        }
        const s = expectOk(engine.getGameState());
        if (s.budget.spentConstruction + preview.value.constructionCost > spendingLimit) {
          done.add(i);
          continue;
        }
        if (!preview.value.affordable) break; // save up for the next priority
        const res: Result<ActionResponse> = engine.placeInfrastructure(req);
        if (res.ok) {
          built.push(step.label);
          done.add(i);
        }
      }
    }
    expectOk(engine.advanceTurn(), 'advanceTurn');
  }
  const s = expectOk(engine.getGameState());
  return { status: s.status, turns: s.turn, built };
}
