import { BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { acceleratedRaycast, MeshBVH, type MeshBVHOptions } from 'three-mesh-bvh';
import { beforeAll, describe, expect, it } from 'vitest';
import { pointInMultiPolygon, polylineLength, type RegionRenderData } from '@civis/engine';
import { createTestEngine, expectOk } from '../../tests/test-engine.tsx';
import { buildCityGeometry, type CityGeometry } from './city.ts';
import { DECK_HEIGHT_M, roadLevel } from './roads.ts';

let data: RegionRenderData;
let city: CityGeometry;

beforeAll(async () => {
  const { engine } = createTestEngine();
  expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
  data = expectOk(engine.getRegionGeometry());
  city = buildCityGeometry(data, { distinguishEstimated: true });
});

/** Triangle i of a non-indexed geometry. */
function tri(pos: BufferAttribute, i: number): [Vector3, Vector3, Vector3] {
  const v = (k: number) => new Vector3(pos.getX(k), pos.getY(k), pos.getZ(k));
  return [v(i * 3), v(i * 3 + 1), v(i * 3 + 2)];
}

describe('city geometry from real Kalma Chowk data', () => {
  it('extrudes every mapped building and nothing else', () => {
    const ids = city.buildings.groups.flatMap((g) => g.ranges.featureIds);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(data.region.buildings.map((b) => b.id).sort());
    // Estimated heights are kept apart (96% of Kalma heights are estimates).
    const estimated = city.buildings.groups.find((g) => g.style === 'estimated')!;
    expect(estimated.ranges.featureIds.length).toBe(data.region.buildings.filter((b) => b.heightSource === 'estimated').length);
    expect(city.buildings.estimatedRoofEdges.length).toBeGreaterThan(0);
  });

  it('keeps footprints exact: roof area equals the mapped area (holes subtracted) and walls span minHeight..height', () => {
    const withHoles = data.region.buildings.filter((b) => b.polygons.some((p) => p.length > 1));
    expect(withHoles.length).toBeGreaterThan(0); // Kalma has 2 courtyard buildings
    for (const b of [...withHoles, ...data.region.buildings.slice(0, 25)]) {
      const group = city.buildings.groups.find((g) => g.ranges.rangeOf(b.id))!;
      const range = group.ranges.rangeOf(b.id)!;
      const pos = group.geometry.getAttribute('position') as BufferAttribute;
      let roof = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = range.start; i < range.start + range.count; i++) {
        const [a, c, d] = tri(pos, i);
        minY = Math.min(minY, a.y, c.y, d.y);
        maxY = Math.max(maxY, a.y, c.y, d.y);
        const n = new Vector3().subVectors(c, a).cross(new Vector3().subVectors(d, a));
        if (n.y > 0 && Math.abs(a.y - b.height) < 0.01 && Math.abs(c.y - b.height) < 0.01) roof += n.y / 2;
      }
      expect(minY).toBeCloseTo(b.minHeight, 3);
      expect(maxY).toBeCloseTo(Math.max(b.minHeight + 0.5, b.height), 3);
      expect(roof).toBeGreaterThan(b.areaM2 * 0.98);
      expect(roof).toBeLessThan(b.areaM2 * 1.02);
    }
  });

  it('resolves a triangle back to its OpenStreetMap feature (picking)', () => {
    for (const group of city.buildings.groups) {
      for (const id of group.ranges.featureIds.slice(0, 10)) {
        const r = group.ranges.rangeOf(id)!;
        expect(group.ranges.featureAt(r.start)).toBe(id);
        expect(group.ranges.featureAt(r.start + r.count - 1)).toBe(id);
      }
    }
    expect(city.buildings.groups[0]!.ranges.featureAt(-1)).toBeNull();
  });

  it('picks the building under the cursor through the accelerated (BVH) raycast the scene uses', () => {
    // Regression: a BVH built without `indirect` reorders triangles, so face indices pointed at
    // the wrong OpenStreetMap feature (a click on Century Tower selected a building 800 m away).
    const raycaster = new Raycaster();
    raycaster.firstHitOnly = true;
    const meshes = city.buildings.groups.map((g) => {
      const geometry = g.geometry.clone();
      // `indirect` exists at runtime (three-mesh-bvh 0.8) but is missing from its type definitions.
      geometry.boundsTree = new MeshBVH(geometry, { indirect: true } as MeshBVHOptions);
      const mesh = new Mesh(geometry, new MeshBasicMaterial());
      mesh.raycast = acceleratedRaycast;
      return { mesh, ranges: g.ranges };
    });
    let checked = 0;
    for (const b of data.region.buildings) {
      const outer = b.polygons[0]?.[0];
      if (!outer) continue;
      let x = 0;
      let z = 0;
      for (let i = 0; i < outer.length; i += 2) {
        x += outer[i]!;
        z += outer[i + 1]!;
      }
      x /= outer.length / 2;
      z /= outer.length / 2;
      if (!pointInMultiPolygon(x, z, b.polygons)) continue;
      raycaster.set(new Vector3(x, 400, z), new Vector3(0, -1, 0));
      const hit = meshes
        .flatMap(({ mesh, ranges }) => raycaster.intersectObject(mesh).map((h) => ({ distance: h.distance, id: h.faceIndex == null ? null : ranges.featureAt(h.faceIndex) })))
        .sort((p, q) => p.distance - q.distance)[0];
      expect(hit, b.id).toBeDefined();
      const picked = data.region.buildings.find((o) => o.id === hit!.id)!;
      // The picked building contains the point (it is this one, or a taller one standing over it).
      expect(pointInMultiPolygon(x, z, picked.polygons), `${b.id} → ${hit!.id}`).toBe(true);
      if (picked.id !== b.id) expect(picked.height).toBeGreaterThanOrEqual(b.height);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(90);
    for (const { mesh } of meshes) mesh.geometry.dispose();
  });

  it('draws every road at its width, facing up, with bridges raised and tunnels separated', () => {
    const roadIds = city.roads.groups.filter((g) => g.key !== 'deck-sides').flatMap((g) => g.ranges.featureIds);
    expect(roadIds.sort()).toEqual(data.region.roads.map((r) => r.id).sort());

    const tunnels = city.roads.groups.find((g) => g.key === 'tunnel')!;
    expect(tunnels.ranges.featureIds.length).toBe(data.region.roads.filter((r) => r.tunnel).length);
    expect(tunnels.ranges.featureIds.length).toBe(7);

    const flipped: string[] = [];
    for (const r of data.region.roads.filter((x) => !x.tunnel)) {
      const group = city.roads.groups.find((g) => g.key !== 'deck-sides' && g.key !== 'tunnel' && g.ranges.rangeOf(r.id))!;
      const range = group.ranges.rangeOf(r.id)!;
      const pos = group.geometry.getAttribute('position') as BufferAttribute;
      let area = 0;
      let maxY = -Infinity;
      for (let i = range.start; i < range.start + range.count; i++) {
        const [a, c, d] = tri(pos, i);
        const n = new Vector3().subVectors(c, a).cross(new Vector3().subVectors(d, a));
        if (n.y < -1e-6) flipped.push(`${r.id} tri ${i - range.start}/${range.count} (${r.roadClass}, w ${r.width}, area ${(n.y / 2).toFixed(2)})`);
        area += n.y / 2; // plan (map) area, so sloped bridge ramps compare fairly
        maxY = Math.max(maxY, a.y, c.y, d.y);
      }
      if (r.bridge) expect(maxY).toBeGreaterThan(DECK_HEIGHT_M * Math.max(1, roadLevel(r)) * 0.5);
      else expect(maxY).toBeLessThan(0.1);
      // Straight-ish roads: ribbon area ≈ length × width (mitres add a little at bends).
      const expected = polylineLength(r.polyline) * r.width;
      if (r.polyline.length === 4) expect(area).toBeCloseTo(expected, 0);
    }
    expect(flipped).toEqual([]); // no ribbon triangle is upside down
    expect(city.roads.pillars.length).toBeGreaterThan(0);
  });

  it('places decorative trees only inside mapped green areas and off roads and buildings', () => {
    const { data: t, count } = city.trees;
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const x = t[i * 5] as number;
      const z = t[i * 5 + 1] as number;
      expect(data.region.greenAreas.some((g) => pointInMultiPolygon(x, z, g.polygons))).toBe(true);
      expect(city.mask.roadClearance(x, z)).toBeGreaterThanOrEqual(1.5);
      expect(city.mask.insideBuilding(x, z)).toBe(false);
    }
  });

  it('keeps optional illustrative massing deterministic and clear of mapped buildings, roads, greens and fictional zones', () => {
    const m = city.massing();
    expect(m.count).toBeGreaterThan(0);
    const again = buildCityGeometry(data, { distinguishEstimated: true }).massing();
    expect(Array.from(again.data)).toEqual(Array.from(m.data));
    for (let i = 0; i < m.count; i++) {
      const x = m.data[i * 6] as number;
      const z = m.data[i * 6 + 1] as number;
      expect(city.mask.insideBuilding(x, z, 2)).toBe(false);
      expect(city.mask.roadClearance(x, z)).toBeGreaterThan(2.5);
      expect(city.mask.insideGreen(x, z)).toBe(false);
      expect(city.mask.nearFictional(x, z, 3)).toBe(false);
      for (const zone of data.zones) expect(pointInMultiPolygon(x, z, [[zone.polygon]])).toBe(false);
    }
  });

  it('stays far inside the provisional mobile triangle budget', () => {
    const total = city.buildings.triangles + city.roads.triangles + (city.landUse?.ranges.triangleCount ?? 0) + (city.greens?.ranges.triangleCount ?? 0);
    expect(total).toBeLessThan(300_000);
  });
});
