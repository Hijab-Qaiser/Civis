/**
 * Converting the engine's flat rings to Three.js shapes.
 *
 * Contract (docs/frontend-integration.md): shapes live in the XY plane as (x, −z); after
 * `rotateX(−π/2)` shape-Y maps back to local Z and the extrusion depth points up (+Y).
 */
import { Path, Shape, ShapeUtils, Vector2 } from 'three';
import type { FlatRing, PolygonRings } from '@civis/engine';

export function ringToPoints(ring: FlatRing): Vector2[] {
  const pts: Vector2[] = [];
  for (let i = 0; i + 1 < ring.length; i += 2) pts.push(new Vector2(ring[i] as number, -(ring[i + 1] as number)));
  return pts;
}

/** One polygon (outer ring plus holes) as a Shape, or null when degenerate. */
export function polygonToShape(polygon: PolygonRings): Shape | null {
  const [outer, ...holes] = polygon;
  if (!outer || outer.length < 6) return null;
  const outerPts = ringToPoints(outer);
  if (Math.abs(ShapeUtils.area(outerPts)) < 0.01) return null;
  const shape = new Shape(outerPts);
  for (const h of holes) {
    if (h.length < 6) continue;
    shape.holes.push(new Path(ringToPoints(h)));
  }
  return shape;
}
