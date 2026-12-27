/**
 * Region, geography, catalog, sandbox and change-set parts of the public engine API.
 */
import { describe, expect, it } from 'vitest';
import { codesOf, createTestEngine, expectOk, findSitePosition } from '../helpers/engine.ts';
import { loadManifest } from '../helpers/regions.ts';

describe('regions and geography', () => {
  it('lists bundled regions with provenance and loads them lazily', async () => {
    const { engine } = createTestEngine({ regionCacheSize: 1 });
    expectOk(await engine.loadManifest());
    const regions = expectOk(engine.getAvailableRegions());
    expect(regions.map((r) => r.regionId).sort()).toEqual(['gulberg-liberty', 'kalma-chowk', 'lakshmi-chowk']);
    expect(regions.every((r) => !r.loaded)).toBe(true);
    for (const r of regions) {
      expect(r.knownGaps.length).toBeGreaterThan(0);
      expect(r.stats.buildings).toBeGreaterThan(0);
    }
    expectOk(await engine.loadRegion('kalma-chowk'));
    expectOk(await engine.loadRegion('gulberg-liberty'));
    const loaded = expectOk(engine.getAvailableRegions()).filter((r) => r.loaded).map((r) => r.regionId);
    expect(loaded).toEqual(['gulberg-liberty']);
    expect(codesOf(await engine.loadRegion('nowhere'))).toEqual(['UNKNOWN_REGION']);
  });

  it('returns metadata, attribution and render data', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'lakshmi-chowk' }));
    const meta = expectOk(engine.getRegionMetadata());
    expect(meta.entry.regionId).toBe('lakshmi-chowk');
    expect(meta.knownGaps.length).toBeGreaterThan(0);
    const att = expectOk(engine.getMapAttribution());
    expect(att.text).toMatch(/OpenStreetMap contributors/);
    expect(att.license).toMatch(/ODbL/);
    expect(att.datasetVersion).toBe(loadManifest().datasetVersion);
    const geo = expectOk(engine.getRegionGeometry());
    expect(geo.coordinateSystem.units).toBe('metres');
    expect(geo.camera.northDirection).toBe('negative-z');
    expect(geo.zones.every((z) => z.fictional)).toBe(true);
    expect(geo.floodHotspots.every((h) => h.provenance === 'simulated')).toBe(true);
    expect(geo.region.buildings.length).toBe(meta.stats.buildings);
  });

  it('converts coordinates both ways to centimetre precision', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.loadRegion('gulberg-liberty'));
    const meta = expectOk(engine.getRegionMetadata('gulberg-liberty'));
    const b = meta.entry.lonLatBounds;
    const lonLat = [(b.west + b.east) / 2, (b.south + b.north) / 2] as const;
    const local = expectOk(engine.toLocalCoordinates(lonLat, 'gulberg-liberty'));
    const back = expectOk(engine.toGeographicCoordinates(local, 'gulberg-liberty'));
    expect(back[0]).toBeCloseTo(lonLat[0], 7);
    expect(back[1]).toBeCloseTo(lonLat[1], 7);
    // North is −Z, east is +X.
    const north = expectOk(engine.toLocalCoordinates([lonLat[0], lonLat[1] + 0.001], 'gulberg-liberty'));
    expect(north.z).toBeLessThan(local.z);
    const east = expectOk(engine.toLocalCoordinates([lonLat[0] + 0.001, lonLat[1]], 'gulberg-liberty'));
    expect(east.x).toBeGreaterThan(local.x);
    expect(codesOf(engine.toLocalCoordinates([Number.NaN, 0], 'gulberg-liberty'))).toEqual(['INVALID_INPUT']);
  });

  it('queries mapped features by bounds and kind', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty' }));
    const all = expectOk(engine.queryFeatures({ minX: -100, minZ: -100, maxX: 100, maxZ: 100 }));
    expect(all.length).toBeGreaterThan(0);
    const buildings = expectOk(engine.queryFeatures({ minX: -100, minZ: -100, maxX: 100, maxZ: 100 }, ['building']));
    expect(buildings.every((f) => f.kind === 'building')).toBe(true);
    expect(buildings.length).toBeLessThanOrEqual(all.length);
    expect(expectOk(engine.queryFeatures({ minX: 1e6, minZ: 1e6, maxX: 1e6 + 1, maxZ: 1e6 + 1 }))).toEqual([]);
    expect(codesOf(engine.queryFeatures({ minX: 10, minZ: 0, maxX: 0, maxZ: 10 }))).toEqual(['INVALID_INPUT']);
  });
});

