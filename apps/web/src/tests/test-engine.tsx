/**
 * Test helpers: a real CivisEngine over the real bundled Lahore data (no mocks), in-memory saves
 * and a fixed clock, wrapped in the same provider the app uses.
 */
import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { CivisEngine, createMemoryStorage, createStaticRegionSource, type DatasetManifest, type EngineOptions, type RegionFile, type Result } from '@civis/engine';
import { EngineProvider } from '../engine-adapter/engine-context.tsx';

const manifestModule = import.meta.glob<DatasetManifest>('../../../../data/lahore/manifest.json', { eager: true, import: 'default' });
const regionModules = import.meta.glob<RegionFile>('../../../../data/lahore/regions/*.json', { eager: true, import: 'default' });

export const TEST_MANIFEST: DatasetManifest = Object.values(manifestModule)[0] as DatasetManifest;
export const TEST_REGIONS: Record<string, RegionFile> = Object.fromEntries(Object.values(regionModules).map((r) => [r.regionId, r]));

export function createTestEngine(options: Partial<EngineOptions> = {}) {
  const storage = createMemoryStorage();
  let t = Date.UTC(2026, 11, 26, 12, 0, 0);
  const engine = new CivisEngine({
    regionSource: createStaticRegionSource(TEST_MANIFEST, TEST_REGIONS),
    storage,
    clock: () => (t += 1000),
    regionCacheSize: 3,
    ...options,
  });
  return { engine, storage };
}

export function renderWithEngine(ui: ReactNode, engine: CivisEngine = createTestEngine().engine) {
  return { engine, ...render(<EngineProvider engine={engine}>{ui}</EngineProvider>) };
}

export function expectOk<T>(r: Result<T>, what = 'engine call'): T {
  if (!r.ok) throw new Error(`${what} failed: ${r.errors.map((e) => `${e.code} ${e.message}`).join('; ')}`);
  return r.value;
}
