/**
 * Runs the frontend integration example and checks the bundled render-data sample still
 * matches the live contract.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runFrontendFlow } from '../../examples/frontend-flow.ts';
import { createTestEngine, expectOk } from '../helpers/engine.ts';
import { DATA_DIR } from '../helpers/regions.ts';

describe('frontend integration example', () => {
  it('runs end to end through the public API', async () => {
    const { engine } = createTestEngine();
    const log = await runFrontendFlow(engine);
    const steps = log.map((s) => s.step);
    expect(steps).toEqual(['regions', 'attribution', 'scenarios', 'scene', 'budget', 'metrics', 'objectives', 'catalog', 'preview', 'invalid preview', 'built', 'retrofit', 'blueprint', 'change set', 'turn', 'history', 'save', 'report']);
    expect(log.find((s) => s.step === 'attribution')!.detail).toMatch(/OpenStreetMap contributors/);
    expect(log.find((s) => s.step === 'invalid preview')!.detail).not.toBe('valid');
    for (const s of log) console.log(`[flow] ${s.step}: ${s.detail}`);
  });
});

describe('render-data sample', () => {
  const sample = JSON.parse(readFileSync(path.join(DATA_DIR, 'samples/kalma-chowk.render-sample.json'), 'utf8')) as Record<string, any>;

  it('has the same shape as live render data', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock' }));
    const live = expectOk(engine.getRegionGeometry()) as unknown as Record<string, any>;
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(sample.renderData)).toEqual(keys(live));
    expect(keys(sample.renderData.region)).toEqual(keys(live.region));
    for (const layer of ['buildings', 'roads', 'pois'] as const) {
      expect(sample.renderData.region[layer].length, layer).toBeGreaterThan(0);
      expect(keys(sample.renderData.region[layer][0])).toEqual(keys(live.region[layer].find((f: { id: string }) => f.id === sample.renderData.region[layer][0].id)));
    }
    expect(sample.renderData.attribution).toEqual(live.attribution);
    expect(sample.datasetVersion).toBe(live.region.datasetVersion);
  });

  it('is labelled as an ODbL extract with a crop window', () => {
    expect(sample.license).toMatch(/ODbL/);
    expect(sample.attribution).toMatch(/OpenStreetMap contributors/);
    expect(sample.cropWindow.maxX - sample.cropWindow.minX).toBeLessThanOrEqual(400);
  });
});
