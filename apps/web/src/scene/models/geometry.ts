/**
 * Turns model parts into BufferGeometry with per-vertex colours, so any number of parts (and
 * items) can be merged into one mesh and drawn in a single call.
 */
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Euler, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Part } from './parts.ts';

function shapeGeometry(p: Part): BufferGeometry {
  switch (p.shape) {
    case 'box':
      return new BoxGeometry(p.w, p.h, p.d);
    case 'cylinder':
      return new CylinderGeometry(p.w / 2, p.w / 2, p.h, 10);
    case 'cone':
      return new ConeGeometry(p.w / 2, p.h, 10);
    case 'sphere':
      return new IcosahedronGeometry(p.w / 2, 1);
  }
}

const tmpColor = new Color();
const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const one = new Vector3(1, 1, 1);

/** Placement of an item: ground position (local metres) and the engine's rotation. */
export interface ItemTransform {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly rotationDeg: number;
}

/** One non-indexed geometry for a list of parts, placed by `transform` (item frame → world). */
export function partsGeometry(parts: readonly Part[], transform: ItemTransform = { x: 0, z: 0, rotationDeg: 0 }, tint?: string): BufferGeometry | null {
  if (parts.length === 0) return null;
  const world = new Matrix4().compose(new Vector3(transform.x, transform.y ?? 0, transform.z), new Quaternion().setFromEuler(new Euler(0, (transform.rotationDeg * Math.PI) / 180, 0)), one);
  const pieces: BufferGeometry[] = [];
  for (const p of parts) {
    let g = shapeGeometry(p);
    e.set(p.rx ?? 0, p.ry ?? 0, 0, 'YXZ');
    m.compose(new Vector3(p.x, p.y, p.z), q.setFromEuler(e), one);
    g.applyMatrix4(m);
    g.applyMatrix4(world);
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    tmpColor.set(p.color);
    if (tint) tmpColor.lerp(new Color(tint), 0.55);
    // Color.set() already converts the sRGB hex to the linear working space (ColorManagement).
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    pieces.push(g);
  }
  const merged = mergeGeometries(pieces, false);
  for (const g of pieces) g.dispose();
  return merged;
}

export function triangleCount(g: BufferGeometry): number {
  return g.getAttribute('position').count / 3;
}
