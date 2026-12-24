/**
 * Structural validation of untrusted game-state JSON (saves, imports). Rejects anything that is
 * not exactly the shape the engine produces, so corrupted or tampered saves fail cleanly
 * instead of crashing later.
 */
import { engineError, fail, ok, type Result } from '../core/errors.ts';
import { GAME_STATE_VERSION, METRIC_IDS, type GameState } from '../types/game.ts';

type Obj = Record<string, unknown>;

class Invalid extends Error {}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function expect(cond: boolean, path: string, what: string): asserts cond {
  if (!cond) throw new Invalid(`${path}: expected ${what}`);
}
const num = (v: unknown, path: string, min = -Infinity, max = Infinity) => expect(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max, path, `a number in [${min}, ${max}]`);
const int = (v: unknown, path: string, min = 0) => expect(Number.isInteger(v) && (v as number) >= min, path, `an integer ≥ ${min}`);
const str = (v: unknown, path: string, max = 500) => expect(typeof v === 'string' && v.length <= max, path, `a string (≤ ${max} chars)`);
const strOrNull = (v: unknown, path: string) => (v === null ? undefined : str(v, path));
const bool = (v: unknown, path: string) => expect(typeof v === 'boolean', path, 'a boolean');
const oneOf = (v: unknown, path: string, values: readonly string[]) => expect(typeof v === 'string' && values.includes(v), path, `one of ${values.join('|')}`);
const arr = (v: unknown, path: string, max: number): unknown[] => {
  expect(Array.isArray(v) && v.length <= max, path, `an array (≤ ${max} items)`);
  return v as unknown[];
};
const flat = (v: unknown, path: string, minVertices: number) => {
  const a = arr(v, path, 20000);
  expect(a.length % 2 === 0 && a.length >= minVertices * 2 && a.every((n) => typeof n === 'number' && Number.isFinite(n)), path, 'a flat coordinate array');
};
const point = (v: unknown, path: string) => {
  expect(isObj(v), path, 'a point');
  num(v['x'], `${path}.x`);
  num(v['z'], `${path}.z`);
};

const MODES = ['site', 'roadside', 'road-retrofit', 'building-retrofit', 'facility-retrofit', 'proposed-road'] as const;
const CATEGORIES = ['transportation', 'environment', 'renewable-energy', 'water-management', 'accessibility', 'public-facilities'] as const;
const TX_KINDS = ['construction', 'upgrade', 'relocation', 'demolition', 'refund', 'maintenance', 'income', 'event'] as const;

function checkComponents(v: unknown, path: string) {
  arr(v, path, 64).forEach((c, i) => {
    expect(isObj(c), `${path}[${i}]`, 'a component ref');
    str(c['componentId'], `${path}[${i}].componentId`, 100);
    int(c['count'], `${path}[${i}].count`, 1);
  });
}

function checkMetrics(v: unknown, path: string) {
  expect(isObj(v), path, 'metrics');
  for (const m of METRIC_IDS) num(v[m], `${path}.${m}`, 0, 100);
}

