/**
 * Builds every static layer of a region from the engine's RegionRenderData in one pass.
 * Pure (no WebGL): runs in tests and could move to a worker later.
 */
import type { BufferGeometry } from 'three';
import type { RegionRenderData } from '@civis/engine';
import { buildAreaMesh, GREEN_COLORS, LAND_USE_COLORS, WATER_COLOR, type AreaMesh } from './areas.ts';
import { buildBuildingMeshes, type BuildingMeshes } from './buildings.ts';
import { buildIllustrativeMassing, type MassingInstances } from './massing.ts';
import { GeographyMask } from './placement-mask.ts';
import { buildRoadMeshes, type RoadMeshes } from './roads.ts';
import { scatterTrees, type TreeInstances } from './trees.ts';

export interface CityGeometry {
  readonly regionId: string;
  readonly buildings: BuildingMeshes;
  readonly roads: RoadMeshes;
  readonly landUse: AreaMesh | null;
  readonly greens: AreaMesh | null;
  readonly water: AreaMesh | null;
  readonly trees: TreeInstances;
  readonly mask: GeographyMask;
  /** Built lazily: only when the illustrative layer is switched on. */
  massing(): MassingInstances;
  dispose(): void;
}

export interface CityGeometryOptions {
  readonly distinguishEstimated: boolean;
}

export function buildCityGeometry(data: RegionRenderData, options: CityGeometryOptions): CityGeometry {
  const { region } = data;
  const mask = new GeographyMask(data);
  const buildings = buildBuildingMeshes(region.buildings, { distinguishEstimated: options.distinguishEstimated });
  const roads = buildRoadMeshes(region);
  const landUse = buildAreaMesh(region.landUse.map((l) => ({ id: l.id, polygons: l.polygons, color: LAND_USE_COLORS[l.category] })), 0.008);
  const greens = buildAreaMesh(region.greenAreas.map((g) => ({ id: g.id, polygons: g.polygons, color: GREEN_COLORS[g.category] })), 0.018);
  const water = buildAreaMesh(region.waterAreas.map((w) => ({ id: w.id, polygons: w.polygons, color: WATER_COLOR })), 0.014);
  const trees = scatterTrees(region.greenAreas, mask);
  let massing: MassingInstances | null = null;

  const geometries = (): BufferGeometry[] => [
    ...buildings.groups.map((g) => g.geometry),
    ...roads.groups.map((g) => g.geometry),
    ...[landUse, greens, water].filter((a): a is AreaMesh => a !== null).map((a) => a.geometry),
  ];

  return {
    regionId: region.regionId,
    buildings,
    roads,
    landUse,
    greens,
    water,
    trees,
    mask,
    massing: () => (massing ??= buildIllustrativeMassing(mask, region.regionId)),
    dispose: () => {
      for (const g of geometries()) g.dispose();
    },
  };
}
