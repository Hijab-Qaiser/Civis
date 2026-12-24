/**
 * Generates the curated, fictional gameplay sites for each region from the mapped data:
 *  - intervention zones: rectangles where no buildings, roads, water, parks or restricted land
 *    use are mapped (checked exactly against the geometry, not just the cell grid);
 *  - proposed road links: short straight links between existing road nodes that would remove a
 *    long detour, avoiding mapped buildings, water, parks, railways and at-grade crossings.
 *
 * Usage: npx tsx scripts/design-sites.ts
 * Output: packages/engine/src/scenarios/sites/<regionId>.sites.json (review before committing).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRegionContext,
  ringArea,
  ringOverlapsMultiPolygon,
  ringPolylineDistance,
  roundFlat,
  segmentIntersection,
  shortestDistances,
  pointInMultiPolygon,
  MAIN_CLASSES,
  PROPOSED_ROAD_NOTE,
  ZONE_NOTE,
  type DatasetManifest,
  type InterventionZone,
  type ProposedRoad,
  type RegionFile,
  type RegionSites,
} from '../packages/engine/src/index.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESTRICTED_LANDUSE = ['religious'] as const;
const RESTRICTED_GREEN = ['cemetery'] as const;
const MAX_ZONES = 10;
const MAX_LINKS = 5;
/** Zones reserved beside at-grade main roads (edge within 15 m), when the map has room. */
const ROADSIDE_ZONES = 4;

function zonesFor(region: RegionFile, manifest: DatasetManifest): InterventionZone[] {
  const ctx = buildRegionContext(manifest, region);
  const g = ctx.grid;
  const free = g.cells.map(
    (c) =>
      c.building === 0 && c.road === 0 && c.water === 0 && c.green === 0 &&
      (c.landUse === null || !(RESTRICTED_LANDUSE as readonly string[]).includes(c.landUse)) &&
      c.col > 0 && c.row > 0 && c.col < g.cols - 1 && c.row < g.rows - 1,
  );
  const isFree = (col: number, row: number) => col >= 0 && row >= 0 && col < g.cols && row < g.rows && free[row * g.cols + col] === true;

  const inset = 0.5;
  const ringOf = (col: number, row: number, size: number) => {
    const x0 = g.bounds.minX + col * g.cellSize + inset;
    const z0 = g.bounds.minZ + row * g.cellSize + inset;
    const x1 = x0 + size * g.cellSize - 2 * inset;
    const z1 = z0 + size * g.cellSize - 2 * inset;
    return { ring: roundFlat([x0, z1, x1, z1, x1, z0, x0, z0]), box: { minX: x0, minZ: z0, maxX: x1, maxZ: z1 } }; // CCW from above (z = south)
  };

  // Candidate squares of 4, 3 and 2 cells, with their edge distance to an at-grade main road.
  const candidates: { col: number; row: number; size: number; score: number; mainEdgeM: number }[] = [];
  for (const size of [4, 3, 2]) {
    for (let row = 0; row + size <= g.rows; row++) {
      for (let col = 0; col + size <= g.cols; col++) {
        let ok = true;
        for (let r = row; r < row + size && ok; r++) for (let c = col; c < col + size && ok; c++) ok = isFree(c, r);
        if (!ok) continue;
        const { ring, box } = ringOf(col, row, size);
        let mainEdgeM = Infinity;
        for (const road of ctx.roadIndex.query({ minX: box.minX - 150, minZ: box.minZ - 150, maxX: box.maxX + 150, maxZ: box.maxZ + 150 })) {
          if (!MAIN_CLASSES.has(road.roadClass) || road.tunnel || road.bridge) continue;
          mainEdgeM = Math.min(mainEdgeM, ringPolylineDistance(ring, road.polyline) - road.width / 2);
        }
        const cx = (box.minX + box.maxX) / 2;
        const cz = (box.minZ + box.maxZ) / 2;
        candidates.push({ col, row, size, mainEdgeM, score: size * 10 - Math.min(mainEdgeM, 200) / 20 - Math.hypot(cx, cz) / 200 });
      }
    }
  }
  // First reserve up to ROADSIDE_ZONES zones beside main roads (transit stations and depots
  // need road access), then fill the rest by size and centrality.
  const roadside = candidates.filter((c) => c.mainEdgeM <= 15).sort((a, b) => b.size - a.size || a.mainEdgeM - b.mainEdgeM || a.row - b.row || a.col - b.col);
  const rest = [...candidates].sort((a, b) => b.score - a.score || a.row - b.row || a.col - b.col);
  const chosen: InterventionZone[] = [];
  const taken = new Set<number>();
  const tryTake = (cand: (typeof candidates)[number]): boolean => {
    for (let r = cand.row - 2; r < cand.row + cand.size + 2; r++) for (let c = cand.col - 2; c < cand.col + cand.size + 2; c++) if (taken.has(r * g.cols + c)) return false;
    const { ring, box } = ringOf(cand.col, cand.row, cand.size);
    // Exact checks against mapped geometry.
    if (ctx.buildingIndex.query(box).some((b) => ringOverlapsMultiPolygon(ring, b.polygons))) return false;
    if (ctx.areaIndex.query(box).some((a) => (a.kind !== 'landuse' || (RESTRICTED_LANDUSE as readonly string[]).includes(a.category)) && ringOverlapsMultiPolygon(ring, a.polygons))) return false;
    if (ctx.roadIndex.query(box).some((r) => !r.tunnel && ringPolylineDistance(ring, r.polyline) < r.width / 2 + 1)) return false;
    if (region.railways.some((r) => !r.tunnel && ringPolylineDistance(ring, r.polyline) < 6)) return false;
    for (let r = cand.row; r < cand.row + cand.size; r++) for (let c = cand.col; c < cand.col + cand.size; c++) taken.add(r * g.cols + c);
    const letter = String.fromCharCode(65 + chosen.length);
    chosen.push({
      id: `${region.regionId}-zone-${letter.toLowerCase()}`,
      name: `Intervention zone ${letter}`,
      kinds: cand.size >= 3 ? ['large', 'general'] : ['general'],
      polygon: ring,
      areaM2: Math.round(ringArea(ring)),
      fictional: true,
      note: ZONE_NOTE,
    });
    return true;
  };
  let roadsideTaken = 0;
  for (const cand of roadside) if (roadsideTaken < ROADSIDE_ZONES && tryTake(cand)) roadsideTaken++;
  for (const cand of rest) if (chosen.length < MAX_ZONES) tryTake(cand);
  return chosen;
}

