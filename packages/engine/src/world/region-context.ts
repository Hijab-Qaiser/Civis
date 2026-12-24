/**
 * Everything derived once from an immutable region file: projection, spatial indices, the
 * simulation cell grid, the road graph and baseline statistics. Built on region load and
 * shared (never copied) by every game state, save and undo snapshot.
 */
import { createLocalProjection, type LocalProjection } from '../geography/projection.ts';
import { validateRegionFile, type RegionIssue } from '../geography/region-validation.ts';
import type { Bounds2 } from '../types/geometry.ts';
import type {
  BuildingFeature,
  DatasetManifest,
  GreenAreaFeature,
  LandUseFeature,
  ManifestRegion,
  PointOfInterest,
  RegionFile,
  RoadFeature,
  WaterAreaFeature,
} from '../types/region.ts';
import { buildCellGrid, type CellGrid } from './cell-grid.ts';
import { buildDriveGraph, gatewayNodes, MAIN_CLASSES, type RoadGraph } from './road-graph.ts';
import { SpatialGrid } from './spatial-grid.ts';

export type MappedFeature =
  | BuildingFeature
  | RoadFeature
  | GreenAreaFeature
  | WaterAreaFeature
  | LandUseFeature
  | PointOfInterest
  | RegionFile['waterways'][number]
  | RegionFile['railways'][number];

export interface RegionBaselineStats {
  readonly areaM2: number;
  /** Σ lanes × length (km) of main roads (motorway..tertiary incl. links), surface or not. */
  readonly mainRoadLaneKm: number;
  readonly mainRoadKm: number;
  readonly roadSurfaceM2: number;
  readonly buildingFootprintM2: number;
  readonly greenAreaM2: number;
  readonly floorAreaM2: number;
}

export interface RegionContext {
  readonly manifest: DatasetManifest;
  readonly entry: ManifestRegion;
  readonly region: RegionFile;
  readonly projection: LocalProjection;
  readonly features: ReadonlyMap<string, MappedFeature>;
  readonly buildingIndex: SpatialGrid<BuildingFeature>;
  readonly roadIndex: SpatialGrid<RoadFeature>;
  readonly areaIndex: SpatialGrid<GreenAreaFeature | WaterAreaFeature | LandUseFeature>;
  readonly poiIndex: SpatialGrid<PointOfInterest>;
  readonly grid: CellGrid;
  readonly baseGraph: RoadGraph;
  readonly gateways: readonly number[];
  readonly stats: RegionBaselineStats;
  /** Time spent building this context (ms), for performance reporting. */
  readonly buildMs: number;
}

export class RegionDataError extends Error {
  override readonly name = 'RegionDataError';
  constructor(readonly issues: readonly RegionIssue[]) {
    super(`Region data failed validation: ${issues.slice(0, 3).map((i) => `${i.featureId ?? ''} ${i.message}`).join('; ')}`);
  }
}

/** Default lane counts when a road has no lanes tag (gameplay assumption). */
export function assumedLanes(road: RoadFeature): number {
  if (road.lanes !== null && road.lanes > 0) return road.lanes;
  switch (road.roadClass) {
    case 'motorway':
    case 'trunk':
      return road.oneway ? 3 : 6;
    case 'primary':
      return road.oneway ? 2 : 4;
    case 'secondary':
      return road.oneway ? 2 : 3;
    case 'tertiary':
      return road.oneway ? 1 : 2;
    default:
      return road.oneway ? 1 : 2;
  }
}

export function buildRegionContext(manifest: DatasetManifest, region: RegionFile, now: () => number = () => 0): RegionContext {
  const t0 = now();
  const entry = manifest.regions.find((r) => r.regionId === region.regionId);
  if (!entry) throw new RegionDataError([{ featureId: null, code: 'schemaVersion', message: `region ${region.regionId} is not in the manifest` }]);
  if (region.datasetVersion !== manifest.datasetVersion) {
    throw new RegionDataError([{ featureId: null, code: 'schemaVersion', message: `region dataset ${region.datasetVersion} does not match manifest ${manifest.datasetVersion}` }]);
  }
  const issues = validateRegionFile(region);
  if (issues.length > 0) throw new RegionDataError(issues);

  const index = <T extends { bbox: Bounds2 }>(items: readonly T[]) => {
    const g = new SpatialGrid<T>(region.contentBounds, 50);
    for (const f of items) g.insert(f, f.bbox);
    return g;
  };
  const features = new Map<string, MappedFeature>();
  for (const list of [region.buildings, region.roads, region.greenAreas, region.waterAreas, region.landUse, region.pois, region.waterways, region.railways] as readonly (readonly MappedFeature[])[]) {
    for (const f of list) features.set(f.id, f);
  }
  const roadIndex = new SpatialGrid<RoadFeature>(region.contentBounds, 50);
  for (const r of region.roads) {
    roadIndex.insert(r, { minX: r.bbox.minX - r.width / 2, minZ: r.bbox.minZ - r.width / 2, maxX: r.bbox.maxX + r.width / 2, maxZ: r.bbox.maxZ + r.width / 2 });
  }

  const grid = buildCellGrid(region);
  const b = region.bounds.local;
  const main = region.roads.filter((r) => MAIN_CLASSES.has(r.roadClass));
  const stats: RegionBaselineStats = {
    areaM2: (b.maxX - b.minX) * (b.maxZ - b.minZ),
    mainRoadLaneKm: main.reduce((s, r) => s + (assumedLanes(r) * r.lengthM) / 1000, 0),
    mainRoadKm: main.reduce((s, r) => s + r.lengthM / 1000, 0),
    roadSurfaceM2: grid.cells.reduce((s, c) => s + c.road * c.areaM2, 0),
    buildingFootprintM2: grid.cells.reduce((s, c) => s + c.building * c.areaM2, 0),
    greenAreaM2: grid.cells.reduce((s, c) => s + c.green * c.areaM2, 0),
    floorAreaM2: grid.cells.reduce((s, c) => s + c.floorAreaM2, 0),
  };

  return {
    manifest,
    entry,
    region,
    projection: createLocalProjection(region.crs.originProjected),
    features,
    buildingIndex: index(region.buildings),
    roadIndex,
    areaIndex: index<GreenAreaFeature | WaterAreaFeature | LandUseFeature>([...region.greenAreas, ...region.waterAreas, ...region.landUse]),
    poiIndex: index(region.pois),
    grid,
    baseGraph: buildDriveGraph(region),
    gateways: gatewayNodes(region),
    stats,
    buildMs: now() - t0,
  };
}
