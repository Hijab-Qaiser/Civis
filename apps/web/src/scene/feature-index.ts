/**
 * Lookup of mapped features by id, for the inspector, the accessible feature list and picking.
 */
import type { BuildingFeature, GreenAreaFeature, LandUseFeature, PointOfInterest, RailwayFeature, RegionFile, RoadFeature } from '@civis/engine';
import type { FeatureKind } from '../stores/map-ui.ts';

export type AnyFeature = BuildingFeature | RoadFeature | GreenAreaFeature | LandUseFeature | PointOfInterest | RailwayFeature;

export interface FeatureIndex {
  get(id: string): AnyFeature | undefined;
  kindOf(id: string): FeatureKind | undefined;
  /** Centre point of a feature (bbox centre; POIs use their own point). */
  centre(id: string): { x: number; z: number; radius: number } | null;
}

export function buildFeatureIndex(region: RegionFile): FeatureIndex {
  const map = new Map<string, AnyFeature>();
  for (const list of [region.buildings, region.roads, region.greenAreas, region.landUse, region.pois, region.railways] as const) {
    for (const f of list) map.set(f.id, f);
  }
  return {
    get: (id) => map.get(id),
    kindOf: (id) => {
      const f = map.get(id);
      if (!f) return undefined;
      return f.kind === 'landuse' ? 'landuse' : f.kind;
    },
    centre: (id) => {
      const f = map.get(id);
      if (!f) return null;
      if (f.kind === 'poi') return { x: f.x, z: f.z, radius: 60 };
      const b = f.bbox;
      return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, radius: Math.max(40, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2) };
    },
  };
}

/** A readable name for any feature (OSM name, else a description from its type). */
export function featureLabel(f: AnyFeature): string {
  switch (f.kind) {
    case 'building':
      return f.name ?? `${humanize(f.buildingType === 'yes' ? 'building' : f.buildingType)}`;
    case 'road':
      return f.name ?? `Unnamed ${humanize(f.roadClass)} road`;
    case 'green':
      return f.name ?? humanize(f.category);
    case 'landuse':
      return f.name ?? `${humanize(f.category)} area`;
    case 'poi':
      return f.name ?? humanize(f.category);
    case 'railway':
      return f.name ?? humanize(f.railwayType);
  }
}

export function humanize(s: string): string {
  const t = s.replace(/[_:]/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Link to the feature on openstreetmap.org (way, relation or node). */
export function osmUrl(f: AnyFeature): string {
  return `https://www.openstreetmap.org/${f.source.type}/${f.source.id}`;
}
