/**
 * Game actions as pure state transitions. Each returns a new GameState or structured errors;
 * a failed action never changes anything (including the budget).
 */
import { engineError, fail, ok, type Result } from '../core/errors.ts';
import { rngNext } from '../core/rng.ts';
import { charge, chargeUpTo, credit } from '../economy/ledger.ts';
import { BLUEPRINT_PREFIX, resolveItemModel, upgradeCost } from '../infrastructure/item-model.ts';
import { placeableFromDefinition, resolvePlacement, type PlaceableItem, type PlacementRequest, type ResolvedPlacement } from '../infrastructure/placement.ts';
import { completionStatus, evaluateObjectives } from '../objectives/evaluate.ts';
import type { LocalPoint } from '../types/geometry.ts';
import {
  GAME_STATE_VERSION,
  METRIC_IDS,
  type Blueprint,
  type DecisionRecord,
  type ExtensionZone,
  type GameMode,
  type GameState,
  type MetricId,
  type MetricSnapshot,
  type PlacedInfrastructure,
  type ScenarioEventRecord,
  type TemporaryModifier,
} from '../types/game.ts';
import { snapshotBlueprint } from '../workshop/operations.ts';
import { isAvailable, simulate, type GameEnvironment } from './environment.ts';

export const MAX_DECISIONS = 500;
export const MAX_INFRASTRUCTURE = 400;
export const EXTENSION_DEPTH_RANGE = { min: 50, max: 300 } as const;

