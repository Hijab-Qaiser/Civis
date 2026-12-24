/**
 * Integration example for frontend developers: one complete, framework-free pass through the
 * public API, in the order a UI would call it. It uses no DOM, React or Three.js; a real UI
 * would call the same methods from event handlers and render the returned data.
 *
 * In the browser, create the engine like this (files served from /data/lahore/):
 *
 *   const engine = new CivisEngine({
 *     regionSource: createFetchRegionSource('/data/lahore/'),
 *     storage: createLocalStorageAdapter(window.localStorage),
 *   });
 *
 * This file is executed by packages/engine/tests/integration/frontend-flow.test.ts, so it
 * stays in step with the API.
 */
import type { CivisEngine, PlacementRequestInput, Result } from '../src/index.ts';

export interface FlowStep {
  readonly step: string;
  readonly detail: string;
}

function must<T>(r: Result<T>, step: string): T {
  if (!r.ok) throw new Error(`${step}: ${r.errors.map((e) => `${e.code} ${e.message}`).join('; ')}`);
  return r.value;
}

/** Runs the Gridlock scenario for one turn and returns a readable log of what happened. */
export async function runFrontendFlow(engine: CivisEngine): Promise<FlowStep[]> {
  const log: FlowStep[] = [];
  const note = (step: string, detail: string) => log.push({ step, detail });

  // 1. Menu: regions, attribution and scenarios.
  must(await engine.loadManifest(), 'loadManifest');
  const regions = must(engine.getAvailableRegions(), 'getAvailableRegions');
  note('regions', regions.map((r) => `${r.regionId} (${r.stats.buildings} mapped buildings)`).join(', '));
  const attribution = must(engine.getMapAttribution(), 'getMapAttribution');
  note('attribution', `${attribution.text} — ${attribution.url} (${attribution.license})`);
  const scenarios = engine.getAvailableScenarios();
  note('scenarios', scenarios.map((s) => s.name).join(', '));

  // 2. Start a game and fetch everything needed to build the 3D scene once.
  const state = must(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock', difficulty: 'standard' }), 'createGame');
  const scene = must(engine.getRegionGeometry(), 'getRegionGeometry');
  note('scene', `${scene.region.buildings.length} buildings, ${scene.region.roads.length} roads, ${scene.zones.length} fictional zones, ${scene.proposedRoads.length} proposed links, ${scene.floodHotspots.length} simulated hotspots; camera distance ${scene.camera.suggestedDistanceM} m`);
  note('budget', `${state.budget.balance} PC, ${state.maxTurns} turns`);

  // 3. HUD: metrics and objectives.
  const metrics = must(engine.calculateMetrics(), 'calculateMetrics');
  note('metrics', Object.entries(metrics.metrics).map(([k, v]) => `${k} ${v}`).join(', '));
  note('objectives', must(engine.getObjectiveProgress(), 'getObjectiveProgress').map((o) => `${o.title}: ${o.condition.current}/${o.condition.target}`).join('; '));

  // 4. Build menu: catalog with availability, then a placement preview while the user drags.
  const catalog = engine.getInfrastructureCatalog();
  note('catalog', `${catalog.filter((c) => c.availableInScenario && c.eligibleTargets > 0).length} of ${catalog.length} items can be placed here`);
  const zone = must(engine.getEditableZones(), 'getEditableZones').zones.find((z) => z.kinds.includes('large'));
  if (!zone) throw new Error('no large zone');
  let request: PlacementRequestInput | null = null;
  // A UI would preview under the cursor; here we scan the zone for a valid spot next to a road.
  const xs = zone.polygon.filter((_, i) => i % 2 === 0);
  const zs = zone.polygon.filter((_, i) => i % 2 === 1);
  search: for (const rotationDeg of [0, 90]) {
    for (let x = Math.min(...xs) + 2; x <= Math.max(...xs) - 2; x += 4) {
      for (let z = Math.min(...zs) + 2; z <= Math.max(...zs) - 2; z += 4) {
        const candidate = { definitionId: 'pocket-park', position: { x, z }, rotationDeg };
        if (engine.validatePlacement(candidate).ok) {
          request = candidate;
          break search;
        }
      }
    }
  }
  if (!request) throw new Error('no valid spot');
  const preview = must(engine.validatePlacement(request), 'validatePlacement');
  note('preview', `pocket park costs ${preview.constructionCost} PC (+${preview.maintenancePerTurn}/turn), affordable ${preview.affordable}, predicted ${JSON.stringify(preview.predictedMetricChange)}`);
  const invalid = engine.validatePlacement({ definitionId: 'pocket-park', position: { x: 0, z: 0 } });
  note('invalid preview', invalid.ok ? 'valid' : invalid.errors.map((e) => e.code).join(', '));

  // 5. Build, retrofit and design.
  const built = must(engine.placeInfrastructure(request), 'placeInfrastructure');
  note('built', `${built.infrastructureId} for ${built.cost} PC; balance ${built.state.budget.balance}`);
  const road = scene.region.roads.find((r) => engine.validatePlacement({ definitionId: 'bus-lane', targetFeatureId: r.id }).ok);
  if (road) {
    const lane = must(engine.retrofitInfrastructure({ definitionId: 'bus-lane', targetFeatureId: road.id }), 'retrofitInfrastructure');
    note('retrofit', `bus lane on ${road.name ?? road.id} (${Math.round(road.lengthM)} m) for ${lane.cost} PC`);
  }
  const { blueprint } = must(engine.createBlueprint({ name: 'Solar shelter hub', baseId: 'base-park-pavilion', components: [{ componentId: 'mat-low-carbon-brick', count: 1 }, { componentId: 'roof-solar-ready', count: 1 }, { componentId: 'energy-solar', count: 1 }] }), 'createBlueprint');
  const stats = engine.calculateBlueprintStats(blueprint);
  note('blueprint', `${blueprint.name} v${blueprint.version}: ${stats.constructionCost} PC, sustainability ${stats.sustainabilityScore}, performance ${stats.performanceScore}`);

  // 6. Render updates: only what changed.
  const changes = must(engine.getChangeSet(), 'getChangeSet');
  note('change set', `${changes.newAssets.length} new assets, ${changes.modifiedFeatures.length} retrofitted features, ${changes.changedCells.length} changed cells`);

  // 7. End the turn, undo it, redo it.
  const turn = must(engine.advanceTurn(), 'advanceTurn');
  note('turn', `turn ${turn.report.turn}: income ${turn.report.income}, maintenance ${turn.report.maintenancePaid}, events ${turn.report.events.map((e) => e.label).join(', ') || 'none'}, status ${turn.report.status}`);
  must(engine.undo(), 'undo');
  must(engine.redo(), 'redo');
  note('history', JSON.stringify(engine.getHistoryStatus()));

  // 8. Save, report and share card.
  const saved = engine.saveGame('manual', 'Example save');
  note('save', saved.ok ? `${saved.value.bytes} characters` : saved.errors.map((e) => e.code).join(', '));
  const report = must(engine.generateCityReport(), 'generateCityReport');
  note('report', `score ${report.score.total}/100; ${report.shareCard.title}`);
  return log;
}
