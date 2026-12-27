/**
 * Choosing where to land when the player jumps to a build site. The engine decides what is
 * allowed; this only proposes candidate points inside the zone (centre first, then outward on a
 * grid) and keeps the first one the caller's engine check accepts.
 */
export interface Point {
  x: number;
  z: number;
}

/** Ray-casting point-in-polygon test for a flat [x0, z0, x1, z1, …] ring. */
export function insideRing(ring: readonly number[], x: number, z: number): boolean {
  let inside = false;
  const n = ring.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i * 2] as number;
    const zi = ring[i * 2 + 1] as number;
    const xj = ring[j * 2] as number;
    const zj = ring[j * 2 + 1] as number;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function ringCentroid(ring: readonly number[]): Point {
  let x = 0;
  let z = 0;
  const n = ring.length / 2;
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i] as number;
    z += ring[i + 1] as number;
  }
  return { x: x / n, z: z / n };
}

const snap = (v: number) => Math.round(v * 2) / 2;

/** Candidate points inside the ring: its centre, then grid points nearest the centre first. */
export function siteCandidates(ring: readonly number[], spacingM = 6, limit = 300): Point[] {
  const c = ringCentroid(ring);
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    minX = Math.min(minX, ring[i] as number);
    maxX = Math.max(maxX, ring[i] as number);
    minZ = Math.min(minZ, ring[i + 1] as number);
    maxZ = Math.max(maxZ, ring[i + 1] as number);
  }
  const grid: Point[] = [];
  for (let x = minX + spacingM / 2; x < maxX; x += spacingM) {
    for (let z = minZ + spacingM / 2; z < maxZ; z += spacingM) if (insideRing(ring, x, z)) grid.push({ x: snap(x), z: snap(z) });
  }
  grid.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
  const centre = { x: snap(c.x), z: snap(c.z) };
  return [centre, ...grid].slice(0, limit);
}

/** The first candidate the check accepts, or the zone's centre if none does. */
export function findSitePoint(ring: readonly number[], accepts: ((p: Point) => boolean) | null): { point: Point; accepted: boolean } {
  const candidates = siteCandidates(ring);
  const centre = candidates[0] as Point;
  if (!accepts) return { point: centre, accepted: false };
  for (const p of candidates) if (accepts(p)) return { point: p, accepted: true };
  return { point: centre, accepted: false };
}
