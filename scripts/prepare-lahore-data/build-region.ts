/**
 * Pure transform: extracted OSM GeoJSON features + route relations -> RegionFile.
 *
 * Steps: classify features, project WGS84 -> UTM 43N -> local metres, clean and orient rings,
 * simplify within documented tolerances, keep whole buildings that touch the region square,
 * clip roads / areas / waterways to the square, build road topology, and attach provenance.
 */
import * as pcNs from 'polygon-clipping';
import {
  boundsContainPoint,
  boundsIntersect,
  boundsOf,
  classifyHighway,
  clipPolylineToBounds,
  createLocalProjection,
  isBridge,
  isOneway,
  isTunnel,
  multiPolygonArea,
  orientPolygon,
  originForCenter,
  parseLayer,
  pickVertices,
  pointInMultiPolygon,
  pointInRing,
  polylineLength,
  removeDuplicateVertices,
  resolveBuildingHeight,
  resolveRoadWidth,
  ringArea,
  roundFlat,
  simplifyPolylineIndices,
  simplifyRing,
  unionBounds,
  REGION_SCHEMA_VERSION,
  type Bounds2,
  type BuildingFeature,
  type GreenAreaFeature,
  type GreenCategory,
  type LandUseCategory,
  type LandUseFeature,
  type LocalProjection,
  type LodTier,
  type LonLat,
  type OsmSourceRef,
  type PointOfInterest,
  type QualityFlag,
  type RailwayFeature,
  type RegionFile,
  type RegionStats,
  type RoadFeature,
  type TransitRoute,
  type WaterAreaFeature,
  type WaterwayFeature,
} from '../../packages/engine/src/index.ts';
import { KEPT_TAGS, SIMPLIFY_TOLERANCE_M, type RegionConfig } from './config.ts';
import type { OsmGeoJsonFeature, Position, RouteRelation } from './parse.ts';
import { splitProperties } from './parse.ts';
import { buildRoadNetwork, effectiveLevel, type RawWay } from './road-network.ts';

type PcModule = typeof pcNs;
const pc: PcModule = 'default' in pcNs ? (pcNs as unknown as { default: PcModule }).default : pcNs;

const MIN_RING_AREA_M2 = 0.5;

export interface SourceSample {
  readonly featureId: string;
  readonly kind: 'building' | 'road';
  /** Original OSM vertex in WGS84 (before projection, simplification and rounding). */
  readonly lonLat: LonLat;
}

export interface BuildRegionInput {
  readonly config: RegionConfig;
  readonly datasetVersion: string;
  readonly features: readonly OsmGeoJsonFeature[];
  readonly relations: readonly RouteRelation[];
}

export interface BuildRegionResult {
  readonly region: RegionFile;
  readonly samples: SourceSample[];
  readonly warnings: string[];
}

export function featureId(type: OsmSourceRef['type'], id: number, piece?: number): string {
  const base = `osm:${type[0]}${id}`;
  return piece === undefined ? base : `${base}:p${piece}`;
}

function keepTags(tags: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(tags).sort()) if (KEPT_TAGS.has(k)) out[k] = tags[k] as string;
  return out;
}

function nameOf(tags: Readonly<Record<string, string>>): string | null {
  return tags['name:en'] ?? tags['name'] ?? null;
}

export function regionSquare(sizeM: number): Bounds2 {
  const h = sizeM / 2;
  return { minX: -h, minZ: -h, maxX: h, maxZ: h };
}

function projectFlat(coords: readonly Position[], proj: LocalProjection): number[] {
  const out: number[] = [];
  for (const [lon, lat] of coords) {
    const p = proj.toLocal([lon, lat]);
    out.push(p.x, p.z);
  }
  return out;
}

function polygonsOf(f: OsmGeoJsonFeature): Position[][][] | null {
  if (f.geometry.type === 'Polygon') return [f.geometry.coordinates];
  if (f.geometry.type === 'MultiPolygon') return f.geometry.coordinates;
  return null;
}

interface CleanPolygons {
  polygons: number[][][];
  simplified: boolean;
}

