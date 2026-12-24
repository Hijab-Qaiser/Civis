import { describe, expect, it } from 'vitest';
import {
  CoordinateError,
  createLocalProjection,
  fromUtm43N,
  haversineMetres,
  originForCenter,
  toUtm43N,
} from '../../src/geography/projection.ts';
import type { LonLat } from '../../src/types/geometry.ts';

const LIBERTY: LonLat = [74.3447061, 31.5103226];

describe('UTM 43N projection', () => {
  it('projects Lahore into the expected UTM 43N range', () => {
    const p = toUtm43N(LIBERTY);
    // Lahore lies west of the 75°E central meridian (easting < 500 km) at ~3,486 km north.
    expect(p.easting).toBeGreaterThan(420_000);
    expect(p.easting).toBeLessThan(500_000);
    expect(p.northing).toBeGreaterThan(3_480_000);
    expect(p.northing).toBeLessThan(3_500_000);
  });

  it('round-trips lon/lat through UTM to better than 1e-9 degrees', () => {
    for (const ll of [LIBERTY, [74.3247254, 31.5671925], [74.3314138, 31.5043561], [72.01, 0.5], [77.99, 83.9]] as LonLat[]) {
      const back = fromUtm43N(toUtm43N(ll));
      expect(Math.abs(back[0] - ll[0])).toBeLessThan(1e-9);
      expect(Math.abs(back[1] - ll[1])).toBeLessThan(1e-9);
    }
  });

  it('rejects non-finite and out-of-zone coordinates', () => {
    expect(() => toUtm43N([Number.NaN, 31.5])).toThrow(CoordinateError);
    expect(() => toUtm43N([74.3, Number.POSITIVE_INFINITY])).toThrow(CoordinateError);
    expect(() => toUtm43N([67.0, 24.8])).toThrow(/outside UTM zone 43N/); // Karachi, zone 42
    expect(() => toUtm43N([74.3, -31.5])).toThrow(CoordinateError);
    expect(() => fromUtm43N({ easting: Number.NaN, northing: 0 })).toThrow(CoordinateError);
  });
});

describe('local metric frame', () => {
  const origin = originForCenter(LIBERTY);
  const proj = createLocalProjection(origin);

  it('uses a whole-metre origin and rejects fractional origins', () => {
    expect(Number.isInteger(origin.easting)).toBe(true);
    expect(Number.isInteger(origin.northing)).toBe(true);
    expect(() => createLocalProjection({ easting: 1.5, northing: 2 })).toThrow(CoordinateError);
  });

  it('maps the origin to (0, 0)', () => {
    const p = proj.toLocal(proj.originLonLat);
    expect(Math.abs(p.x)).toBeLessThan(1e-6);
    expect(Math.abs(p.z)).toBeLessThan(1e-6);
  });

  it('puts east at +X and north at -Z', () => {
    const [lon, lat] = proj.originLonLat;
    const east = proj.toLocal([lon + 0.001, lat]);
    const north = proj.toLocal([lon, lat + 0.001]);
    expect(east.x).toBeGreaterThan(90);
    expect(Math.abs(east.z)).toBeLessThan(1); // small tilt from grid convergence
    expect(north.z).toBeLessThan(-100);
    expect(Math.abs(north.x)).toBeLessThan(1);
  });

  it('round-trips local -> geographic -> local to sub-millimetre accuracy across a 2 km square', () => {
    for (let x = -1000; x <= 1000; x += 250) {
      for (let z = -1000; z <= 1000; z += 250) {
        const back = proj.toLocal(proj.toGeographic({ x, z }));
        expect(Math.abs(back.x - x)).toBeLessThan(1e-3);
        expect(Math.abs(back.z - z)).toBeLessThan(1e-3);
      }
    }
  });

  it('keeps local distances within the UTM scale factor of true ground distance', () => {
    const a: LonLat = [74.3394, 31.5058];
    const b: LonLat = [74.35, 31.5148];
    const pa = proj.toLocal(a);
    const pb = proj.toLocal(b);
    const ratio = Math.hypot(pb.x - pa.x, pb.z - pa.z) / haversineMetres(a, b);
    // UTM scale factor near 74.3°E is ~0.9996–0.9997; haversine uses a sphere (±0.3%).
    expect(ratio).toBeGreaterThan(0.996);
    expect(ratio).toBeLessThan(1.003);
  });

  it('reports true north ~0.34° clockwise of grid north west of the 75°E central meridian', () => {
    // Meridian convergence γ ≈ atan(tan(Δλ)·sin φ) ≈ (−0.655°)(0.523) ≈ −0.34° (grid north measured
    // from true north). The engine reports the opposite direction (true north measured clockwise
    // from grid north), so the expected value is ≈ +0.34°.
    expect(proj.gridConvergenceDeg).toBeGreaterThan(0.3);
    expect(proj.gridConvergenceDeg).toBeLessThan(0.4);
  });

  it('rejects non-finite local points', () => {
    expect(() => proj.toGeographic({ x: Number.NaN, z: 0 })).toThrow(CoordinateError);
  });
});