export interface ActionOutcome {
  readonly state: GameState;
  readonly infrastructureId: string | null;
  /** Planning credits spent (positive) or refunded (negative) by this action. */
  readonly cost: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export interface NewGameOptions {
  readonly mode: GameMode;
  readonly seed: number;
  readonly startingBudget: number;
  readonly unlimitedBudget: boolean;
  readonly maxTurns: number | null;
  readonly blueprints?: readonly Blueprint[];
}

function snapshot(env: GameEnvironment, state: GameState): MetricSnapshot {
  const sim = simulate(env, state);
  return {
    turn: state.turn,
    metrics: sim.metrics,
    balance: state.budget.balance,
    maintenancePerTurn: sim.maintenancePerTurn,
    energyDemandMWh: sim.energyDemandMWh,
    renewableMWh: sim.renewableMWh,
    infrastructureCount: sim.infrastructureCount,
  };
}

export function newGameState(env: GameEnvironment, opts: NewGameOptions): GameState {
  const seed = opts.seed >>> 0;
  const blueprints = opts.blueprints ?? [];
  const base: GameState = {
    stateVersion: GAME_STATE_VERSION,
    mode: opts.mode,
    scenarioId: env.scenario?.id ?? null,
    difficulty: env.difficulty,
    regionId: env.ctx.region.regionId,
    datasetVersion: env.ctx.region.datasetVersion,
    seed,
    rngState: seed,
    turn: 0,
    maxTurns: opts.maxTurns,
    status: 'active',
    budget: { balance: Math.max(0, opts.startingBudget), unlimited: opts.unlimitedBudget, spentConstruction: 0, spentMaintenance: 0, refunds: 0, income: 0, eventCosts: 0, unpaidMaintenance: 0 },
    infrastructure: [],
    blueprints,
    extensionZones: [],
    transactions: [],
    events: [],
    modifiers: [],
    maintenanceDeficit: 0,
    history: [],
    decisions: [],
    counters: { infrastructure: 0, blueprint: blueprints.reduce((m, b) => Math.max(m, Number(b.id.replace(/\D/g, '')) || 0), 0), transaction: 0 },
  };
  return { ...base, history: [snapshot(env, base)] };
}

function requireActive(state: GameState): Result<true> {
  return state.status === 'active' ? ok(true) : fail(engineError('GAME_OVER', `The game is ${state.status}; start a new game or undo.`));
}

function metricDeltas(before: Readonly<Record<MetricId, number>>, after: Readonly<Record<MetricId, number>>): Partial<Record<MetricId, number>> {
  const out: Partial<Record<MetricId, number>> = {};
  for (const m of METRIC_IDS) {
    const d = r1(after[m] - before[m]);
    if (d !== 0) out[m] = d;
  }
  return out;
}

/** Appends a decision record with the metric change the action caused. */
export function recordDecision(env: GameEnvironment, before: GameState, after: GameState, action: string, infrastructureId: string | null, cost: number): GameState {
  const record: DecisionRecord = { turn: after.turn, action, infrastructureId, cost: Math.round(cost * 100) / 100, metricDeltas: metricDeltas(simulate(env, before).metrics, simulate(env, after).metrics) };
  const decisions = [...after.decisions, record];
  return { ...after, decisions: decisions.length > MAX_DECISIONS ? decisions.slice(decisions.length - MAX_DECISIONS) : decisions };
}

// ---------------------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------------------

export interface PlaceCatalogRequest extends PlacementRequest {
  readonly definitionId: string;
}

export interface PlaceBlueprintRequest {
  readonly blueprintId: string;
  readonly position: LocalPoint;
  readonly rotationDeg?: number;
}

/** Resolves what is being placed: a catalog definition or a saved, valid blueprint. */
export function placeableFor(env: GameEnvironment, state: GameState, req: { definitionId?: string; blueprintId?: string }): Result<{ item: PlaceableItem; build: (r: ResolvedPlacement, id: string) => PlacedInfrastructure }> {
  if (typeof req.blueprintId === 'string') {
    if (env.scenario && !env.scenario.workshopEnabled) return fail(engineError('NOT_AVAILABLE_IN_SCENARIO', 'The workshop is not available in this scenario.'));
    const bp = state.blueprints.find((b) => b.id === req.blueprintId);
    if (!bp) return fail(engineError('NOT_FOUND', `No blueprint ${req.blueprintId}.`, { field: 'blueprintId' }));
    const base = env.workshop.bases.get(bp.baseId);
    const snap = snapshotBlueprint(env.workshop, bp);
    if (!base || !snap.stats.valid) {
      return fail(...(snap.stats.issues.length ? snap.stats.issues : [{ code: 'UNKNOWN_BASE', message: 'Unknown base', componentId: null }]).map((i) => engineError('BLUEPRINT_INVALID', i.message, { details: { issue: i.code, componentId: i.componentId } })));
    }
    const item: PlaceableItem = {
      definitionId: `${BLUEPRINT_PREFIX}${bp.id}`,
      placement: base.placement,
      footprint: { width: snap.stats.footprint.width, depth: snap.stats.footprint.depth },
      cost: { construction: snap.stats.constructionCost, maintenance: snap.stats.maintenanceCost, unit: 'each', maxConstruction: null },
      maxPerGame: null,
    };
    return ok({
      item,
      build: (r, id) => ({
        id,
        definitionId: item.definitionId,
        name: bp.name,
        category: base.category,
        origin: 'blueprint',
        blueprint: snap,
        placement: r.placement,
        footprint: r.footprint,
        quantity: r.quantity,
        exclusiveGroup: null,
        upgrades: [],
        builtTurn: state.turn,
        totalInvested: r.constructionCost,
        assetId: base.assetId,
      }),
    });
  }
  const def = typeof req.definitionId === 'string' ? env.registry.catalog.get(req.definitionId) : undefined;
  if (!def) return fail(engineError('UNKNOWN_DEFINITION', `Unknown infrastructure "${String(req.definitionId)}".`, { field: 'definitionId' }));
  if (!isAvailable(env, def)) return fail(engineError('NOT_AVAILABLE_IN_SCENARIO', `${def.name} is not available in this scenario.`, { field: 'definitionId' }));
  return ok({
    item: placeableFromDefinition(def),
    build: (r, id) => ({
      id,
      definitionId: def.id,
      name: def.name,
      category: def.category,
      origin: 'catalog',
      blueprint: null,
      placement: r.placement,
      footprint: r.footprint,
      quantity: r.quantity,
      exclusiveGroup: def.placement.exclusiveGroup ?? null,
      upgrades: [],
      builtTurn: state.turn,
      totalInvested: r.constructionCost,
      assetId: def.assetId,
    }),
  });
}

/** Validates a placement without changing state (also reports affordability). */
export function previewPlacement(env: GameEnvironment, state: GameState, req: PlacementRequest & { definitionId?: string; blueprintId?: string }): Result<ResolvedPlacement & { affordable: boolean }> {
  const p = placeableFor(env, state, req);
  if (!p.ok) return p;
  const r = resolvePlacement({ ctx: env.ctx, sites: env.sites, state }, p.value.item, req);
  if (!r.ok) return r;
  return ok({ ...r.value, affordable: state.budget.unlimited || r.value.constructionCost <= state.budget.balance });
}

export function placeInfrastructure(env: GameEnvironment, state: GameState, req: PlacementRequest & { definitionId?: string; blueprintId?: string }): Result<ActionOutcome> {
  const active = requireActive(state);
  if (!active.ok) return active;
  if (state.infrastructure.length >= MAX_INFRASTRUCTURE) return fail(engineError('MAX_QUANTITY_REACHED', `At most ${MAX_INFRASTRUCTURE} items per game.`));
  const p = placeableFor(env, state, req);
  if (!p.ok) return p;
  const r = resolvePlacement({ ctx: env.ctx, sites: env.sites, state }, p.value.item, req);
  if (!r.ok) return r;
  const n = state.counters.infrastructure + 1;
  const id = `inf-${n}`;
  const item = p.value.build(r.value, id);
  const charged = charge(state, r.value.constructionCost, 'construction', `Built ${item.name}`, id, env.economy);
  if (!charged.ok) return charged;
  const after: GameState = { ...charged.value, infrastructure: [...state.infrastructure, item], counters: { ...charged.value.counters, infrastructure: n } };
  return ok({ state: recordDecision(env, state, after, `Built ${item.name}`, id, r.value.constructionCost), infrastructureId: id, cost: r.value.constructionCost });
}

// ---------------------------------------------------------------------------------------
// Demolition, relocation, rotation, upgrades
// ---------------------------------------------------------------------------------------

function findItem(state: GameState, id: unknown): Result<PlacedInfrastructure> {
  const item = typeof id === 'string' ? state.infrastructure.find((i) => i.id === id) : undefined;
  return item ? ok(item) : fail(engineError('NOT_FOUND', `No infrastructure ${String(id)}.`, { field: 'id' }));
}

/**
 * Removing an item built this turn refunds exactly what was paid for it this turn (a "cancel").
 * Removing an older item gives no refund and costs a demolition fee, so build–demolish cycles
 * can never create money.
 */
export function removeInfrastructure(env: GameEnvironment, state: GameState, id: string): Result<ActionOutcome> {
  const active = requireActive(state);
  if (!active.ok) return active;
  const found = findItem(state, id);
  if (!found.ok) return found;
  const item = found.value;
  const remaining = state.infrastructure.filter((i) => i.id !== id);
  let next: GameState;
  let cost: number;
  if (item.builtTurn === state.turn) {
    next = credit(state, item.totalInvested, 'refund', `Cancelled ${item.name} (same-turn refund)`, id, env.economy);
    cost = -item.totalInvested;
  } else {
    const fee = Math.round(item.totalInvested * env.economy.demolitionFeeRate);
    const charged = charge(state, fee, 'demolition', `Demolished ${item.name}`, id, env.economy);
    if (!charged.ok) return charged;
    next = charged.value;
    cost = fee;
  }
  const after = { ...next, infrastructure: remaining };
  return ok({ state: recordDecision(env, state, after, `Removed ${item.name}`, id, cost), infrastructureId: id, cost });
}

export interface MoveRequest {
  readonly id: string;
  readonly position?: LocalPoint;
  readonly rotationDeg?: number;
}

/** Moves and/or rotates a footprint item. Free in its build turn; afterwards a relocation fee applies. */
export function moveInfrastructure(env: GameEnvironment, state: GameState, req: MoveRequest, action: 'Moved' | 'Rotated' = 'Moved'): Result<ActionOutcome> {
  const active = requireActive(state);
  if (!active.ok) return active;
  const found = findItem(state, req.id);
  if (!found.ok) return found;
  const item = found.value;
  if (item.placement.mode !== 'site' && item.placement.mode !== 'roadside') {
    return fail(engineError('INVALID_OPERATION', 'Only built structures can be moved or rotated; remove and re-apply retrofits instead.'));
  }
  // Blueprint items move with their own frozen snapshot (the blueprint may since have changed).
  let placeable: PlaceableItem;
  if (item.origin === 'blueprint') {
    const snap = item.blueprint;
    const base = snap ? env.workshop.bases.get(snap.baseId) : undefined;
    if (!snap || !base) return fail(engineError('INVALID_OPERATION', 'This item can no longer be moved.'));
    placeable = { definitionId: item.definitionId, placement: base.placement, footprint: { width: snap.stats.footprint.width, depth: snap.stats.footprint.depth }, cost: { construction: snap.stats.constructionCost, maintenance: snap.stats.maintenanceCost, unit: 'each', maxConstruction: null }, maxPerGame: null };
  } else {
    const def = env.registry.catalog.get(item.definitionId);
    if (!def) return fail(engineError('UNKNOWN_DEFINITION', `Unknown infrastructure "${item.definitionId}".`));
    placeable = placeableFromDefinition(def);
  }
  const position = req.position ?? item.placement.position ?? undefined;
  const rotationDeg = req.rotationDeg ?? item.placement.rotationDeg;
  const r = resolvePlacement({ ctx: env.ctx, sites: env.sites, state }, placeable, { position: position ?? null, rotationDeg }, { ignoreInfrastructureId: item.id });
  if (!r.ok) return r;
  const fee = item.builtTurn === state.turn ? 0 : Math.round(item.totalInvested * env.economy.relocationFeeRate);
  let next = state;
  if (fee > 0) {
    const charged = charge(state, fee, 'relocation', `${action} ${item.name}`, item.id, env.economy);
    if (!charged.ok) return charged;
    next = charged.value;
  }
  const moved: PlacedInfrastructure = { ...item, placement: r.value.placement, footprint: r.value.footprint };
  const after = { ...next, infrastructure: next.infrastructure.map((i) => (i.id === item.id ? moved : i)) };
  return ok({ state: recordDecision(env, state, after, `${action} ${item.name}`, item.id, fee), infrastructureId: item.id, cost: fee });
}

export function rotateInfrastructure(env: GameEnvironment, state: GameState, req: { id: string; rotationDeg: number }): Result<ActionOutcome> {
  if (typeof req.rotationDeg !== 'number' || !Number.isFinite(req.rotationDeg)) return fail(engineError('INVALID_INPUT', 'rotationDeg must be a finite number.', { field: 'rotationDeg' }));
  return moveInfrastructure(env, state, { id: req.id, rotationDeg: req.rotationDeg }, 'Rotated');
}

export function upgradeInfrastructure(env: GameEnvironment, state: GameState, req: { id: string; upgradeId: string }): Result<ActionOutcome> {
  const active = requireActive(state);
  if (!active.ok) return active;
  const found = findItem(state, req.id);
  if (!found.ok) return found;
  const item = found.value;
  const def = item.origin === 'catalog' ? env.registry.catalog.get(item.definitionId) : undefined;
  const up = def?.upgrades.find((u) => u.id === req.upgradeId);
  if (!def || !up) return fail(engineError('UPGRADE_UNAVAILABLE', `Upgrade "${String(req.upgradeId)}" is not available for ${item.name}.`, { field: 'upgradeId' }));
  if (item.upgrades.includes(up.id)) return fail(engineError('ALREADY_APPLIED', `${up.name} is already installed.`, { field: 'upgradeId' }));
  const cost = upgradeCost(def, up, item.quantity);
  const charged = charge(state, cost, 'upgrade', `${up.name} for ${item.name}`, item.id, env.economy);
  if (!charged.ok) return charged;
  const upgraded: PlacedInfrastructure = { ...item, upgrades: [...item.upgrades, up.id], totalInvested: item.totalInvested + cost };
  const after = { ...charged.value, infrastructure: state.infrastructure.map((i) => (i.id === item.id ? upgraded : i)) };
  return ok({ state: recordDecision(env, state, after, `Upgraded ${item.name}: ${up.name}`, item.id, cost), infrastructureId: item.id, cost });
}

// ---------------------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------------------

export interface TurnReport {
  readonly turn: number;
  readonly income: number;
  readonly maintenanceDue: number;
  readonly maintenancePaid: number;
  readonly events: readonly ScenarioEventRecord[];
  readonly status: GameState['status'];
}

/** Recurring maintenance due per turn, including the difficulty multiplier. */
export function maintenanceDue(env: GameEnvironment, state: GameState): number {
  let total = 0;
  for (const item of state.infrastructure) total += resolveItemModel(item, env.registry)?.maintenancePerTurn ?? 0;
  return Math.round(total * env.difficultySettings.maintenanceMultiplier * 100) / 100;
}

/** Income per turn: base × difficulty × satisfaction adjustment (0.85–1.15). */
export function incomeFor(env: GameEnvironment, state: GameState): number {
  const base = env.scenario ? env.scenario.incomePerTurn : env.sandboxIncomePerTurn;
  const sat = simulate(env, state).metrics.satisfaction;
  const e = env.economy;
  const factor = e.incomeSatisfactionMin + ((e.incomeSatisfactionMax - e.incomeSatisfactionMin) * sat) / 100;
  return Math.round(base * env.difficultySettings.incomeMultiplier * factor);
}

/**
 * Ends the turn (one month): income, then maintenance (unpaid upkeep degrades effects and mood
 * instead of creating debt), then the next turn's seeded events, metrics and objective check.
 */
export function advanceTurn(env: GameEnvironment, state: GameState): Result<{ state: GameState; report: TurnReport }> {
  const active = requireActive(state);
  if (!active.ok) return active;
  if (state.maxTurns !== null && state.turn >= state.maxTurns) return fail(engineError('GAME_OVER', 'No turns remain.'));
  const income = incomeFor(env, state);
  let s = income > 0 ? credit(state, income, 'income', `Turn ${state.turn} income`, null, env.economy) : state;
  const due = maintenanceDue(env, state);
  const paid = chargeUpTo(s, due, 'maintenance', `Turn ${state.turn} maintenance`, null, env.economy);
  s = {
    ...paid.state,
    maintenanceDeficit: paid.unpaid > 0 ? s.maintenanceDeficit + 1 : 0,
    budget: { ...paid.state.budget, unpaidMaintenance: Math.round((paid.state.budget.unpaidMaintenance + paid.unpaid) * 100) / 100 },
  };

  // Next turn: expire modifiers, roll seeded events.
  const turn = state.turn + 1;
  let rng = s.rngState;
  const modifiers: TemporaryModifier[] = s.modifiers.filter((m) => m.untilTurn >= turn);
  const events: ScenarioEventRecord[] = [];
  for (const ev of env.scenario?.events ?? []) {
    const roll = rngNext(rng);
    rng = roll.nextState;
    if (turn < ev.fromTurn || roll.value >= Math.min(1, ev.probability * env.difficultySettings.eventMultiplier)) continue;
    const costPaid = chargeUpTo(s, ev.cost, 'event', ev.label, ev.id, env.economy);
    s = costPaid.state;
    events.push({ turn, eventId: ev.id, label: ev.label, description: ev.description, provenance: 'simulated', cost: ev.cost - costPaid.unpaid, satisfactionPenalty: ev.satisfactionDelta });
    modifiers.push({ id: `${ev.id}@${turn}`, untilTurn: turn + ev.durationTurns - 1, backgroundPollutionDelta: ev.backgroundPollutionDelta, demandMultiplier: ev.demandMultiplier, stormMultiplier: ev.stormMultiplier, satisfactionDelta: ev.satisfactionDelta });
  }
  let next: GameState = { ...s, turn, rngState: rng, modifiers, events: [...s.events, ...events] };
  const sim = simulate(env, next);
  next = { ...next, history: [...next.history, snapshot(env, next)] };
  const status = completionStatus(evaluateObjectives(env.scenario, env.difficulty, next, sim));
  const outOfTurns = next.maxTurns !== null && next.turn >= next.maxTurns;
  next = { ...next, status: status === 'completed' ? 'completed' : status === 'failed' || outOfTurns ? 'failed' : 'active' };
  next = recordDecision(env, state, next, `Advanced to turn ${turn}`, null, due - income);
  return ok({ state: next, report: { turn, income, maintenanceDue: due, maintenancePaid: Math.round((due - paid.unpaid) * 100) / 100, events, status: next.status } });
}

// ---------------------------------------------------------------------------------------
// Sandbox extension zones
// ---------------------------------------------------------------------------------------

/** Adds a clearly fictional build area beside the mapped square (sandbox only). */
export function addExtensionZone(env: GameEnvironment, state: GameState, side: ExtensionZone['side'], depthM: number): Result<ActionOutcome> {
  if (state.mode !== 'sandbox') return fail(engineError('INVALID_OPERATION', 'Extension zones are only available in sandbox mode.'));
  if (!['north', 'south', 'east', 'west'].includes(side)) return fail(engineError('INVALID_INPUT', 'side must be north, south, east or west.', { field: 'side' }));
  if (!Number.isFinite(depthM) || depthM < EXTENSION_DEPTH_RANGE.min || depthM > EXTENSION_DEPTH_RANGE.max) {
    return fail(engineError('INVALID_INPUT', `depthM must be ${EXTENSION_DEPTH_RANGE.min}–${EXTENSION_DEPTH_RANGE.max} m.`, { field: 'depthM' }));
  }
  if (state.extensionZones.some((z) => z.side === side)) return fail(engineError('ALREADY_APPLIED', `There is already a ${side} extension.`, { field: 'side' }));
  const b = env.ctx.region.bounds.local;
  // North is −Z. Rings are CCW seen from above: (minX,maxZ) → (maxX,maxZ) → (maxX,minZ) → (minX,minZ).
  const box = side === 'north' ? [b.minX, b.minZ - depthM, b.maxX, b.minZ]
    : side === 'south' ? [b.minX, b.maxZ, b.maxX, b.maxZ + depthM]
    : side === 'east' ? [b.maxX, b.minZ, b.maxX + depthM, b.maxZ]
    : [b.minX - depthM, b.minZ, b.minX, b.maxZ];
  const [x0, z0, x1, z1] = box as [number, number, number, number];
  const zone: ExtensionZone = { id: `ext-${side}`, side, depthM: Math.round(depthM), polygon: [x0, z1, x1, z1, x1, z0, x0, z0], fictional: true };
  const after = { ...state, extensionZones: [...state.extensionZones, zone] };
  return ok({ state: recordDecision(env, state, after, `Added fictional ${side} extension`, null, 0), infrastructureId: null, cost: 0 });
}

export function removeExtensionZone(env: GameEnvironment, state: GameState, id: string): Result<ActionOutcome> {
  const zone = state.extensionZones.find((z) => z.id === id);
  if (!zone) return fail(engineError('NOT_FOUND', `No extension zone ${id}.`, { field: 'id' }));
  if (state.infrastructure.some((i) => i.placement.zoneId === id)) return fail(engineError('INVALID_OPERATION', 'Remove the infrastructure in this extension first.'));
  const after = { ...state, extensionZones: state.extensionZones.filter((z) => z.id !== id) };
  return ok({ state: recordDecision(env, state, after, `Removed fictional ${zone.side} extension`, null, 0), infrastructureId: null, cost: 0 });
}