/** Project, de-duplicate, simplify, drop degenerate rings and orient. Unrounded. */
function cleanPolygons(src: Position[][][], proj: LocalProjection, tolerance: number): CleanPolygons {
  let simplified = false;
  const polygons: number[][][] = [];
  for (const poly of src) {
    const rings: number[][] = [];
    poly.forEach((ring, ri) => {
      const flat = removeDuplicateVertices(projectFlat(ring, proj), true, 1e-4);
      if (flat.length < 6 || ringArea(flat) < MIN_RING_AREA_M2) return;
      const s = simplifyRing(flat, tolerance);
      if (s.length < flat.length) simplified = true;
      if (ri === 0 || rings.length > 0) rings.push(s);
    });
    if (rings.length > 0) polygons.push(orientPolygon(rings));
  }
  return { polygons, simplified };
}

function roundPolygons(polygons: readonly (readonly (readonly number[])[])[]): number[][][] {
  return polygons.map((p) => p.map((r) => roundFlat(r)));
}

function polygonsBounds(polygons: readonly (readonly (readonly number[])[])[]): Bounds2 {
  return boundsOf(...polygons.flatMap((p) => p));
}

function touchesSquare(polygons: number[][][], square: Bounds2): boolean {
  for (const p of polygons) {
    const outer = p[0] as number[];
    for (let i = 0; i < outer.length; i += 2) if (boundsContainPoint(square, outer[i] as number, outer[i + 1] as number)) return true;
  }
  const corners: [number, number][] = [
    [square.minX, square.minZ],
    [square.maxX, square.minZ],
    [square.maxX, square.maxZ],
    [square.minX, square.maxZ],
  ];
  return corners.some(([x, z]) => pointInMultiPolygon(x, z, polygons));
}

function boundsWithin(inner: Bounds2, outer: Bounds2): boolean {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ;
}

/** Clip polygons to the square with polygon-clipping (robust for concave shapes and holes). */
function clipPolygons(polygons: number[][][], square: Bounds2): { polygons: number[][][]; clipped: boolean } {
  const b = polygonsBounds(polygons);
  if (boundsWithin(b, square)) return { polygons, clipped: false };
  const toPairs = (r: number[]): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < r.length; i += 2) out.push([r[i] as number, r[i + 1] as number]);
    out.push([r[0] as number, r[1] as number]);
    return out;
  };
  const geom = polygons.map((p) => p.map(toPairs));
  const sq: [number, number][][] = [
    [
      [square.minX, square.minZ],
      [square.maxX, square.minZ],
      [square.maxX, square.maxZ],
      [square.minX, square.maxZ],
      [square.minX, square.minZ],
    ],
  ];
  const result = pc.intersection(geom, sq);
  const out: number[][][] = [];
  for (const poly of result) {
    const rings = poly
      .map((ring) => removeDuplicateVertices(ring.flat(), true, 1e-6))
      .filter((r, i) => r.length >= 6 && (i === 0 || ringArea(r) >= MIN_RING_AREA_M2));
    if (rings.length > 0 && ringArea(rings[0] as number[]) >= MIN_RING_AREA_M2) out.push(orientPolygon(rings));
  }
  return { polygons: out, clipped: true };
}

const GREEN_BY_LEISURE: Readonly<Record<string, GreenCategory>> = {
  park: 'park',
  garden: 'garden',
  playground: 'playground',
  pitch: 'pitch',
  recreation_ground: 'park',
  common: 'park',
  nature_reserve: 'wood',
};
const GREEN_BY_LANDUSE: Readonly<Record<string, GreenCategory>> = {
  grass: 'grass',
  meadow: 'grass',
  village_green: 'grass',
  recreation_ground: 'park',
  forest: 'wood',
  cemetery: 'cemetery',
  orchard: 'other_green',
  plant_nursery: 'other_green',
};
const GREEN_BY_NATURAL: Readonly<Record<string, GreenCategory>> = {
  wood: 'wood',
  scrub: 'other_green',
  grassland: 'grass',
  heath: 'other_green',
};

export function greenCategory(tags: Readonly<Record<string, string>>): GreenCategory | null {
  const l = tags['leisure'];
  if (l !== undefined && GREEN_BY_LEISURE[l]) return GREEN_BY_LEISURE[l] as GreenCategory;
  const lu = tags['landuse'];
  if (lu !== undefined && GREEN_BY_LANDUSE[lu]) return GREEN_BY_LANDUSE[lu] as GreenCategory;
  const n = tags['natural'];
  if (n !== undefined && GREEN_BY_NATURAL[n]) return GREEN_BY_NATURAL[n] as GreenCategory;
  if (tags['amenity'] === 'grave_yard') return 'cemetery';
  return null;
}