function segmentBlocked(region: RegionFile, ax: number, az: number, bx: number, bz: number, endNodes: Set<number>): boolean {
  const seg = [ax, az, bx, bz];
  const hitsRing = (ring: readonly number[]) => {
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      if (segmentIntersection(ax, az, bx, bz, ring[i] as number, ring[i + 1] as number, ring[j] as number, ring[j + 1] as number)) return true;
    }
    return false;
  };
  const segBox = { minX: Math.min(ax, bx) - 4, minZ: Math.min(az, bz) - 4, maxX: Math.max(ax, bx) + 4, maxZ: Math.max(az, bz) + 4 };
  for (const b of region.buildings) {
    if (b.bbox.maxX < segBox.minX || b.bbox.minX > segBox.maxX || b.bbox.maxZ < segBox.minZ || b.bbox.minZ > segBox.maxZ) continue;
    // 3 m clearance either side of the link centreline (a narrow two-lane street).
    for (const p of b.polygons) for (const r of p) if (hitsRing(r) || ringPolylineDistance(r, seg) < 3) return true;
  }
  for (const a of [...region.waterAreas, ...region.greenAreas]) {
    if (pointInMultiPolygon((ax + bx) / 2, (az + bz) / 2, a.polygons)) return true;
    for (const p of a.polygons) for (const r of p) if (hitsRing(r)) return true;
  }
  for (const l of region.railways) if (!l.tunnel && ringPolylineDistance(seg, l.polyline) < 4) return true;
  for (const road of region.roads) {
    if (road.tunnel) continue;
    const touchesEnd = road.vertexNodes.some((n) => endNodes.has(n));
    for (let i = 0; i + 3 < road.polyline.length; i += 2) {
      const hit = segmentIntersection(ax, az, bx, bz, road.polyline[i] as number, road.polyline[i + 1] as number, road.polyline[i + 2] as number, road.polyline[i + 3] as number);
      if (hit && !(touchesEnd && (hit.t < 0.02 || hit.t > 0.98))) return true;
    }
  }
  return false;
}

/**
 * Link end nodes must be ordinary at-grade nodes: not on a region edge, not a suspect
 * mixed-level node, and not touched by any bridge, tunnel, ramp, motorway or non-zero layer
 * road (a new street cannot join a flyover mid-span). Pairs whose two roads share a name are
 * skipped so that the two carriageways of one dual road are never "linked".
 */
