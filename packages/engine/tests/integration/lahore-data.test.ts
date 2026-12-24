/**
 * Integration checks for the bundled OpenStreetMap-derived Lahore dataset (data/lahore).
 * These run against the committed region files, not the raw extract.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createLocalProjection,
  distanceToFlat,
  distanceToMultiPolygon,
  fromUtm43N,
  segmentIntersection,
  toUtm43N,
  validateRegionFile,
  type DatasetManifest,
  type LonLat,
  type RegionFile,
  type RoadFeature,
} from '../../src/index.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const DATA = path.join(ROOT, 'data/lahore');
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

const manifest = readJson<DatasetManifest>(path.join(DATA, 'manifest.json'));
const regions = new Map<string, RegionFile>(
  manifest.regions.map((r) => [r.regionId, readJson<RegionFile>(path.join(DATA, r.file))]),
);
const regionOf = (id: string): RegionFile => {
  const r = regions.get(id);
  if (!r) throw new Error(`missing region ${id}`);
  return r;
};

describe('dataset manifest', () => {
  it('declares ODbL licensing, OSM attribution and the pinned source', () => {
    expect(manifest.license.attribution).toBe('© OpenStreetMap contributors');
    expect(manifest.license.attributionUrl).toBe('https://www.openstreetmap.org/copyright');
    expect(manifest.license.name).toBe('Open Database License (ODbL) v1.0');
    expect(manifest.source.url).toBe('https://download.geofabrik.de/asia/pakistan-261221.osm.pbf');
    expect(manifest.source.md5).toMatch(/^[0-9a-f]{32}$/);
    expect(manifest.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.source.osmDataTimestamp).toMatch(/^2026-12-21T/);
    expect(manifest.crs.projected).toBe('EPSG:32643');
  });

  it('lists the three playable regions with matching file hashes and sizes', () => {
    expect(manifest.regions.map((r) => r.regionId).sort()).toEqual(['gulberg-liberty', 'kalma-chowk', 'lakshmi-chowk']);
    for (const r of manifest.regions) {
      const buf = readFileSync(path.join(DATA, r.file));
      expect(buf.length).toBe(r.bytes);
      expect(createHash('sha256').update(buf).digest('hex')).toBe(r.sha256);
      expect(regionOf(r.regionId).datasetVersion).toBe(manifest.datasetVersion);
    }
  });

  it('keeps every region within the provisional mobile budget (≤ 600 KB gzip, ≤ 80k vertices)', () => {
    for (const r of manifest.regions) {
      expect(r.gzipBytes).toBeLessThanOrEqual(600 * 1024);
      expect(r.stats.vertices).toBeLessThanOrEqual(80_000);
    }
  });
});

describe.each([...regions.keys()])('region %s', (regionId) => {
  const region = regionOf(regionId);

  it('passes structural validation (winding, bounds, topology, provenance)', () => {
    expect(validateRegionFile(region)).toEqual([]);
  });

  it('uses the documented local frame: metres, x east, z south, origin at region centre', () => {
    expect(region.crs.axes).toEqual({ x: 'east', y: 'up', z: 'south' });
    expect(region.crs.unit).toBe('metre');
    const proj = createLocalProjection(region.crs.originProjected);
    const centre = manifest.regions.find((r) => r.regionId === regionId)?.centerLonLat as LonLat;
    const c = proj.toLocal(centre);
    expect(Math.hypot(c.x, c.z)).toBeLessThan(1); // origin is the centre rounded to whole metres
    const [sw, , ne] = region.bounds.cornersLonLat as LonLat[];
    const swLocal = proj.toLocal(sw as LonLat);
    const neLocal = proj.toLocal(ne as LonLat);
    expect(swLocal.x).toBeCloseTo(region.bounds.local.minX, 0);
    expect(swLocal.z).toBeCloseTo(region.bounds.local.maxZ, 0); // south = +z
    expect(neLocal.x).toBeCloseTo(region.bounds.local.maxX, 0);
    expect(neLocal.z).toBeCloseTo(region.bounds.local.minZ, 0);
  });

  it('preserves source geometry: original OSM vertices lie on the converted features', () => {
    const { samples } = readJson<{ samples: { featureId: string; kind: 'building' | 'road'; lonLat: LonLat }[] }>(
      path.join(DATA, 'checks', `${regionId}.source-samples.json`),
    );
    expect(samples.length).toBeGreaterThan(10);
    const proj = createLocalProjection(region.crs.originProjected);
    const byId = new Map<string, unknown>([...region.buildings, ...region.roads].map((f) => [f.id, f]));
    let worst = 0;
    for (const s of samples) {
      const f = byId.get(s.featureId) as { polygons?: number[][][]; polyline?: number[] } | undefined;
      expect(f, s.featureId).toBeDefined();
      const p = proj.toLocal(s.lonLat);
      const d = f?.polygons
        ? Math.min(...f.polygons.flat().map((ring) => distanceToFlat(p.x, p.z, ring, true)))
        : distanceToFlat(p.x, p.z, f?.polyline ?? [], false);
      worst = Math.max(worst, d);
      // Simplification tolerance (0.3 m buildings, 0.5 m roads) plus centimetre rounding.
      expect(d, `${s.featureId} vertex ${s.lonLat.join(',')}`).toBeLessThanOrEqual(s.kind === 'building' ? 0.32 : 0.52);
    }
    expect(worst).toBeLessThan(0.52);
  });

  it('flags every estimated height and keeps tagged heights unflagged', () => {
    for (const b of region.buildings) {
      expect(b.flags.includes('heightEstimated')).toBe(b.heightSource === 'estimated');
    }
  });

  it('uses stable, unique OSM-derived feature ids', () => {
    const all = [...region.buildings, ...region.roads, ...region.greenAreas, ...region.waterAreas, ...region.landUse, ...region.waterways, ...region.railways, ...region.pois];
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    for (const f of all) expect(f.id).toMatch(/^osm:[nwr]\d+(:p\d+|:poi)?$/);
  });
});

describe('projection accuracy against PROJ (independent implementation)', () => {
  const ref = readJson<{ generator: string; points: { label: string; lonLat: LonLat; easting: number; northing: number }[] }>(
    path.join(ROOT, 'packages/engine/tests/fixtures/proj-reference.json'),
  );
  it(`matches ${ref.generator} to better than 1 mm, forward and inverse`, () => {
    expect(ref.points.length).toBeGreaterThanOrEqual(75);
    for (const p of ref.points) {
      const u = toUtm43N(p.lonLat);
      expect(Math.abs(u.easting - p.easting), p.label).toBeLessThan(0.001);
      expect(Math.abs(u.northing - p.northing), p.label).toBeLessThan(0.001);
      const back = fromUtm43N({ easting: p.easting, northing: p.northing });
      expect(Math.abs(back[0] - p.lonLat[0]), p.label).toBeLessThan(1e-8); // ~1 mm
      expect(Math.abs(back[1] - p.lonLat[1]), p.label).toBeLessThan(1e-8);
    }
  });
});

describe('geographic accuracy against independent Wikidata landmarks', () => {
  const checks = readJson<{ toleranceM: number; checks: { regionId: string; qid: string; label: string; featureId: string }[] }>(
    path.join(DATA, 'reference/landmark-checks.json'),
  );
  const wikidata = readJson<{ regions: Record<string, { qid: string; lonLat: LonLat }[]> }>(path.join(DATA, 'reference/wikidata-landmarks.json'));

  it.each(checks.checks)('$label ($qid) lies within tolerance of $featureId', (c) => {
    const region = regionOf(c.regionId);
    const item = wikidata.regions[c.regionId]?.find((w) => w.qid === c.qid);
    expect(item, c.qid).toBeDefined();
    const p = createLocalProjection(region.crs.originProjected).toLocal(item?.lonLat as LonLat);
    let d: number;
    if (c.featureId === 'tunnel-roads') {
      const tunnels = region.roads.filter((r) => r.tunnel);
      expect(tunnels.length).toBeGreaterThan(0);
      d = Math.min(...tunnels.map((r) => distanceToFlat(p.x, p.z, r.polyline, false)));
    } else {
      const f = [...region.buildings, ...region.roads, ...region.landUse, ...region.pois, ...region.greenAreas].find((x) => x.id === c.featureId);
      expect(f, c.featureId).toBeDefined();
      if (f && 'polygons' in f) d = distanceToMultiPolygon(p.x, p.z, f.polygons);
      else if (f && 'polyline' in f) d = distanceToFlat(p.x, p.z, f.polyline, false);
      else d = Math.hypot(p.x - (f as { x: number }).x, p.z - (f as { z: number }).z);
    }
    expect(d).toBeLessThanOrEqual(checks.toleranceM);
  });
});

describe('grade separation at Kalma Chowk', () => {
  const region = regionOf('kalma-chowk');
  const level = (r: RoadFeature) => (r.tags['layer'] !== undefined ? r.layer : r.bridge ? 1 : r.tunnel ? -1 : 0);

  it('contains mapped tunnel and bridge roads', () => {
    expect(region.roads.some((r) => r.tunnel)).toBe(true);
    expect(region.roads.some((r) => r.bridge)).toBe(true);
  });

  it('never connects roads on different levels where they merely cross', () => {
    let crossings = 0;
    const grade = region.roads.filter((r) => r.tunnel || r.bridge);
    const surface = region.roads.filter((r) => !r.tunnel && !r.bridge);
    for (const a of grade) {
      for (const b of surface) {
        if (level(a) === level(b)) continue;
        for (let i = 0; i + 3 < a.polyline.length; i += 2) {
          for (let j = 0; j + 3 < b.polyline.length; j += 2) {
            const hit = segmentIntersection(
              a.polyline[i] as number, a.polyline[i + 1] as number, a.polyline[i + 2] as number, a.polyline[i + 3] as number,
              b.polyline[j] as number, b.polyline[j + 1] as number, b.polyline[j + 2] as number, b.polyline[j + 3] as number,
            );
            if (!hit || hit.t < 0.01 || hit.t > 0.99 || hit.u < 0.01 || hit.u > 0.99) continue;
            crossings++;
            // No network node shared by both roads at the crossing point.
            const shared = a.vertexNodes.filter((n) => n !== -1 && b.vertexNodes.includes(n));
            for (const n of shared) {
              const node = region.roadNodes[n];
              expect(Math.hypot((node?.x ?? 0) - hit.x, (node?.z ?? 0) - hit.z)).toBeGreaterThan(1);
            }
          }
        }
      }
    }
    expect(crossings).toBeGreaterThan(0); // the check is meaningful only if real crossings exist
  });
});