function checkState(s: unknown): asserts s is GameState {
  expect(isObj(s), 'state', 'an object');
  expect(s['stateVersion'] === GAME_STATE_VERSION, 'state.stateVersion', `${GAME_STATE_VERSION}`);
  oneOf(s['mode'], 'state.mode', ['scenario', 'sandbox']);
  strOrNull(s['scenarioId'], 'state.scenarioId');
  expect(s['mode'] === 'sandbox' || typeof s['scenarioId'] === 'string', 'state.scenarioId', 'a scenario id in scenario mode');
  oneOf(s['difficulty'], 'state.difficulty', ['beginner', 'standard', 'expert']);
  str(s['regionId'], 'state.regionId', 100);
  str(s['datasetVersion'], 'state.datasetVersion', 100);
  int(s['seed'], 'state.seed');
  int(s['rngState'], 'state.rngState');
  int(s['turn'], 'state.turn');
  expect(s['maxTurns'] === null || (Number.isInteger(s['maxTurns']) && (s['maxTurns'] as number) >= 1), 'state.maxTurns', 'null or a positive integer');
  oneOf(s['status'], 'state.status', ['active', 'completed', 'failed']);
  int(s['maintenanceDeficit'], 'state.maintenanceDeficit');

  const b = s['budget'];
  expect(isObj(b), 'state.budget', 'an object');
  num(b['balance'], 'state.budget.balance', 0);
  bool(b['unlimited'], 'state.budget.unlimited');
  for (const k of ['spentConstruction', 'spentMaintenance', 'refunds', 'income', 'eventCosts', 'unpaidMaintenance']) num(b[k], `state.budget.${k}`, 0);

  const ids = new Set<string>();
  arr(s['infrastructure'], 'state.infrastructure', 2000).forEach((it, i) => {
    const p = `state.infrastructure[${i}]`;
    expect(isObj(it), p, 'an object');
    str(it['id'], `${p}.id`, 100);
    expect(!ids.has(it['id'] as string), `${p}.id`, 'a unique id');
    ids.add(it['id'] as string);
    str(it['definitionId'], `${p}.definitionId`, 200);
    str(it['name'], `${p}.name`, 200);
    oneOf(it['category'], `${p}.category`, CATEGORIES);
    oneOf(it['origin'], `${p}.origin`, ['catalog', 'blueprint']);
    const pl = it['placement'];
    expect(isObj(pl), `${p}.placement`, 'an object');
    oneOf(pl['mode'], `${p}.placement.mode`, MODES);
    if (pl['position'] !== null) point(pl['position'], `${p}.placement.position`);
    num(pl['rotationDeg'], `${p}.placement.rotationDeg`, 0, 360);
    strOrNull(pl['targetFeatureId'], `${p}.placement.targetFeatureId`);
    strOrNull(pl['proposedRoadId'], `${p}.placement.proposedRoadId`);
    strOrNull(pl['zoneId'], `${p}.placement.zoneId`);
    if (it['footprint'] !== null) flat(it['footprint'], `${p}.footprint`, 3);
    num(it['quantity'], `${p}.quantity`, 0);
    strOrNull(it['exclusiveGroup'], `${p}.exclusiveGroup`);
    arr(it['upgrades'], `${p}.upgrades`, 20).forEach((u, j) => str(u, `${p}.upgrades[${j}]`, 100));
    int(it['builtTurn'], `${p}.builtTurn`);
    num(it['totalInvested'], `${p}.totalInvested`, 0);
    str(it['assetId'], `${p}.assetId`, 200);
    if (it['origin'] === 'blueprint') {
      const bp = it['blueprint'];
      expect(isObj(bp), `${p}.blueprint`, 'a blueprint snapshot');
      str(bp['blueprintId'], `${p}.blueprint.blueprintId`, 100);
      int(bp['version'], `${p}.blueprint.version`, 1);
      str(bp['name'], `${p}.blueprint.name`, 100);
      str(bp['baseId'], `${p}.blueprint.baseId`, 100);
      checkComponents(bp['components'], `${p}.blueprint.components`);
      const st = bp['stats'];
      expect(isObj(st), `${p}.blueprint.stats`, 'stats');
      for (const k of ['constructionCost', 'maintenanceCost', 'capacity', 'sustainabilityScore', 'accessibilityScore', 'performanceScore']) num(st[k], `${p}.blueprint.stats.${k}`, 0);
      arr(st['effects'], `${p}.blueprint.stats.effects`, 100).forEach((e, j) => {
        expect(isObj(e), `${p}.blueprint.stats.effects[${j}]`, 'an effect');
        str(e['factor'], `${p}.blueprint.stats.effects[${j}].factor`, 50);
        num(e['amount'], `${p}.blueprint.stats.effects[${j}].amount`);
      });
      const fp = st['footprint'];
      expect(isObj(fp), `${p}.blueprint.stats.footprint`, 'a footprint');
      num(fp['width'], `${p}.blueprint.stats.footprint.width`, 0);
      num(fp['depth'], `${p}.blueprint.stats.footprint.depth`, 0);
    } else {
      expect(it['blueprint'] === null, `${p}.blueprint`, 'null for catalog items');
    }
  });

  const bpIds = new Set<string>();
  arr(s['blueprints'], 'state.blueprints', 200).forEach((bp, i) => {
    const p = `state.blueprints[${i}]`;
    expect(isObj(bp), p, 'an object');
    str(bp['id'], `${p}.id`, 100);
    expect(!bpIds.has(bp['id'] as string), `${p}.id`, 'a unique id');
    bpIds.add(bp['id'] as string);
    str(bp['name'], `${p}.name`, 100);
    int(bp['version'], `${p}.version`, 1);
    str(bp['baseId'], `${p}.baseId`, 100);
    checkComponents(bp['components'], `${p}.components`);
    int(bp['createdTurn'], `${p}.createdTurn`);
    int(bp['updatedTurn'], `${p}.updatedTurn`);
  });

  arr(s['extensionZones'], 'state.extensionZones', 4).forEach((z, i) => {
    const p = `state.extensionZones[${i}]`;
    expect(isObj(z), p, 'an object');
    str(z['id'], `${p}.id`, 50);
    oneOf(z['side'], `${p}.side`, ['north', 'south', 'east', 'west']);
    num(z['depthM'], `${p}.depthM`, 0, 1000);
    flat(z['polygon'], `${p}.polygon`, 3);
    expect(z['fictional'] === true, `${p}.fictional`, 'true');
  });

  arr(s['transactions'], 'state.transactions', 5000).forEach((t, i) => {
    const p = `state.transactions[${i}]`;
    expect(isObj(t), p, 'an object');
    int(t['id'], `${p}.id`, 1);
    int(t['turn'], `${p}.turn`);
    oneOf(t['kind'], `${p}.kind`, TX_KINDS);
    num(t['amount'], `${p}.amount`);
    num(t['balanceAfter'], `${p}.balanceAfter`, 0);
    str(t['description'], `${p}.description`);
    strOrNull(t['refId'], `${p}.refId`);
  });

  arr(s['events'], 'state.events', 5000).forEach((e, i) => {
    const p = `state.events[${i}]`;
    expect(isObj(e), p, 'an object');
    int(e['turn'], `${p}.turn`);
    str(e['eventId'], `${p}.eventId`, 100);
    str(e['label'], `${p}.label`);
    str(e['description'], `${p}.description`);
    expect(e['provenance'] === 'simulated', `${p}.provenance`, '"simulated"');
    num(e['cost'], `${p}.cost`, 0);
    num(e['satisfactionPenalty'], `${p}.satisfactionPenalty`);
  });

  arr(s['modifiers'], 'state.modifiers', 200).forEach((m, i) => {
    const p = `state.modifiers[${i}]`;
    expect(isObj(m), p, 'an object');
    str(m['id'], `${p}.id`, 100);
    int(m['untilTurn'], `${p}.untilTurn`);
    num(m['backgroundPollutionDelta'], `${p}.backgroundPollutionDelta`, -100, 100);
    num(m['demandMultiplier'], `${p}.demandMultiplier`, 0, 10);
    num(m['stormMultiplier'], `${p}.stormMultiplier`, 0, 10);
    num(m['satisfactionDelta'], `${p}.satisfactionDelta`, -100, 100);
  });

  const hist = arr(s['history'], 'state.history', 10000);
  expect(hist.length >= 1, 'state.history', 'at least the starting snapshot');
  hist.forEach((h, i) => {
    const p = `state.history[${i}]`;
    expect(isObj(h), p, 'an object');
    int(h['turn'], `${p}.turn`);
    checkMetrics(h['metrics'], `${p}.metrics`);
    for (const k of ['balance', 'maintenancePerTurn', 'energyDemandMWh', 'renewableMWh', 'infrastructureCount']) num(h[k], `${p}.${k}`, 0);
  });

  arr(s['decisions'], 'state.decisions', 5000).forEach((d, i) => {
    const p = `state.decisions[${i}]`;
    expect(isObj(d), p, 'an object');
    int(d['turn'], `${p}.turn`);
    str(d['action'], `${p}.action`);
    strOrNull(d['infrastructureId'], `${p}.infrastructureId`);
    num(d['cost'], `${p}.cost`);
    expect(isObj(d['metricDeltas']), `${p}.metricDeltas`, 'an object');
  });

  const c = s['counters'];
  expect(isObj(c), 'state.counters', 'an object');
  int(c['infrastructure'], 'state.counters.infrastructure');
  int(c['blueprint'], 'state.counters.blueprint');
  int(c['transaction'], 'state.counters.transaction');
}

export function validateGameState(raw: unknown): Result<GameState> {
  try {
    checkState(raw);
    return ok(raw);
  } catch (e) {
    if (e instanceof Invalid) return fail(engineError('SAVE_INVALID', `Saved game is invalid — ${e.message}.`));
    throw e;
  }
}