function linksFor(region: RegionFile, manifest: DatasetManifest): ProposedRoad[] {
  const ctx = buildRegionContext(manifest, region);
  const graph = ctx.baseGraph;
  const degree = graph.adjacency.map((e) => e.length);
  const banned = new Set<number>();
  const names = new Map<number, Set<string>>();
  const onMain = new Set<number>();
  const onPublicStreet = new Set<number>();
  const PUBLIC_STREETS = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']);
  for (const r of region.roads) {
    const elevated = r.bridge || r.tunnel || r.isLink || r.layer !== 0 || r.roadClass === 'motorway';
    for (const n of r.vertexNodes) {
      if (n === -1) continue;
      if (elevated) banned.add(n);
      if (PUBLIC_STREETS.has(r.roadClass) && r.tags['access'] !== 'private' && r.tags['access'] !== 'no') onPublicStreet.add(n);
      if (MAIN_CLASSES.has(r.roadClass)) onMain.add(n);
      if (r.name) (names.get(n) ?? names.set(n, new Set()).get(n))?.add(r.name);
    }
  }
  const nodes = region.roadNodes
    .map((n, i) => ({ ...n, i }))
    .filter((n) => !n.boundary && !banned.has(n.i) && onPublicStreet.has(n.i) && !n.flags.includes('suspectLevelConnection') && (degree[n.i] ?? 0) > 0);
  const distFrom = new Map(nodes.map((n) => [n.i, shortestDistances(graph, n.i)]));
  const candidates: { a: number; b: number; straight: number; network: number; score: number }[] = [];
  for (const a of nodes) {
    for (const b of nodes) {
      if (b.i <= a.i) continue;
      const straight = Math.hypot(a.x - b.x, a.z - b.z);
      if (straight < 60 || straight > 260) continue;
      const na = names.get(a.i);
      const nb = names.get(b.i);
      if (na && nb && [...na].some((s) => nb.has(s))) continue;
      // Better of the two directions, so one-way streets do not fake a detour.
      const network = Math.min((distFrom.get(a.i) as Float64Array)[b.i] as number, (distFrom.get(b.i) as Float64Array)[a.i] as number);
      if (!Number.isFinite(network) || network < straight * 2.5) continue;
      const score = (network - straight) / straight + (onMain.has(a.i) ? 1 : 0) + (onMain.has(b.i) ? 1 : 0);
      candidates.push({ a: a.i, b: b.i, straight, network, score });
    }
  }
  candidates.sort((p, q) => q.score - p.score || p.a - q.a || p.b - q.b);
  const chosen: ProposedRoad[] = [];
  for (const c of candidates) {
    if (chosen.length >= MAX_LINKS) break;
    const A = region.roadNodes[c.a];
    const B = region.roadNodes[c.b];
    if (!A || !B) continue;
    if (chosen.some((p) => {
      const pa = region.roadNodes[p.fromNode];
      const pb = region.roadNodes[p.toNode];
      return !pa || !pb || Math.hypot((pa.x + pb.x) / 2 - (A.x + B.x) / 2, (pa.z + pb.z) / 2 - (A.z + B.z) / 2) < 200;
    })) continue;
    if (segmentBlocked(region, A.x, A.z, B.x, B.z, new Set([c.a, c.b]))) continue;
    const n = chosen.length + 1;
    chosen.push({
      id: `${region.regionId}-link-${n}`,
      name: `Proposed link ${n}`,
      fromNode: c.a,
      toNode: c.b,
      polyline: [A.x, A.z, B.x, B.z],
      lengthM: Math.round(c.straight * 10) / 10,
      roadClass: onMain.has(c.a) && onMain.has(c.b) ? 'tertiary' : 'residential',
      currentNetworkDistanceM: Number.isFinite(c.network) ? Math.round(c.network) : null,
      fictional: true,
      note: PROPOSED_ROAD_NOTE,
    });
  }
  return chosen;
}

const manifest = JSON.parse(readFileSync(path.join(ROOT, 'data/lahore/manifest.json'), 'utf8')) as DatasetManifest;
const outDir = path.join(ROOT, 'packages/engine/src/scenarios/sites');
mkdirSync(outDir, { recursive: true });
for (const entry of manifest.regions) {
  const region = JSON.parse(readFileSync(path.join(ROOT, 'data/lahore', entry.file), 'utf8')) as RegionFile;
  const sites: RegionSites = {
    regionId: region.regionId,
    datasetVersion: region.datasetVersion,
    zones: zonesFor(region, manifest),
    proposedRoads: linksFor(region, manifest),
    restricted: { landUse: [...RESTRICTED_LANDUSE], greenCategories: [...RESTRICTED_GREEN] },
  };
  writeFileSync(path.join(outDir, `${region.regionId}.sites.json`), `${JSON.stringify(sites, null, 1)}\n`);
  const mainEdge = (ring: readonly number[]) => Math.min(...region.roads.filter((r) => MAIN_CLASSES.has(r.roadClass) && !r.tunnel && !r.bridge).map((r) => ringPolylineDistance(ring, r.polyline) - r.width / 2));
  const beside = sites.zones.filter((z) => mainEdge(z.polygon) <= 15).length;
  console.log(`${region.regionId}: ${sites.zones.length} zones (${sites.zones.filter((z) => z.kinds.includes('large')).length} large, ${beside} within 15 m of a main road), ${sites.proposedRoads.length} proposed links`);
  for (const l of sites.proposedRoads) console.log(`   ${l.id}: ${l.lengthM} m straight vs ${l.currentNetworkDistanceM ?? '∞'} m by road (${l.roadClass})`);
}