export function isWaterArea(tags: Readonly<Record<string, string>>): boolean {
  return (
    tags['natural'] === 'water' ||
    tags['water'] !== undefined ||
    tags['landuse'] === 'reservoir' ||
    tags['landuse'] === 'basin' ||
    tags['waterway'] === 'riverbank' ||
    tags['leisure'] === 'swimming_pool'
  );
}

const LANDUSE_CATEGORY: Readonly<Record<string, LandUseCategory>> = {
  residential: 'residential',
  commercial: 'commercial',
  retail: 'retail',
  industrial: 'industrial',
  religious: 'religious',
  education: 'institutional',
  institutional: 'institutional',
  military: 'other',
  construction: 'other',
  railway: 'other',
  garages: 'other',
};
const INSTITUTIONAL_AMENITIES = new Set(['school', 'college', 'university', 'hospital', 'clinic', 'kindergarten', 'townhall', 'courthouse']);

export function landUseOf(tags: Readonly<Record<string, string>>): { category: LandUseCategory; value: string } | null {
  const lu = tags['landuse'];
  if (lu !== undefined && LANDUSE_CATEGORY[lu]) return { category: LANDUSE_CATEGORY[lu] as LandUseCategory, value: lu };
  const a = tags['amenity'];
  if (a !== undefined && INSTITUTIONAL_AMENITIES.has(a)) return { category: 'institutional', value: a };
  if (a === 'place_of_worship') return { category: 'religious', value: a };
  return null;
}

const POI_AMENITIES = new Set([
  'school',
  'college',
  'university',
  'kindergarten',
  'hospital',
  'clinic',
  'doctors',
  'pharmacy',
  'place_of_worship',
  'marketplace',
  'bus_station',
  'parking',
  'police',
  'fire_station',
  'library',
  'community_centre',
  'townhall',
  'post_office',
  'fuel',
  'bank',
  'toilets',
  'drinking_water',
]);

export function poiCategory(tags: Readonly<Record<string, string>>): string | null {
  if (tags['highway'] === 'bus_stop') return 'bus_stop';
  const pt = tags['public_transport'];
  if (pt === 'station') return 'transit_station';
  if (pt === 'platform' || pt === 'stop_position') return tags['bus'] === 'yes' || tags['highway'] === 'bus_stop' ? 'bus_stop' : 'transit_stop';
  if (tags['railway'] === 'station' || tags['railway'] === 'halt') return 'rail_station';
  if (tags['highway'] === 'traffic_signals') return 'traffic_signals';
  if (tags['highway'] === 'crossing' || tags['footway'] === 'crossing') return 'crossing';
  const a = tags['amenity'];
  if (a !== undefined && POI_AMENITIES.has(a)) return a;
  if (tags['shop'] === 'mall' || tags['shop'] === 'supermarket') return 'retail_hub';
  return null;
}

const RAILWAY_TYPES = new Set(['rail', 'light_rail', 'subway', 'tram', 'monorail', 'narrow_gauge']);
const WATERWAY_TYPES = new Set(['river', 'canal', 'drain', 'ditch', 'stream', 'brook']);
const TRANSIT_ROUTE_TYPES = new Set(['bus', 'minibus', 'trolleybus', 'share_taxi', 'light_rail', 'subway', 'train', 'tram', 'monorail']);

function lodFor(areaM2: number, height: number): LodTier {
  if (areaM2 >= 2000 || height >= 25) return 'landmark';
  if (areaM2 < 60) return 'minor';
  return 'standard';
}

