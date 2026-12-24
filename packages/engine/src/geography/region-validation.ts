/**
 * Structural validation of region files. Used by tests and by the engine's region loader to
 * reject corrupted or incompatible map data with explicit, structured issues.
 */
import { ringSignedArea, vertexCount } from './geometry.ts';
import { REGION_SCHEMA_VERSION, type RegionFile } from '../types/region.ts';
import type { Bounds2, MultiPolygonRings } from '../types/geometry.ts';

export interface RegionIssue {
  readonly featureId: string | null;
  readonly code:
    | 'schemaVersion'
    | 'duplicateId'
    | 'nonFiniteCoordinate'
    | 'degenerateRing'
    | 'windingOrder'
    | 'bboxMismatch'
    | 'outsideRegion'
    | 'vertexNodesLength'
    | 'invalidNodeIndex'
    | 'endpointNotNode'
    | 'invalidHeight'
    | 'missingProvenance';
  readonly message: string;
}

const BBOX_EPS = 0.011;

function checkBbox(id: string, flats: readonly (readonly number[])[], bbox: Bounds2, issues: RegionIssue[]): void {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const f of flats) {
    for (let i = 0; i < f.length; i += 2) {
      const x = f[i] as number;
      const z = f[i + 1] as number;
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        issues.push({ featureId: id, code: 'nonFiniteCoordinate', message: `non-finite coordinate at index ${i}` });
        return;
      }
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  if (Math.abs(minX - bbox.minX) > BBOX_EPS || Math.abs(maxX - bbox.maxX) > BBOX_EPS || Math.abs(minZ - bbox.minZ) > BBOX_EPS || Math.abs(maxZ - bbox.maxZ) > BBOX_EPS) {
    issues.push({ featureId: id, code: 'bboxMismatch', message: 'bbox does not match geometry' });
  }
}

function checkPolygons(id: string, polygons: MultiPolygonRings, issues: RegionIssue[]): void {
  polygons.forEach((poly, pi) =>
    poly.forEach((ring, ri) => {
      if (vertexCount(ring) < 3 || ring.length % 2 !== 0) {
        issues.push({ featureId: id, code: 'degenerateRing', message: `polygon ${pi} ring ${ri} has fewer than 3 vertices` });
        return;
      }
      const area = ringSignedArea(ring);
      if ((ri === 0 && area <= 0) || (ri > 0 && area >= 0)) {
        issues.push({ featureId: id, code: 'windingOrder', message: `polygon ${pi} ring ${ri} has wrong winding (outer CCW, holes CW)` });
      }
    }),
  );
}

function within(b: Bounds2, outer: Bounds2, eps = BBOX_EPS): boolean {
  return b.minX >= outer.minX - eps && b.maxX <= outer.maxX + eps && b.minZ >= outer.minZ - eps && b.maxZ <= outer.maxZ + eps;
}

/** Validate a parsed region file. Returns an empty array when the file is valid. */
export function validateRegionFile(region: RegionFile): RegionIssue[] {
  const issues: RegionIssue[] = [];
  if (region.schemaVersion !== REGION_SCHEMA_VERSION) {
    issues.push({ featureId: null, code: 'schemaVersion', message: `expected schema ${REGION_SCHEMA_VERSION}, got ${String(region.schemaVersion)}` });
    return issues;
  }
  const square = region.bounds.local;
  const ids = new Set<string>();
  const seen = (id: string) => {
    if (ids.has(id)) issues.push({ featureId: id, code: 'duplicateId', message: 'duplicate feature id' });
    ids.add(id);
  };

  for (const b of region.buildings) {
    seen(b.id);
    checkPolygons(b.id, b.polygons, issues);
    checkBbox(b.id, b.polygons.flat(), b.bbox, issues);
    if (!(b.height > 0) || b.minHeight < 0 || b.minHeight >= b.height) {
      issues.push({ featureId: b.id, code: 'invalidHeight', message: `height ${b.height}, minHeight ${b.minHeight}` });
    }
    if (b.heightSource === 'estimated' && !b.flags.includes('heightEstimated')) {
      issues.push({ featureId: b.id, code: 'missingProvenance', message: 'estimated height without heightEstimated flag' });
    }
  }
  for (const a of [...region.greenAreas, ...region.waterAreas, ...region.landUse]) {
    seen(a.id);
    checkPolygons(a.id, a.polygons, issues);
    checkBbox(a.id, a.polygons.flat(), a.bbox, issues);
    if (!within(a.bbox, square)) issues.push({ featureId: a.id, code: 'outsideRegion', message: 'clipped area extends outside region' });
  }
  for (const l of [...region.waterways, ...region.railways]) {
    seen(l.id);
    checkBbox(l.id, [l.polyline], l.bbox, issues);
    if (!within(l.bbox, square)) issues.push({ featureId: l.id, code: 'outsideRegion', message: 'line extends outside region' });
  }
  for (const r of region.roads) {
    seen(r.id);
    checkBbox(r.id, [r.polyline], r.bbox, issues);
    if (!within(r.bbox, square)) issues.push({ featureId: r.id, code: 'outsideRegion', message: 'road extends outside region' });
    const n = vertexCount(r.polyline);
    if (r.vertexNodes.length !== n) {
      issues.push({ featureId: r.id, code: 'vertexNodesLength', message: `${r.vertexNodes.length} node refs for ${n} vertices` });
      continue;
    }
    r.vertexNodes.forEach((ni, vi) => {
      if (ni === -1) return;
      const node = region.roadNodes[ni];
      if (!Number.isInteger(ni) || node === undefined) {
        issues.push({ featureId: r.id, code: 'invalidNodeIndex', message: `vertex ${vi} references node ${ni}` });
      } else if (Math.abs(node.x - (r.polyline[2 * vi] as number)) > 0.011 || Math.abs(node.z - (r.polyline[2 * vi + 1] as number)) > 0.011) {
        issues.push({ featureId: r.id, code: 'invalidNodeIndex', message: `vertex ${vi} does not coincide with node ${ni}` });
      }
    });
    if (r.vertexNodes[0] === -1 || r.vertexNodes[n - 1] === -1) {
      issues.push({ featureId: r.id, code: 'endpointNotNode', message: 'road endpoints must be network nodes' });
    }
    if (r.widthSource === 'estimated' && !r.flags.includes('widthEstimated')) {
      issues.push({ featureId: r.id, code: 'missingProvenance', message: 'estimated width without widthEstimated flag' });
    }
  }
  for (const p of region.pois) {
    seen(p.id);
    if (!within({ minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z }, square)) issues.push({ featureId: p.id, code: 'outsideRegion', message: 'poi outside region' });
  }
  return issues;
}
