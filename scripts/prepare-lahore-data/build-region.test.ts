import { describe, expect, it } from 'vitest';
import { createLocalProjection, originForCenter, ringSignedArea, validateRegionFile, type LonLat } from '../../packages/engine/src/index.ts';
import { buildRegion } from './build-region.ts';
import type { RegionConfig } from './config.ts';
import type { OsmGeoJsonFeature, RouteRelation } from './parse.ts';
import { parseGeoJsonSeq } from './parse.ts';

const CENTER: LonLat = [74.33, 31.5];
const config: RegionConfig = {
  regionId: 'test',
  name: 'Test',
  description: 'synthetic',
  intendedScenario: 'gridlock',
  center: CENTER,
  sizeM: 200,
  manualNotes: [],
};
const proj = createLocalProjection(originForCenter(CENTER));
/** Local metres (x east, z south) -> [lon, lat] for building synthetic OSM input. */
const ll = (x: number, z: number): [number, number] => {
  const [lon, lat] = proj.toGeographic({ x, z });
  return [lon, lat];
};
const ring = (pts: [number, number][]): [number, number][] => [...pts.map(([x, z]) => ll(x, z)), ll(...(pts[0] as [number, number]))];

function way(id: number, tags: Record<string, string>, pts: [number, number][], nodeIds: number[]): OsmGeoJsonFeature {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: pts.map(([x, z]) => ll(x, z)) },
    properties: { ...tags, '@type': 'way', '@id': id, '@way_nodes': nodeIds },
  };
}

function build(features: OsmGeoJsonFeature[], relations: RouteRelation[] = []) {
  return buildRegion({ config, datasetVersion: 'test-v1', features, relations });
}

describe('buildings', () => {
  it('preserves multipolygon parts and holes with correct winding', () => {
    const courtyard: OsmGeoJsonFeature = {
      type: 'Feature',
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          // clockwise outer ring in (east, north) — the builder must re-orient it
          [ring([[-20, -20], [-20, 20], [20, 20], [20, -20]]).reverse(), ring([[-5, -5], [5, -5], [5, 5], [-5, 5]])],
          [ring([[40, 0], [50, 0], [50, -10], [40, -10]])],
        ],
      },
      properties: { building: 'yes', 'building:levels': '3', '@type': 'relation', '@id': 7 },
    };
    const { region } = build([courtyard]);
    expect(validateRegionFile(region)).toEqual([]);
    const b = region.buildings[0];
    expect(b?.id).toBe('osm:r7');
    expect(b?.polygons).toHaveLength(2);
    expect(b?.polygons[0]).toHaveLength(2); // outer + hole
    expect(ringSignedArea(b?.polygons[0]?.[0] ?? [])).toBeGreaterThan(0);
    expect(ringSignedArea(b?.polygons[0]?.[1] ?? [])).toBeLessThan(0);
    expect(b?.areaM2).toBeCloseTo(1600 - 100 + 100, 0);
    expect(b?.heightSource).toBe('tag:building:levels');
    expect(region.stats.buildingsWithHoles).toBe(1);
    expect(region.stats.multipartBuildings).toBe(1);
  });

  it('keeps buildings crossing the region edge whole and flags them; drops buildings outside', () => {
    const crossing: OsmGeoJsonFeature = {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring([[90, 0], [120, 0], [120, -10], [90, -10]])] },
      properties: { building: 'yes', '@type': 'way', '@id': 1 },
    };
    const outside: OsmGeoJsonFeature = {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring([[150, 0], [160, 0], [160, -10], [150, -10]])] },
      properties: { building: 'yes', '@type': 'way', '@id': 2 },
    };
    const { region } = build([crossing, outside]);
    expect(region.buildings.map((b) => b.id)).toEqual(['osm:w1']);
    expect(region.buildings[0]?.bbox.maxX).toBeCloseTo(120, 1);
    expect(region.buildings[0]?.flags).toContain('crossesRegionBoundary');
    expect(region.buildings[0]?.flags).toContain('heightEstimated');
    expect(region.contentBounds.maxX).toBeCloseTo(120, 1);
  });
});

describe('areas', () => {
  it('clips parks to the region square', () => {
    const park: OsmGeoJsonFeature = {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring([[50, 50], [150, 50], [150, -50], [50, -50]])] },
      properties: { leisure: 'park', name: 'Test Park', '@type': 'way', '@id': 3 },
    };
    const { region } = build([park]);
    const g = region.greenAreas[0];
    expect(g?.category).toBe('park');
    expect(g?.bbox.maxX).toBeCloseTo(100, 1);
    expect(g?.areaM2).toBeCloseTo(50 * 100, -1);
    expect(g?.flags).toContain('clippedToRegion');
  });
});

