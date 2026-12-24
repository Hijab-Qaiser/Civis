import { describe, expect, it } from 'vitest';
import {
  boundsOf,
  clipPolylineToBounds,
  distanceToMultiPolygon,
  multiPolygonArea,
  orientPolygon,
  pointInPolygon,
  polygonArea,
  polylineLength,
  removeDuplicateVertices,
  ringSignedArea,
  simplifyPolylineIndices,
  simplifyRing,
} from '../../src/geography/geometry.ts';

// A 10 m square, counter-clockwise seen from above (east, north): with z = south,
// north = -z, so going (0,0) -> (10,0) -> (10,-10) -> (0,-10) is CCW.
const SQUARE_CCW = [0, 0, 10, 0, 10, -10, 0, -10];
const HOLE_CW = [3, -3, 3, -7, 7, -7, 7, -3];

describe('orientation and area', () => {
  it('reports positive area for counter-clockwise rings in the (east, north) plane', () => {
    expect(ringSignedArea(SQUARE_CCW)).toBeCloseTo(100);
    expect(ringSignedArea(HOLE_CW)).toBeCloseTo(-16);
  });

  it('subtracts holes from polygon area', () => {
    expect(polygonArea([SQUARE_CCW, HOLE_CW])).toBeCloseTo(84);
    expect(multiPolygonArea([[SQUARE_CCW, HOLE_CW], [[20, 0, 22, 0, 22, -2, 20, -2]]])).toBeCloseTo(88);
  });

  it('orients outer rings CCW and holes CW regardless of input winding', () => {
    const reversedOuter = [0, -10, 10, -10, 10, 0, 0, 0];
    const reversedHole = [7, -3, 7, -7, 3, -7, 3, -3];
    const [outer, hole] = orientPolygon([reversedOuter, reversedHole]);
    expect(ringSignedArea(outer as number[])).toBeGreaterThan(0);
    expect(ringSignedArea(hole as number[])).toBeLessThan(0);
  });
});

describe('point in polygon with holes', () => {
  const poly = [SQUARE_CCW, HOLE_CW];
  it('is inside the solid part, outside the hole and outside the ring', () => {
    expect(pointInPolygon(1, -1, poly)).toBe(true);
    expect(pointInPolygon(5, -5, poly)).toBe(false); // in the courtyard
    expect(pointInPolygon(15, -5, poly)).toBe(false);
  });
  it('measures distance 0 inside and edge distance outside / inside holes', () => {
    expect(distanceToMultiPolygon(1, -1, [poly])).toBe(0);
    expect(distanceToMultiPolygon(5, -5, [poly])).toBeCloseTo(2);
    expect(distanceToMultiPolygon(13, -5, [poly])).toBeCloseTo(3);
  });
});

describe('vertex cleanup and simplification', () => {
  it('drops consecutive duplicates and a repeated closing vertex', () => {
    expect(removeDuplicateVertices([0, 0, 0, 0, 1, 0, 1, 1, 0, 0], true)).toEqual([0, 0, 1, 0, 1, 1]);
    expect(removeDuplicateVertices([0, 0, 1, 0, 1, 0, 2, 0], false)).toEqual([0, 0, 1, 0, 2, 0]);
  });

  it('removes nearly collinear vertices but keeps forced ones', () => {
    const line = [0, 0, 5, 0.1, 10, 0, 15, 0.05, 20, 0];
    expect(simplifyPolylineIndices(line, 0.3)).toEqual([0, 4]);
    expect(simplifyPolylineIndices(line, 0.3, (i) => i === 2)).toEqual([0, 2, 4]);
    expect(simplifyPolylineIndices(line, 0.01)).toEqual([0, 1, 2, 3, 4]);
  });

  it('simplifies rings without collapsing them', () => {
    const noisy = [0, 0, 5, 0.05, 10, 0, 10, -10, 0, -10];
    const simple = simplifyRing(noisy, 0.3);
    expect(simple.length / 2).toBe(4);
    expect(polygonArea([simple])).toBeCloseTo(100, 0);
    const tiny = [0, 0, 0.1, 0, 0.1, -0.1, 0, -0.1, 0.05, -0.05];
    expect(simplifyRing(tiny, 5).length / 2).toBeGreaterThanOrEqual(3);
  });
});

describe('polyline clipping', () => {
  const box = { minX: 0, minZ: 0, maxX: 10, maxZ: 10 };

  it('keeps fully inside lines unchanged with source indices', () => {
    const [piece] = clipPolylineToBounds([1, 1, 5, 5, 9, 1], box);
    expect(piece?.map((v) => v.source)).toEqual([0, 1, 2]);
  });

  it('cuts lines at the boundary and marks created vertices', () => {
    const pieces = clipPolylineToBounds([-5, 5, 5, 5, 15, 5], box);
    expect(pieces).toHaveLength(1);
    const p = pieces[0]!;
    expect(p.map((v) => [v.x, v.z, v.source])).toEqual([
      [0, 5, null],
      [5, 5, 1],
      [10, 5, null],
    ]);
  });

  it('splits a line that leaves and re-enters into separate pieces', () => {
    const pieces = clipPolylineToBounds([2, 2, 2, 20, 8, 20, 8, 2], box);
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.map((v) => v.source)).toEqual([0, null]);
    expect(pieces[1]!.map((v) => v.source)).toEqual([null, 3]);
  });

  it('drops lines entirely outside', () => {
    expect(clipPolylineToBounds([20, 20, 30, 30], box)).toEqual([]);
  });
});

describe('bounds and length', () => {
  it('computes bounds over several flats and polyline length', () => {
    expect(boundsOf([0, 0, 3, -4], [-1, 2])).toEqual({ minX: -1, minZ: -4, maxX: 3, maxZ: 2 });
    expect(polylineLength([0, 0, 3, 4, 3, 10])).toBeCloseTo(11);
  });
});

describe('segment intersection', () => {
  it('finds crossing points and rejects misses and parallels', async () => {
    const { segmentIntersection } = await import('../../src/geography/geometry.ts');
    expect(segmentIntersection(0, 0, 10, 0, 5, -5, 5, 5)).toMatchObject({ x: 5, z: 0, t: 0.5, u: 0.5 });
    expect(segmentIntersection(0, 0, 10, 0, 15, -5, 15, 5)).toBeNull();
    expect(segmentIntersection(0, 0, 10, 0, 0, 1, 10, 1)).toBeNull();
  });
});
