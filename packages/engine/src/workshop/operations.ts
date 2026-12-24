/**
 * Infrastructure Workshop operations on the game state. Editing blueprints is always free;
 * only constructing one charges the player. Every saved edit increments the blueprint version,
 * and constructed items keep a frozen snapshot, so editing or deleting a blueprint never
 * changes infrastructure that already exists.
 */
import { engineError, fail, ok, type EngineError, type Result } from '../core/errors.ts';
import type { Blueprint, BlueprintComponentRef, BlueprintSnapshot, GameState } from '../types/game.ts';
import { calculateBlueprintStats, validateBlueprintName, validateComposition, type WorkshopCatalog } from './blueprint.ts';
import type { BlueprintIssue } from './types.ts';

export const MAX_BLUEPRINTS = 50;
export const MAX_COMPONENT_ENTRIES = 24;

export interface BlueprintDraft {
  readonly name: string;
  readonly baseId: string;
  readonly components: readonly BlueprintComponentRef[];
}

/** Issues a draft may be saved with (an unfinished design); anything else is rejected. */
const DRAFT_TOLERATED: ReadonlySet<BlueprintIssue['code']> = new Set(['MISSING_REQUIRED_COMPONENT']);

function issueToError(i: BlueprintIssue): EngineError {
  const code = i.code === 'MISSING_REQUIRED_COMPONENT' || i.code === 'INCOMPATIBLE_COMPONENTS' || i.code === 'UNKNOWN_COMPONENT' ? i.code : 'BLUEPRINT_INVALID';
  return engineError(code, i.message, { field: 'components', details: { issue: i.code, componentId: i.componentId } });
}

/** Merges duplicate component entries, keeping first-seen order. */
export function normalizeComponents(refs: readonly BlueprintComponentRef[]): BlueprintComponentRef[] {
  const order: string[] = [];
  const counts = new Map<string, number>();
  for (const r of refs) {
    if (!counts.has(r.componentId)) order.push(r.componentId);
    counts.set(r.componentId, (counts.get(r.componentId) ?? 0) + r.count);
  }
  return order.map((componentId) => ({ componentId, count: counts.get(componentId) as number }));
}

function checkDraftShape(draft: unknown): EngineError | null {
  if (typeof draft !== 'object' || draft === null) return engineError('INVALID_INPUT', 'Blueprint draft must be an object.');
  const d = draft as Record<string, unknown>;
  if (typeof d['name'] !== 'string') return engineError('INVALID_INPUT', 'name must be a string.', { field: 'name' });
  if (typeof d['baseId'] !== 'string') return engineError('INVALID_INPUT', 'baseId must be a string.', { field: 'baseId' });
  const comps = d['components'];
  if (!Array.isArray(comps)) return engineError('INVALID_INPUT', 'components must be an array.', { field: 'components' });
  if (comps.length > MAX_COMPONENT_ENTRIES) return engineError('INVALID_INPUT', `At most ${MAX_COMPONENT_ENTRIES} component entries.`, { field: 'components' });
  for (const [i, c] of comps.entries()) {
    if (typeof c !== 'object' || c === null || typeof (c as Record<string, unknown>)['componentId'] !== 'string' || typeof (c as Record<string, unknown>)['count'] !== 'number') {
      return engineError('INVALID_INPUT', 'Each component needs a componentId and a count.', { field: `components[${i}]` });
    }
  }
  return null;
}

/** Full validation report for the UI (saving tolerates an incomplete design; placing does not). */
export function validateBlueprintDraft(workshop: WorkshopCatalog, draft: BlueprintDraft): { valid: boolean; savable: boolean; issues: BlueprintIssue[] } {
  const shape = checkDraftShape(draft);
  if (shape) return { valid: false, savable: false, issues: [{ code: 'INVALID_COUNT', message: shape.message, componentId: null }] };
  const issues: BlueprintIssue[] = [];
  const nameIssue = validateBlueprintName(draft.name);
  if (nameIssue) issues.push(nameIssue);
  issues.push(...validateComposition(workshop, draft.baseId, draft.components));
  return { valid: issues.length === 0, savable: issues.every((i) => DRAFT_TOLERATED.has(i.code)), issues };
}

