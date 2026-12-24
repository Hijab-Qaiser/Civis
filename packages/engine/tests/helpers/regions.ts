import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRegionContext,
  bundledSites,
  type DatasetManifest,
  type PlacedInfrastructure,
  type RegionContext,
  type RegionFile,
  type RegionSites,
  type ResolvedPlacement,
} from '../../src/index.ts';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const DATA_DIR = path.join(REPO_ROOT, 'data/lahore');
export const REGION_IDS = ['gulberg-liberty', 'lakshmi-chowk', 'kalma-chowk'] as const;
export type RegionId = (typeof REGION_IDS)[number];

let manifest: DatasetManifest | null = null;
const regions = new Map<string, RegionFile>();
const contexts = new Map<string, RegionContext>();

export function loadManifest(): DatasetManifest {
  manifest ??= JSON.parse(readFileSync(path.join(DATA_DIR, 'manifest.json'), 'utf8')) as DatasetManifest;
  return manifest;
}

export function loadRegion(id: string): RegionFile {
  let r = regions.get(id);
  if (!r) {
    const entry = loadManifest().regions.find((e) => e.regionId === id);
    if (!entry) throw new Error(`unknown region ${id}`);
    r = JSON.parse(readFileSync(path.join(DATA_DIR, entry.file), 'utf8')) as RegionFile;
    regions.set(id, r);
  }
  return r;
}

/** Region contexts are immutable and expensive, so tests share one per region. */
export function loadContext(id: string): RegionContext {
  let c = contexts.get(id);
  if (!c) {
    c = buildRegionContext(loadManifest(), loadRegion(id));
    contexts.set(id, c);
  }
  return c;
}

export function sitesFor(id: string): RegionSites {
  const s = bundledSites().get(id);
  if (!s) throw new Error(`no sites for ${id}`);
  return s;
}

/** Minimal placed item built from a resolved placement (for collision/duplicate tests). */
export function placedFrom(id: string, definitionId: string, r: ResolvedPlacement, extra: Partial<PlacedInfrastructure> = {}): PlacedInfrastructure {
  return {
    id,
    definitionId,
    name: definitionId,
    category: 'environment',
    origin: 'catalog',
    blueprint: null,
    placement: r.placement,
    footprint: r.footprint,
    quantity: r.quantity,
    exclusiveGroup: null,
    upgrades: [],
    builtTurn: 0,
    totalInvested: r.constructionCost,
    assetId: definitionId,
    ...extra,
  };
}

export function ringCentre(ring: readonly number[]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    x += ring[i * 2] as number;
    z += ring[i * 2 + 1] as number;
  }
  return { x: x / n, z: z / n };
}
