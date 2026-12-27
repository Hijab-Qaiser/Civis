/**
 * Shared materials for the city (one instance per material, reused by every mesh). Colours are
 * muted "architectural model" tones; accents follow the palette meanings.
 */
import { Color, DoubleSide, LineDashedMaterial, MeshStandardMaterial, type Material } from 'three';
import type { RoadGroup } from './geometry/roads.ts';

export const ROAD_COLORS: Record<RoadGroup['key'], string> = {
  major: '#2d2b2a',
  minor: '#3a3735',
  service: '#474340',
  path: '#857d72',
  busway: '#5f7896',
  tunnel: '#5c6e8f',
  'deck-sides': '#7d7468',
};

/** Ground and swatch colours the legend repeats, so the key always matches the model. */
export const GROUND_COLOR = '#68635c';
export const SWATCHES = { mapped: '#e4dccf', estimated: '#eef0f3', road: ROAD_COLORS.minor, green: '#7c9470' } as const;

export interface CityMaterials {
  readonly buildingMapped: MeshStandardMaterial;
  readonly buildingEstimated: MeshStandardMaterial;
  readonly estimatedRoofLine: LineDashedMaterial;
  readonly roads: Record<RoadGroup['key'], MeshStandardMaterial>;
  readonly pillar: MeshStandardMaterial;
  readonly area: MeshStandardMaterial;
  readonly landUse: MeshStandardMaterial;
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
    pillar: std('#857b6e'),
    // The flat layers lie about a centimetre apart, too close for the depth buffer from the air. Each
    // lower one is pushed back, which settles their order without lifting anything above the streets.
    area: std('#ffffff', { vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5 }),
    landUse: std('#ffffff', { vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }),
    plinthTop: std(GROUND_COLOR, { roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }),
    plinthSide: std('#383430', { roughness: 0.8 }),
    table: std('#171412', { roughness: 1 }),
    canopy: std('#ffffff', { roughness: 0.82, flatShading: true }),
    trunk: std('#6a5848'),
    poi: std('#ffffff', { roughness: 0.6 }),
    zoneFill: std('#cbbdec', { transparent: true, opacity: 0.14, depthWrite: false }),
    massing: std('#9da3ae', { transparent: true, opacity: 0.32, depthWrite: false }),
    highlight: std('#cbbdec', { emissive: new Color('#cbbdec'), emissiveIntensity: 0.35, transparent: true, opacity: 0.85 }),
  };
  const all: Material[] = [
    mats.buildingMapped,
    mats.buildingEstimated,
    mats.estimatedRoofLine,
    ...Object.values(roads),
    mats.pillar,
    mats.area,
    mats.landUse,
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