function labelPoint(polygons: readonly (readonly (readonly number[])[])[]): [number, number] {
  let best: readonly number[] = [];
  let bestArea = -1;
  for (const p of polygons) {
    const outer = p[0] ?? [];
    const a = ringArea(outer);
    if (a > bestArea) {
      bestArea = a;
      best = outer;
    }
  }
  let sx = 0;
  let sz = 0;
  const n = best.length / 2;
  for (let i = 0; i < best.length; i += 2) {
    sx += best[i] as number;
    sz += best[i + 1] as number;
  }
  const cx = sx / n;
  const cz = sz / n;
  return pointInRing(cx, cz, best) ? [cx, cz] : [best[0] as number, best[1] as number];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildRegion(input: BuildRegionInput): BuildRegionResult {
  const { config } = input;
  const warnings: string[] = [];
  const samples: SourceSample[] = [];
  const origin = originForCenter(config.center);
  const proj = createLocalProjection(origin);
  const square = regionSquare(config.sizeM);

  const buildings: BuildingFeature[] = [];
  const greenAreas: GreenAreaFeature[] = [];
  const waterAreas: WaterAreaFeature[] = [];
  const landUse: LandUseFeature[] = [];
  const waterways: WaterwayFeature[] = [];
  const railways: RailwayFeature[] = [];
  const pois: PointOfInterest[] = [];
  const roadWays: { raw: RawWay; tags: Record<string, string> }[] = [];
  let buildingSampleCounter = 0;

  const sortedFeatures = [...input.features].sort((a, b) => {
    const pa = splitProperties(a.properties);
    const pb = splitProperties(b.properties);
    return pa.osmType.localeCompare(pb.osmType) || pa.osmId - pb.osmId || a.geometry.type.localeCompare(b.geometry.type);
  });

  for (const f of sortedFeatures) {
    const { tags, osmType, osmId, wayNodes } = splitProperties(f.properties);
    const source: OsmSourceRef = { type: osmType, id: osmId };
    const id = featureId(osmType, osmId);
    const polys = polygonsOf(f);

    if (polys) {
      // ---- Buildings: kept whole when they touch the square.
      if (tags['building'] !== undefined && tags['building'] !== 'no') {
        const clean = cleanPolygons(polys, proj, SIMPLIFY_TOLERANCE_M.building);
        if (clean.polygons.length > 0 && touchesSquare(clean.polygons, square)) {
          const polygons = roundPolygons(clean.polygons);
          const bbox = polygonsBounds(polygons);
          const h = resolveBuildingHeight(tags);
          const areaM2 = round2(multiPolygonArea(polygons));
          const flags: QualityFlag[] = [...h.flags];
          if (!boundsWithin(bbox, square)) flags.push('crossesRegionBoundary');
          if (clean.simplified) flags.push('simplified');
          buildings.push({
            kind: 'building',
            id,
            source,
            bbox,
            tags: keepTags(tags),
            flags,
            polygons,
            height: h.height,
            minHeight: h.minHeight,
            heightSource: h.heightSource,
            levels: h.levels,
            buildingType: tags['building'] ?? 'yes',
            areaM2,
            lod: lodFor(areaM2, h.height),
            name: nameOf(tags),
          });
          if (buildingSampleCounter++ % 5 === 0) {
            const outer = polys[0]?.[0] ?? [];
            for (const k of [0, Math.floor(outer.length / 2)]) {
              const p = outer[k];
              if (p) samples.push({ featureId: id, kind: 'building', lonLat: [p[0], p[1]] });
            }
          }
        }
      } else {
        // ---- Green, water and land-use areas: clipped to the square.
        const green = greenCategory(tags);
        const water = isWaterArea(tags);
        const lu = green === null && !water ? landUseOf(tags) : null;
        if (green !== null || water || lu !== null) {
          const clean = cleanPolygons(polys, proj, SIMPLIFY_TOLERANCE_M.area);
          if (clean.polygons.length > 0 && boundsIntersect(polygonsBounds(clean.polygons), square)) {
            let clipped: { polygons: number[][][]; clipped: boolean };
            try {
              clipped = clipPolygons(clean.polygons, square);
            } catch (e) {
              warnings.push(`${id}: polygon clipping failed (${(e as Error).message}); feature skipped`);
              clipped = { polygons: [], clipped: true };
            }
            if (clipped.polygons.length > 0) {
              const polygons = roundPolygons(clipped.polygons);
              const flags: QualityFlag[] = [];
              if (clipped.clipped) flags.push('clippedToRegion');
              if (clean.simplified) flags.push('simplified');
              const base = { id, source, bbox: polygonsBounds(polygons), tags: keepTags(tags), flags, polygons, areaM2: round2(multiPolygonArea(polygons)), name: nameOf(tags) };
              if (green !== null) greenAreas.push({ kind: 'green', category: green, ...base });
              else if (water) waterAreas.push({ kind: 'water', ...base });
              else if (lu !== null) landUse.push({ kind: 'landuse', category: lu.category, value: lu.value, ...base });
            }
          }
        }
      }
      // ---- Area POIs (e.g. a hospital campus or school building).
      const cat = poiCategory(tags);
      if (cat !== null) {
        const clean = cleanPolygons(polys, proj, SIMPLIFY_TOLERANCE_M.area);
        if (clean.polygons.length > 0) {
          const [x, z] = labelPoint(clean.polygons);
          if (boundsContainPoint(square, x, z)) {
            pois.push({ kind: 'poi', id: `${id}:poi`, source, bbox: { minX: round2(x), minZ: round2(z), maxX: round2(x), maxZ: round2(z) }, tags: keepTags(tags), flags: [], category: cat, x: round2(x), z: round2(z), name: nameOf(tags) });
          }
        }
      }
      continue;
    }

    if (f.geometry.type === 'Point') {
      const cat = poiCategory(tags);
      if (cat === null) continue;
      const [lon, lat] = f.geometry.coordinates;
      const p = proj.toLocal([lon, lat]);
      if (!boundsContainPoint(square, p.x, p.z)) continue;
      const x = round2(p.x);
      const z = round2(p.z);
      pois.push({ kind: 'poi', id, source, bbox: { minX: x, minZ: z, maxX: x, maxZ: z }, tags: keepTags(tags), flags: [], category: cat, x, z, name: nameOf(tags) });
      continue;
    }

    if (f.geometry.type !== 'LineString') continue;
    const coords = f.geometry.coordinates;
    const highway = classifyHighway(tags['highway']);
    if (highway !== null && tags['area'] !== 'yes') {
      if (wayNodes === null || wayNodes.length !== coords.length) {
        warnings.push(`${id}: missing or inconsistent @way_nodes; road skipped`);
        continue;
      }
      let flat = projectFlat(coords, proj);
      let nodeIds = [...wayNodes];
      if (tags['oneway'] === '-1') {
        // Normalise reverse one-ways so the polyline direction is the travel direction.
        const rev: number[] = [];
        for (let i = flat.length - 2; i >= 0; i -= 2) rev.push(flat[i] as number, flat[i + 1] as number);
        flat = rev;
        nodeIds = nodeIds.reverse();
      }
      const layerTag = tags['layer'] !== undefined ? parseLayer(tags['layer']) : null;
      roadWays.push({ raw: { osmId, coords: flat, nodeIds, level: effectiveLevel(layerTag, isBridge(tags), isTunnel(tags)) }, tags });
      continue;
    }

    const rail = tags['railway'];
    const waterway = tags['waterway'];
    const isRail = rail !== undefined && RAILWAY_TYPES.has(rail);
    const isWaterway = waterway !== undefined && WATERWAY_TYPES.has(waterway);
    if (!isRail && !isWaterway) continue;
    const flat = removeDuplicateVertices(projectFlat(coords, proj), false, 1e-4);
    const pieces = clipPolylineToBounds(flat, square);
    pieces.forEach((piece, k) => {
      const pf = roundFlat(piece.flatMap((v) => [v.x, v.z]));
      const keep = simplifyPolylineIndices(pf, SIMPLIFY_TOLERANCE_M.line);
      const polyline = pickVertices(pf, keep);
      const flags: QualityFlag[] = [];
      if (pieces.length > 1 || piece.some((v) => v.source === null)) flags.push('clippedToRegion');
      if (keep.length < piece.length) flags.push('simplified');
      const pid = pieces.length > 1 ? featureId(osmType, osmId, k) : id;
      const base = { id: pid, source, bbox: boundsOf(polyline), tags: keepTags(tags), flags, polyline, name: nameOf(tags), tunnel: isTunnel(tags) };
      if (isRail) {
        railways.push({ kind: 'railway', railwayType: rail as string, layer: parseLayer(tags['layer']), bridge: isBridge(tags), ...base });
      } else {
        waterways.push({ kind: 'waterway', waterwayType: waterway as string, ...base });
      }
    });
  }

  // ---- Roads and topology.
  const tagsByWay = new Map(roadWays.map((w) => [w.raw.osmId, w.tags]));
  const network = buildRoadNetwork(
    roadWays.map((w) => w.raw),
    square,
    SIMPLIFY_TOLERANCE_M.line,
  );
  const roads: RoadFeature[] = network.pieces.map((piece) => {
    const tags = tagsByWay.get(piece.way.osmId) as Record<string, string>;
    const cls = classifyHighway(tags['highway']);
    if (cls === null) throw new Error('unreachable: road without class');
    const width = resolveRoadWidth(cls.roadClass, cls.isLink, tags);
    const flags: QualityFlag[] = [...width.flags];
    if (piece.clipped) flags.push('clippedToRegion');
    if (piece.simplified) flags.push('simplified');
    const id = piece.pieceCount > 1 ? featureId('way', piece.way.osmId, piece.pieceIndex) : featureId('way', piece.way.osmId);
    return {
      kind: 'road',
      id,
      source: { type: 'way', id: piece.way.osmId },
      bbox: boundsOf(piece.polyline),
      tags: keepTags(tags),
      flags,
      roadClass: cls.roadClass,
      isLink: cls.isLink,
      name: nameOf(tags),
      polyline: piece.polyline,
      vertexNodes: piece.vertexNodes,
      width: width.width,
      widthSource: width.widthSource,
      lanes: width.lanes,
      oneway: isOneway(tags, cls.roadClass),
      layer: parseLayer(tags['layer']),
      bridge: isBridge(tags),
      tunnel: isTunnel(tags),
      lengthM: round2(polylineLength(piece.polyline)),
    };
  });
  for (const nid of network.suspectNodeIds) warnings.push(`node ${nid}: shared mid-way by roads on different levels; not treated as a junction`);
  // Road source samples: original vertices inside the square, every 4th road.
  roadWays.forEach((w, i) => {
    if (i % 4 !== 0) return;
    const ids = roads.filter((r) => r.source.id === w.raw.osmId);
    if (ids.length === 0) return;
    const f = input.features.find((ff) => ff.properties['@type'] === 'way' && Number(ff.properties['@id']) === w.raw.osmId && ff.geometry.type === 'LineString');
    if (!f || f.geometry.type !== 'LineString') return;
    for (const p of f.geometry.coordinates) {
      const lp = proj.toLocal([p[0], p[1]]);
      if (boundsContainPoint(square, lp.x, lp.z)) {
        samples.push({ featureId: (ids[0] as RoadFeature).id, kind: 'road', lonLat: [p[0], p[1]] });
        break;
      }
    }
  });

  // ---- Transit routes.
  const featuresByWay = new Map<number, string[]>();
  for (const f of [...roads, ...railways]) {
    const list = featuresByWay.get(f.source.id) ?? [];
    list.push(f.id);
    featuresByWay.set(f.source.id, list);
  }
  const poiByNode = new Map(pois.filter((p) => p.source.type === 'node').map((p) => [p.source.id, p.id]));
  const transitRoutes: TransitRoute[] = [];
  for (const rel of [...input.relations].sort((a, b) => a.id - b.id)) {
    const mode = rel.tags['route'];
    if (rel.tags['type'] !== 'route' || mode === undefined || !TRANSIT_ROUTE_TYPES.has(mode)) continue;
    const featureIds = rel.members.filter((m) => m.type === 'way').flatMap((m) => featuresByWay.get(m.id) ?? []);
    const stopIds = rel.members.filter((m) => m.type === 'node').flatMap((m) => {
      const pid = poiByNode.get(m.id);
      return pid === undefined ? [] : [pid];
    });
    if (featureIds.length === 0 && stopIds.length === 0) continue;
    transitRoutes.push({ id: featureId('relation', rel.id), source: { type: 'relation', id: rel.id }, mode, ref: rel.tags['ref'] ?? null, name: rel.tags['name:en'] ?? rel.tags['name'] ?? null, featureIds: [...new Set(featureIds)], stopIds: [...new Set(stopIds)] });
  }

  // ---- Bounds and stats.
  let contentBounds: Bounds2 = square;
  for (const f of [...buildings, ...roads, ...greenAreas, ...waterAreas, ...landUse, ...waterways, ...railways]) contentBounds = unionBounds(contentBounds, f.bbox);
  const countVertices = (flats: readonly (readonly number[])[]) => flats.reduce((s, f) => s + f.length / 2, 0);
  const vertices =
    countVertices(buildings.flatMap((b) => b.polygons.flat())) +
    countVertices(roads.map((r) => r.polyline)) +
    countVertices([...greenAreas, ...waterAreas, ...landUse].flatMap((a) => a.polygons.flat())) +
    countVertices([...waterways, ...railways].map((w) => w.polyline));
  const squareArea = config.sizeM * config.sizeM;
  const stats: RegionStats = {
    buildings: buildings.length,
    buildingsWithMappedHeight: buildings.filter((b) => b.heightSource !== 'estimated').length,
    buildingsWithHoles: buildings.filter((b) => b.polygons.some((p) => p.length > 1)).length,
    multipartBuildings: buildings.filter((b) => b.polygons.length > 1).length,
    roads: roads.length,
    roadLengthM: round2(roads.reduce((s, r) => s + r.lengthM, 0)),
    roadNodes: network.nodes.length,
    bridges: roads.filter((r) => r.bridge).length,
    tunnels: roads.filter((r) => r.tunnel).length,
    greenAreas: greenAreas.length,
    waterAreas: waterAreas.length,
    waterways: waterways.length,
    landUse: landUse.length,
    railways: railways.length,
    pois: pois.length,
    transitRoutes: transitRoutes.length,
    vertices,
    buildingFootprintCoverage: round2(buildings.reduce((s, b) => s + b.areaM2, 0) / squareArea),
  };

  const corners: LonLat[] = [
    [square.minX, square.maxZ],
    [square.maxX, square.maxZ],
    [square.maxX, square.minZ],
    [square.minX, square.minZ],
  ].map(([x, z]) => proj.toGeographic({ x: x as number, z: z as number }));
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
  const cornersLonLat = corners.map(([lon, lat]) => [r6(lon), r6(lat)] as const);

  const region: RegionFile = {
    schemaVersion: REGION_SCHEMA_VERSION,
    regionId: config.regionId,
    name: config.name,
    datasetVersion: input.datasetVersion,
    crs: {
      geographic: 'EPSG:4326',
      projected: 'EPSG:32643',
      projDefinition: '+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs +type=crs',
      originProjected: origin,
      originLonLat: [r6(proj.originLonLat[0]), r6(proj.originLonLat[1])],
      axes: { x: 'east', y: 'up', z: 'south' },
      unit: 'metre',
      gridConvergenceDeg: Math.round(proj.gridConvergenceDeg * 1e4) / 1e4,
    },
    bounds: {
      local: square,
      lonLat: {
        west: Math.min(...cornersLonLat.map((c) => c[0])),
        south: Math.min(...cornersLonLat.map((c) => c[1])),
        east: Math.max(...cornersLonLat.map((c) => c[0])),
        north: Math.max(...cornersLonLat.map((c) => c[1])),
      },
      cornersLonLat,
    },
    contentBounds,
    stats,
    buildings,
    roads,
    roadNodes: network.nodes,
    greenAreas,
    waterAreas,
    waterways,
    landUse,
    railways,
    pois,
    transitRoutes,
  };
  return { region, samples, warnings };
}

/** Lon/lat envelope (with margin) to pass to `osmium extract -b`. */
export function extractBBox(config: RegionConfig, marginM: number): [number, number, number, number] {
  const proj = createLocalProjection(originForCenter(config.center));
  const h = config.sizeM / 2 + marginM;
  const pts = [
    proj.toGeographic({ x: -h, z: -h }),
    proj.toGeographic({ x: h, z: -h }),
    proj.toGeographic({ x: h, z: h }),
    proj.toGeographic({ x: -h, z: h }),
  ];
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
  return [
    r6(Math.min(...pts.map((p) => p[0]))),
    r6(Math.min(...pts.map((p) => p[1]))),
    r6(Math.max(...pts.map((p) => p[0]))),
    r6(Math.max(...pts.map((p) => p[1]))),
  ];
}