describe('catalog and scenarios', () => {
  it('lists the scenarios with their hypothetical assumptions', () => {
    const { engine } = createTestEngine();
    const scenarios = engine.getAvailableScenarios();
    expect(scenarios.map((s) => s.id)).toEqual(['clean-air', 'floodproof', 'gridlock']);
    for (const s of scenarios) expect(s.assumptionNotes.join(' ')).toMatch(/hypothetical/i);
  });

  it('previews every objective per difficulty before a game starts, matching in-game progress labels', async () => {
    const { engine } = createTestEngine();
    const scenarios = engine.getAvailableScenarios();
    const gridlock = scenarios.find((s) => s.id === 'gridlock')!;
    expect(gridlock.incomePerTurn).toBe(500);
    expect(gridlock.workshopEnabled).toBe(true);
    expect(gridlock.objectives.length).toBeGreaterThan(0);
    const mobility = gridlock.objectives.find((o) => o.byDifficulty.standard.type === 'metric-at-least')!;
    expect(mobility.required).toBe(true);
    expect(mobility.byDifficulty.beginner.target).toBe(60);
    expect(mobility.byDifficulty.standard.target).toBe(65);
    expect(mobility.byDifficulty.expert.target).toBe(68);
    expect(mobility.byDifficulty.expert.label).toBe('Mobility ≥ 68');
    const spending = gridlock.objectives.find((o) => o.byDifficulty.standard.type === 'max-expenditure')!;
    expect(spending.byDifficulty.standard).toMatchObject({ target: 10000, unit: 'PC', label: 'Spending ≤ 10000 PC' });

    // The preview is not a second rule set: labels, targets and units equal the in-game evaluation.
    for (const s of scenarios) {
      for (const difficulty of ['beginner', 'standard', 'expert'] as const) {
        expectOk(await engine.createGame({ mode: 'scenario', scenarioId: s.id, difficulty }));
        const progress = expectOk(engine.getObjectiveProgress());
        expect(progress.map((p) => p.id)).toEqual(s.objectives.map((o) => o.id));
        const strip = (c: { type: string; target: number; unit: string; label: string; children: readonly unknown[] }): unknown => ({
          type: c.type, target: c.target, unit: c.unit, label: c.label,
          children: (c.children as typeof c[]).map(strip),
        });
        for (const [i, p] of progress.entries()) {
          const preview = s.objectives[i]!;
          expect(preview.title).toBe(p.title);
          expect(preview.required).toBe(p.required);
          expect(strip(preview.byDifficulty[difficulty])).toEqual(strip(p.condition));
        }
      }
    }
  });

  it('returns scenario previews that cannot alter the engine', () => {
    const { engine } = createTestEngine();
    const first = engine.getAvailableScenarios();
    (first[0]!.objectives as unknown[]).length = 0;
    expect(engine.getAvailableScenarios()[0]!.objectives.length).toBeGreaterThan(0);
  });

  it('reports where each item can go in the current region', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'clean-air' }));
    const catalog = engine.getInfrastructureCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(20);
    for (const c of catalog) {
      expect(c.availableInScenario).toBe(true);
      if (c.eligibleTargets === 0) expect(c.unavailableReason).toMatch(/No eligible location/);
      else expect(c.unavailableReason).toBeNull();
    }
    expect(catalog.find((c) => c.definition.id === 'pocket-park')!.eligibleTargets).toBeGreaterThan(0);
  });
});

