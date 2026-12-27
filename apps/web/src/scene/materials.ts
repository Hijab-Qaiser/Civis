/**
 * Shared materials for the city (one instance per material, reused by every mesh). Colours are
 * muted "architectural model" tones; accents follow the palette meanings.
 */
import { Color, DoubleSide, LineDashedMaterial, MeshStandardMaterial, type Material } from 'three';
import type { RoadGroup } from './geometry/roads.ts';

export const ROAD_COLORS: Record<RoadGroup['key'], string> = {
  major: '#666b76',
  minor: '#82868f',
  service: '#9a9ca2',
  path: '#c2b9a8',
  busway: '#8ea7c9',
  tunnel: '#6c7fa3',
  'deck-sides': '#8d9098',
};

export interface CityMaterials {
  readonly buildingMapped: MeshStandardMaterial;
  readonly buildingEstimated: MeshStandardMaterial;
  readonly estimatedRoofLine: LineDashedMaterial;
  readonly roads: Record<RoadGroup['key'], MeshStandardMaterial>;
  readonly pillar: MeshStandardMaterial;
  readonly area: MeshStandardMaterial;
  readonly plinthTop: MeshStandardMaterial;
  readonly plinthSide: MeshStandardMaterial;
  readonly table: MeshStandardMaterial;
  readonly canopy: MeshStandardMaterial;
  readonly trunk: MeshStandardMaterial;
  readonly poi: MeshStandardMaterial;
  readonly zoneFill: MeshStandardMaterial;
  readonly massing: MeshStandardMaterial;
  readonly highlight: MeshStandardMaterial;
  dispose(): void;
}

export function createCityMaterials(): CityMaterials {
  const std = (color: string, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
    new MeshStandardMaterial({ color: new Color(color), roughness: 0.92, metalness: 0, ...extra });

  const roads = Object.fromEntries(
    (Object.keys(ROAD_COLORS) as RoadGroup['key'][]).map((k) => [
      k,
      k === 'tunnel'
        ? std(ROAD_COLORS[k], { transparent: true, opacity: 0.38, depthWrite: false })
        : k === 'deck-sides'
          ? std(ROAD_COLORS[k], { side: DoubleSide })
          : std(ROAD_COLORS[k], { roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    ]),
  ) as Record<RoadGroup['key'], MeshStandardMaterial>;

  const mats: Omit<CityMaterials, 'dispose'> = {
    buildingMapped: std('#ffffff', { vertexColors: true, roughness: 0.88 }),
    buildingEstimated: std('#ffffff', { vertexColors: true, roughness: 0.9, transparent: true, opacity: 0.93 }),
    estimatedRoofLine: new LineDashedMaterial({ color: '#7f879a', dashSize: 2.2, gapSize: 1.6, transparent: true, opacity: 0.9 }),
    roads,
    pillar: std('#9a9ca3'),
    area: std('#ffffff', { vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5 }),
    plinthTop: std('#d5ccba', { roughness: 1 }),
    plinthSide: std('#262b37', { roughness: 0.8 }),
    table: std('#12151d', { roughness: 1 }),
    canopy: std('#ffffff', { roughness: 0.82, flatShading: true }),
    trunk: std('#8a7462'),
    poi: std('#ffffff', { roughness: 0.6 }),
    zoneFill: std('#c9b8f5', { transparent: true, opacity: 0.14, depthWrite: false }),
    massing: std('#9da3ae', { transparent: true, opacity: 0.32, depthWrite: false }),
    highlight: std('#c9b8f5', { emissive: new Color('#c9b8f5'), emissiveIntensity: 0.35, transparent: true, opacity: 0.85 }),
  };
  const all: Material[] = [
    mats.buildingMapped,
    mats.buildingEstimated,
    mats.estimatedRoofLine,
    ...Object.values(roads),
    mats.pillar,
    mats.area,
    mats.plinthTop,
    mats.plinthSide,
    mats.table,
    mats.canopy,
    mats.trunk,
    mats.poi,
    mats.zoneFill,
    mats.massing,
    mats.highlight,
  ];
  return { ...mats, dispose: () => all.forEach((m) => m.dispose()) };
}
