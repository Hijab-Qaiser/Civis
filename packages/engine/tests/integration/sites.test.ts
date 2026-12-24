import { describe, expect, it } from 'vitest';
import {
  MAIN_CLASSES,
  parseRegionSites,
  PROPOSED_ROAD_NOTE,
  ringArea,
  ringOverlapsMultiPolygon,
  ringPolylineDistance,
  ringSignedArea,
  shortestDistances,
  SitesDataError,
  ZONE_NOTE,
} from '../../src/index.ts';
import { loadContext, loadManifest, REGION_IDS, sitesFor } from '../helpers/regions.ts';

describe('bundled intervention sites', () => {
  for (const id of REGION_IDS) {
    describe(id, () => {
      const ctx = loadContext(id);
      const sites = sitesFor(id);

      it('matches the bundled dataset version', () => {
        expect(sites.datasetVersion).toBe(loadManifest().datasetVersion);
        expect(sites.regionId).toBe(id);
      });

      it('has zones that are fictional, labelled, CCW and inside the region square', () => {
        expect(sites.zones.length).toBeGreaterThanOrEqual(3);
        const b = ctx.region.bounds.local;
        for (const z of sites.zones) {
          expect(z.fictional).toBe(true);
          expect(z.note).toBe(ZONE_NOTE);
          expect(ringSignedArea(z.polygon)).toBeGreaterThan(0);
          expect(ringArea(z.polygon)).toBeCloseTo(z.areaM2, -1);
          for (let i = 0; i < z.polygon.length; i += 2) {
            expect(z.polygon[i]).toBeGreaterThanOrEqual(b.minX);
            expect(z.polygon[i]).toBeLessThanOrEqual(b.maxX);
            expect(z.polygon[i + 1]).toBeGreaterThanOrEqual(b.minZ);
            expect(z.polygon[i + 1]).toBeLessThanOrEqual(b.maxZ);
          }
        }
      });

      it('offers at least one zone beside an at-grade main road (for stations and depots)', () => {
        const main = ctx.region.roads.filter((r) => MAIN_CLASSES.has(r.roadClass) && !r.tunnel && !r.bridge);
        const beside = sites.zones.filter((z) => main.some((r) => ringPolylineDistance(z.polygon, r.polyline) - r.width / 2 <= 15));
        expect(beside.length).toBeGreaterThanOrEqual(1);
      });

      it('never puts a zone over mapped buildings, water, parks, restricted land, roads or railways', () => {
        for (const z of sites.zones) {
          for (const bld of ctx.region.buildings) expect(ringOverlapsMultiPolygon(z.polygon, bld.polygons), `${z.id} vs ${bld.id}`).toBe(false);
          for (const a of [...ctx.region.waterAreas, ...ctx.region.greenAreas]) expect(ringOverlapsMultiPolygon(z.polygon, a.polygons), `${z.id} vs ${a.id}`).toBe(false);
          for (const l of ctx.region.landUse.filter((l) => sites.restricted.landUse.includes(l.category))) expect(ringOverlapsMultiPolygon(z.polygon, l.polygons)).toBe(false);
          for (const r of ctx.region.roads.filter((r) => !r.tunnel)) expect(ringPolylineDistance(z.polygon, r.polyline), `${z.id} vs ${r.id}`).toBeGreaterThanOrEqual(r.width / 2);
          for (const r of ctx.region.railways.filter((r) => !r.tunnel)) expect(ringPolylineDistance(z.polygon, r.polyline)).toBeGreaterThanOrEqual(6);
        }
      });

      it('has proposed links that join two at-grade public road nodes and remove a real detour', () => {
        expect(sites.proposedRoads.length).toBeGreaterThanOrEqual(3);
        for (const l of sites.proposedRoads) {
          expect(l.fictional).toBe(true);
          expect(l.note).toBe(PROPOSED_ROAD_NOTE);
          const a = ctx.region.roadNodes[l.fromNode];
          const b = ctx.region.roadNodes[l.toNode];
          expect(a && b).toBeTruthy();
          if (!a || !b) continue;
          expect(l.polyline).toEqual([a.x, a.z, b.x, b.z]);
          expect(a.boundary || b.boundary).toBe(false);
          for (const n of [l.fromNode, l.toNode]) {
            const touching = ctx.region.roads.filter((r) => r.vertexNodes.includes(n));
            expect(touching.length).toBeGreaterThan(0);
            expect(touching.some((r) => r.bridge || r.tunnel || r.layer !== 0)).toBe(false);
          }
          const network = Math.min(shortestDistances(ctx.baseGraph, l.fromNode)[l.toNode] as number, shortestDistances(ctx.baseGraph, l.toNode)[l.fromNode] as number);
          expect(network).toBeCloseTo(l.currentNetworkDistanceM ?? NaN, -1);
          expect(network).toBeGreaterThanOrEqual(2.5 * l.lengthM);
          for (const bld of ctx.region.buildings) for (const p of bld.polygons) for (const ring of p) expect(ringPolylineDistance(ring, l.polyline)).toBeGreaterThanOrEqual(3);
        }
      });
    });
  }
});

describe('parseRegionSites', () => {
  const good = () => JSON.parse(JSON.stringify(sitesFor('kalma-chowk'))) as Record<string, unknown> & { zones: Record<string, unknown>[] };

  it('round-trips valid data', () => {
    expect(parseRegionSites(good())).toEqual(sitesFor('kalma-chowk'));
  });

  it('rejects zones not marked fictional', () => {
    const raw = good();
    (raw.zones[0] as Record<string, unknown>)['fictional'] = false;
    expect(() => parseRegionSites(raw)).toThrow(SitesDataError);
  });

  it('rejects clockwise zone rings, duplicate ids and garbage', () => {
    const cw = good();
    const poly = (cw.zones[0] as { polygon: number[] }).polygon;
    const pts: number[][] = [];
    for (let i = 0; i < poly.length; i += 2) pts.push([poly[i] as number, poly[i + 1] as number]);
    (cw.zones[0] as { polygon: number[] }).polygon = pts.reverse().flat();
    expect(() => parseRegionSites(cw)).toThrow(/CCW/);
    const dup = good();
    (dup.zones[1] as Record<string, unknown>)['id'] = (dup.zones[0] as Record<string, unknown>)['id'];
    expect(() => parseRegionSites(dup)).toThrow(/duplicate/);
    expect(() => parseRegionSites(null)).toThrow(SitesDataError);
    expect(() => parseRegionSites({ regionId: 'x' })).toThrow(SitesDataError);
  });
});