describe('road topology', () => {
  it('connects ways only through shared OSM nodes', () => {
    const a = way(10, { highway: 'primary' }, [[-50, 0], [0, 0], [50, 0]], [1, 2, 3]);
    const b = way(11, { highway: 'residential' }, [[0, -50], [0, 0], [0, 50]], [4, 2, 5]);
    const { region } = build([a, b]);
    const ra = region.roads.find((r) => r.id === 'osm:w10');
    const rb = region.roads.find((r) => r.id === 'osm:w11');
    expect(ra?.vertexNodes[1]).toBe(rb?.vertexNodes[1]);
    expect(ra?.vertexNodes[1]).not.toBe(-1);
  });

  it('does not connect a tunnel to a road it crosses without a shared node', () => {
    const surface = way(20, { highway: 'primary' }, [[-50, 0], [50, 0]], [1, 2]);
    const tunnel = way(21, { highway: 'secondary', tunnel: 'yes', layer: '-1' }, [[0, -50], [0, 50]], [3, 4]);
    const { region } = build([surface, tunnel]);
    const s = region.roads.find((r) => r.id === 'osm:w20');
    const t = region.roads.find((r) => r.id === 'osm:w21');
    expect(s?.vertexNodes.filter((n) => t?.vertexNodes.includes(n))).toEqual([]);
    expect(t?.tunnel).toBe(true);
    expect(t?.layer).toBe(-1);
  });

  it('flags and splits a node shared mid-way by roads on different levels', () => {
    const surface = way(30, { highway: 'primary' }, [[-50, 0], [0, 0], [50, 0]], [1, 9, 2]);
    const bridge = way(31, { highway: 'primary', bridge: 'yes', layer: '1' }, [[0, -50], [0, 0], [0, 50]], [3, 9, 4]);
    const { region, warnings } = build([surface, bridge]);
    const s = region.roads.find((r) => r.id === 'osm:w30');
    const b = region.roads.find((r) => r.id === 'osm:w31');
    // Both ways keep a node at the shared position, but they are distinct per-level nodes.
    expect(s?.polyline).toHaveLength(6);
    expect(b?.polyline).toHaveLength(6);
    const sMid = s?.vertexNodes[1] as number;
    const bMid = b?.vertexNodes[1] as number;
    expect(sMid).not.toBe(-1);
    expect(bMid).not.toBe(-1);
    expect(sMid).not.toBe(bMid);
    expect(region.roadNodes[sMid]?.flags).toEqual(['suspectLevelConnection']);
    expect(region.roadNodes[bMid]?.flags).toEqual(['suspectLevelConnection']);
    expect(region.roadNodes[sMid]?.osmNodeId).toBe(9);
    expect(warnings.some((w) => w.includes('node 9'))).toBe(true);
  });

  it('still connects a bridge ramp that ends on a ground-level node', () => {
    const ground = way(40, { highway: 'primary' }, [[-50, 0], [0, 0], [50, 0]], [1, 9, 2]);
    const ramp = way(41, { highway: 'primary', bridge: 'yes' }, [[0, 0], [0, -50]], [9, 3]);
    const { region } = build([ground, ramp]);
    const g = region.roads.find((r) => r.id === 'osm:w40');
    const r = region.roads.find((x) => x.id === 'osm:w41');
    expect(r?.vertexNodes[0]).toBe(g?.vertexNodes[1]);
  });

  it('cuts roads at the region edge, creating boundary nodes and piece ids', () => {
    const long = way(50, { highway: 'trunk' }, [[-150, 0], [150, 0]], [1, 2]);
    const loop = way(51, { highway: 'service' }, [[-50, 50], [-50, 150], [50, 150], [50, 50]], [3, 4, 5, 6]);
    const { region } = build([long, loop]);
    const r = region.roads.find((x) => x.id === 'osm:w50');
    expect(r?.lengthM).toBeCloseTo(200, 1);
    expect(r?.flags).toContain('clippedToRegion');
    const ends = [r?.vertexNodes[0], r?.vertexNodes.at(-1)].map((n) => region.roadNodes[n as number]);
    expect(ends.every((n) => n?.boundary && n.osmNodeId === null)).toBe(true);
    expect(region.roads.filter((x) => x.source.id === 51).map((x) => x.id).sort()).toEqual(['osm:w51:p0', 'osm:w51:p1']);
    expect(validateRegionFile(region)).toEqual([]);
  });

  it('reverses oneway=-1 roads so the polyline follows the travel direction', () => {
    const { region } = build([way(60, { highway: 'residential', oneway: '-1' }, [[-50, 0], [50, 0]], [1, 2])]);
    const r = region.roads[0];
    expect(r?.oneway).toBe(true);
    expect(r?.polyline[0]).toBeGreaterThan(r?.polyline[2] as number);
  });

  it('skips roads whose node list does not match their geometry', () => {
    const bad = way(70, { highway: 'primary' }, [[-50, 0], [50, 0]], [1]);
    const { region, warnings } = build([bad]);
    expect(region.roads).toEqual([]);
    expect(warnings[0]).toContain('osm:w70');
  });
});

describe('transit routes and POIs', () => {
  it('links route relations to in-region road pieces and stops', () => {
    const road = way(80, { highway: 'primary' }, [[-50, 0], [50, 0]], [1, 2]);
    const stop: OsmGeoJsonFeature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: ll(10, 5) },
      properties: { highway: 'bus_stop', name: 'Stop A', '@type': 'node', '@id': 99 },
    };
    const route: RouteRelation = {
      id: 500,
      tags: { type: 'route', route: 'bus', ref: '7' },
      members: [
        { type: 'way', id: 80, role: '' },
        { type: 'way', id: 12345, role: '' },
        { type: 'node', id: 99, role: 'stop' },
      ],
    };
    const { region } = build([road, stop], [route]);
    expect(region.pois[0]).toMatchObject({ id: 'osm:n99', category: 'bus_stop', name: 'Stop A' });
    expect(region.transitRoutes).toEqual([
      { id: 'osm:r500', source: { type: 'relation', id: 500 }, mode: 'bus', ref: '7', name: null, featureIds: ['osm:w80'], stopIds: ['osm:n99'] },
    ]);
  });
});

describe('GeoJSON text sequence parsing', () => {
  it('accepts RS-prefixed lines and ignores blanks', () => {
    const line = JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [74, 31] }, properties: { '@type': 'node', '@id': 1 } });
    expect(parseGeoJsonSeq(`\x1e${line}\n\n${line}\n`)).toHaveLength(2);
  });
});