function checkSavable(workshop: WorkshopCatalog, draft: BlueprintDraft): EngineError[] {
  const shape = checkDraftShape(draft);
  if (shape) return [shape];
  const report = validateBlueprintDraft(workshop, draft);
  return report.issues.filter((i) => !DRAFT_TOLERATED.has(i.code)).map((i) => (i.code === 'INVALID_NAME' ? engineError('INVALID_INPUT', i.message, { field: 'name' }) : issueToError(i)));
}

export function createBlueprint(state: GameState, workshop: WorkshopCatalog, draft: BlueprintDraft): Result<{ state: GameState; blueprint: Blueprint }> {
  const errors = checkSavable(workshop, draft);
  if (errors.length) return fail(...errors);
  if (state.blueprints.length >= MAX_BLUEPRINTS) return fail(engineError('MAX_QUANTITY_REACHED', `At most ${MAX_BLUEPRINTS} blueprints.`));
  const n = state.counters.blueprint + 1;
  const blueprint: Blueprint = {
    id: `bp-${n}`,
    name: draft.name.trim(),
    version: 1,
    baseId: draft.baseId,
    components: normalizeComponents(draft.components),
    createdTurn: state.turn,
    updatedTurn: state.turn,
  };
  return ok({ state: { ...state, blueprints: [...state.blueprints, blueprint], counters: { ...state.counters, blueprint: n } }, blueprint });
}

export function updateBlueprint(state: GameState, workshop: WorkshopCatalog, id: string, changes: Partial<BlueprintDraft>): Result<{ state: GameState; blueprint: Blueprint }> {
  const existing = state.blueprints.find((b) => b.id === id);
  if (!existing) return fail(engineError('NOT_FOUND', `No blueprint ${id}.`, { field: 'id' }));
  const draft: BlueprintDraft = {
    name: changes.name ?? existing.name,
    baseId: changes.baseId ?? existing.baseId,
    components: changes.components ?? existing.components,
  };
  const errors = checkSavable(workshop, draft);
  if (errors.length) return fail(...errors);
  const blueprint: Blueprint = {
    ...existing,
    name: draft.name.trim(),
    baseId: draft.baseId,
    components: normalizeComponents(draft.components),
    version: existing.version + 1,
    updatedTurn: state.turn,
  };
  return ok({ state: { ...state, blueprints: state.blueprints.map((b) => (b.id === id ? blueprint : b)) }, blueprint });
}

export function duplicateBlueprint(state: GameState, workshop: WorkshopCatalog, id: string, name?: string): Result<{ state: GameState; blueprint: Blueprint }> {
  const existing = state.blueprints.find((b) => b.id === id);
  if (!existing) return fail(engineError('NOT_FOUND', `No blueprint ${id}.`, { field: 'id' }));
  const copyName = name ?? `${existing.name} (copy)`.slice(0, 60);
  return createBlueprint(state, workshop, { name: copyName, baseId: existing.baseId, components: existing.components });
}

/** Deleting a blueprint never removes or alters infrastructure built from it. */
export function deleteBlueprint(state: GameState, id: string): Result<{ state: GameState }> {
  if (!state.blueprints.some((b) => b.id === id)) return fail(engineError('NOT_FOUND', `No blueprint ${id}.`, { field: 'id' }));
  return ok({ state: { ...state, blueprints: state.blueprints.filter((b) => b.id !== id) } });
}

/** Frozen copy of a blueprint and its stats, stored with each constructed instance. */
export function snapshotBlueprint(workshop: WorkshopCatalog, blueprint: Blueprint): BlueprintSnapshot {
  return {
    blueprintId: blueprint.id,
    version: blueprint.version,
    name: blueprint.name,
    baseId: blueprint.baseId,
    components: blueprint.components.map((c) => ({ ...c })),
    stats: calculateBlueprintStats(workshop, blueprint.baseId, blueprint.components),
  };
}