describe('sandbox', () => {
  it('adds fictional extension zones beside the map and builds there without road access', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk', unlimitedBudget: true }));
    expect(codesOf(engine.addExtensionZone({ side: 'north', depthM: 10 }))).toEqual(['INVALID_INPUT']);
    const added = expectOk(engine.addExtensionZone({ side: 'east', depthM: 150 }));
    const zone = added.state.extensionZones[0]!;
    expect(zone).toMatchObject({ id: 'ext-east', side: 'east', fictional: true });
    expect(codesOf(engine.addExtensionZone({ side: 'east', depthM: 100 }))).toEqual(['ALREADY_APPLIED']);
    const xs = zone.polygon.filter((_, i) => i % 2 === 0);
    const zs = zone.polygon.filter((_, i) => i % 2 === 1);
    const pos = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
    const placed = expectOk(engine.placeInfrastructure({ definitionId: 'community-centre', position: pos }));
    expect(expectOk(engine.validatePlacement({ definitionId: 'pocket-park', position: { x: pos.x, z: pos.z + 60 } })).inExtensionZone).toBe(true);
    expect(codesOf(engine.removeExtensionZone('ext-east'))).toEqual(['INVALID_OPERATION']);
    expectOk(engine.removeInfrastructure(placed.infrastructureId!));
    expectOk(engine.removeExtensionZone('ext-east'));
  });

  it('extension zones are refused in scenarios', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock' }));
    expect(codesOf(engine.addExtensionZone({ side: 'west', depthM: 100 }))).toEqual(['INVALID_OPERATION']);
  });

  it('reset restores the mapped baseline but keeps blueprints, and can be undone', async () => {
    const { engine } = createTestEngine();
    const start = expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty', startingBudget: 8000 }));
    const baseline = expectOk(engine.calculateMetrics()).metrics;
    expectOk(engine.createBlueprint({ name: 'Pavilion', baseId: 'base-park-pavilion', components: [{ componentId: 'mat-concrete', count: 1 }] }));
    expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'pocket-park' })!));
    expectOk(engine.addExtensionZone({ side: 'south', depthM: 100 }));
    expectOk(engine.advanceTurn());
    const before = expectOk(engine.getGameState());
    const reset = expectOk(engine.resetCity());
    expect(reset.state.infrastructure).toEqual([]);
    expect(reset.state.extensionZones).toEqual([]);
    expect(reset.state.turn).toBe(0);
    expect(reset.state.budget.balance).toBe(start.budget.balance);
    expect(reset.state.blueprints.map((b) => b.name)).toEqual(['Pavilion']);
    expect(reset.metrics).toEqual(baseline);
    expect(expectOk(engine.undo()).state).toBe(before);
  });

  it('runs without a turn limit', async () => {
    const { engine } = createTestEngine();
    const s = expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'lakshmi-chowk' }));
    expect(s.maxTurns).toBeNull();
    for (let i = 0; i < 30; i++) expectOk(engine.advanceTurn());
    expect(expectOk(engine.getGameState()).status).toBe('active');
    expect(expectOk(engine.getObjectiveProgress())).toEqual([]);
  });
});

describe('change set', () => {
  it('separates retrofitted mapped features from new fictional assets', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'gulberg-liberty' }));
    expect(expectOk(engine.getChangeSet())).toEqual({ modifiedFeatures: [], newAssets: [], changedCells: [] });
    const park = expectOk(engine.placeInfrastructure(findSitePosition(engine, { definitionId: 'pocket-park' })!));
    const road = expectOk(engine.getRegionGeometry()).region.roads.find((r) => engine.validatePlacement({ definitionId: 'street-trees', targetFeatureId: r.id }).ok)!;
    const trees = expectOk(engine.retrofitInfrastructure({ definitionId: 'street-trees', targetFeatureId: road.id }));
    const cs = expectOk(engine.getChangeSet());
    expect(cs.modifiedFeatures).toEqual([{ featureId: road.id, kind: 'road', infrastructureIds: [trees.infrastructureId] }]);
    const parkAsset = cs.newAssets.find((a) => a.id === park.infrastructureId)!;
    expect(parkAsset).toMatchObject({ origin: 'catalog', mode: 'site', fictionalLocation: true });
    expect(parkAsset.footprint!.length).toBeGreaterThanOrEqual(8);
    const treeAsset = cs.newAssets.find((a) => a.id === trees.infrastructureId)!;
    expect(treeAsset.fictionalLocation).toBe(false);
    expect(treeAsset.line).toEqual(road.polyline);
    expect(cs.changedCells.length).toBeGreaterThan(0);
  });
});
