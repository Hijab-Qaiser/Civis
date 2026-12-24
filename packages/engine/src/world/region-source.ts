/**
 * Where region data comes from. The engine never assumes a browser or Node: callers inject a
 * RegionSource. Browsers use createFetchRegionSource (lazy, one region at a time); bundlers or
 * tests can use createStaticRegionSource with pre-imported JSON.
 */
import type { DatasetManifest, ManifestRegion, RegionFile } from '../types/region.ts';

export interface RegionSource {
  loadManifest(): Promise<DatasetManifest>;
  loadRegionFile(entry: ManifestRegion): Promise<RegionFile>;
}

/** Minimal fetch signature so the engine does not depend on DOM typings. */
export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/**
 * Load `manifest.json` and region files over HTTP. `baseUrl` is the URL of the directory that
 * contains manifest.json (e.g. "/data/lahore/").
 */
export function createFetchRegionSource(baseUrl: string, fetchFn?: FetchLike): RegionSource {
  const f = fetchFn ?? (globalThis as { fetch?: FetchLike }).fetch;
  if (!f) throw new Error('No fetch implementation available; pass one to createFetchRegionSource');
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const get = async (url: string): Promise<unknown> => {
    const res = await f(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  };
  return {
    loadManifest: async () => (await get(`${base}manifest.json`)) as DatasetManifest,
    loadRegionFile: async (entry) => (await get(`${base}${entry.file}`)) as RegionFile,
  };
}

/** Serve already-loaded data (bundled JSON imports, tests). */
export function createStaticRegionSource(manifest: DatasetManifest, regions: Readonly<Record<string, RegionFile>>): RegionSource {
  return {
    loadManifest: async () => manifest,
    loadRegionFile: async (entry) => {
      const r = regions[entry.regionId];
      if (!r) throw new Error(`Region ${entry.regionId} is not bundled`);
      return r;
    },
  };
}
