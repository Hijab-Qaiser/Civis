/**
 * Region file schema (data/lahore/regions/<regionId>.json).
 *
 * A region file is the immutable basemap for one playable Lahore map extract. It is produced
 * at development time by scripts/prepare-lahore-data from OpenStreetMap data and is never
 * modified at runtime. Player changes live in a separate, mutable layer.
 *
 * Every feature records where its values came from:
 *  - geometry and names: mapped (OpenStreetMap), after projection, clipping and simplification;
 *  - heights and widths: `heightSource` / `widthSource` say whether a tag was used or the
 *    value was estimated with a documented deterministic rule.
 * Nothing in a region file is a measured environmental, traffic or flood value.
 */
import type {
  Bounds2,
  FlatPolyline,
  LonLat,
  LonLatBounds,
  MultiPolygonRings,
} from './geometry.ts';

export const REGION_SCHEMA_VERSION = 1 as const;

/** Where a value came from. */
export type Provenance = 'mapped' | 'estimated' | 'simulated';

export type OsmElementType = 'node' | 'way' | 'relation';

export interface OsmSourceRef {
  readonly type: OsmElementType;
  readonly id: number;
}

/** Data-quality flags attached to individual features. */
export type QualityFlag =
  /** The feature extends past the region square and was kept whole (buildings). */
  | 'crossesRegionBoundary'
  /** The feature was cut at the region square (roads, green areas, water, land use). */
  | 'clippedToRegion'
  /** No usable height or building:levels tag; height is a documented estimate. */
  | 'heightEstimated'
  /** A height tag existed but could not be parsed or was implausible. */
  | 'invalidHeightTag'
  /** A building:levels tag existed but could not be parsed or was implausible. */
  | 'invalidLevelsTag'
  /** No usable width or lanes tag; width is a documented estimate. */
  | 'widthEstimated'
  /** Vertices were removed by simplification (within the documented tolerance). */
  | 'simplified'
  /** A shared node joins ways on different layers mid-way; it is NOT treated as a junction. */
  | 'suspectLevelConnection';

/** Suggested level-of-detail tier, from footprint size (frontend may ignore). */
export type LodTier = 'landmark' | 'standard' | 'minor';

/** Coordinate reference metadata. See types/geometry.ts for the axis contract. */
export interface RegionCrs {
  readonly geographic: 'EPSG:4326';
  readonly projected: 'EPSG:32643';
  /** proj4 definition of the projected CRS (WGS 84 / UTM zone 43N). */
  readonly projDefinition: string;
  /** Local origin in projected metres (whole metres). Local x = E - easting, z = -(N - northing). */
  readonly originProjected: { readonly easting: number; readonly northing: number };
  /** The local origin in WGS84. */
  readonly originLonLat: LonLat;
  readonly axes: { readonly x: 'east'; readonly y: 'up'; readonly z: 'south' };
  readonly unit: 'metre';
  /**
   * Clockwise angle in degrees from grid north (-Z) to true north at the origin.
   * Positive means true north lies clockwise (east) of grid north; about +0.34 at Lahore.
   */
  readonly gridConvergenceDeg: number;
}

export interface FeatureBase {
  /** Stable identifier, e.g. "osm:w123", "osm:r456", "osm:n789", or "osm:w123:p1" for a clipped piece. */
  readonly id: string;
  readonly source: OsmSourceRef;
  readonly bbox: Bounds2;
  /** Whitelisted OSM tags kept for display and rules (no user/changeset metadata). */
  readonly tags: Readonly<Record<string, string>>;
  readonly flags: readonly QualityFlag[];
}

export type HeightSource = 'tag:height' | 'tag:building:levels' | 'estimated';

export interface BuildingFeature extends FeatureBase {
  readonly kind: 'building';
  /** Footprint, including holes and multiple parts. */
  readonly polygons: MultiPolygonRings;
  /** Top of the building above ground, metres. */
  readonly height: number;
  /** Bottom of the building above ground (non-zero for roofs/canopies), metres. */
  readonly minHeight: number;
  readonly heightSource: HeightSource;
  /** Number of levels when tagged, otherwise the estimate used for height (see heightSource). */
  readonly levels: number;
  /** Value of the OSM `building` tag ("yes" when unspecified). */
  readonly buildingType: string;
  /** Footprint area in square metres (outer rings minus holes). */
  readonly areaM2: number;
  readonly lod: LodTier;
  readonly name: string | null;
}

export type RoadClass =
  | 'motorway'
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'unclassified'
  | 'residential'
  | 'living_street'
  | 'service'
  | 'pedestrian'
  | 'footway'
  | 'cycleway'
  | 'path'
  | 'steps'
  | 'track'
  | 'busway'
  | 'other';

export type WidthSource = 'tag:width' | 'tag:lanes' | 'estimated';

export interface RoadFeature extends FeatureBase {
  readonly kind: 'road';
  readonly roadClass: RoadClass;
  /** True for *_link ramps (e.g. secondary_link). */
  readonly isLink: boolean;
  readonly name: string | null;
  readonly polyline: FlatPolyline;
  /**
   * For each polyline vertex, the index into RegionFile.roadNodes when that vertex is a
   * network node (junction, way end or clip point), otherwise -1. Ways connect ONLY through
   * shared network nodes, never through geometric crossings, so bridges and tunnels stay
   * separate from the roads they pass over or under.
   */
  readonly vertexNodes: readonly number[];
  readonly width: number;
  readonly widthSource: WidthSource;
  readonly lanes: number | null;
  readonly oneway: boolean;
  /** OSM layer tag (0 when absent). */
  readonly layer: number;
  readonly bridge: boolean;
  readonly tunnel: boolean;
  readonly lengthM: number;
}

export interface RoadNode {
  readonly x: number;
  readonly z: number;
  /** Source OSM node id, or null for nodes created where a road was cut at the region edge. */
  readonly osmNodeId: number | null;
  /** True where a road leaves the region square. */
  readonly boundary: boolean;
  readonly flags: readonly QualityFlag[];
}

export type GreenCategory =
  | 'park'
  | 'garden'
  | 'grass'
  | 'playground'
  | 'pitch'
  | 'wood'
  | 'cemetery'
  | 'other_green';

export interface GreenAreaFeature extends FeatureBase {
  readonly kind: 'green';
  readonly category: GreenCategory;
  readonly polygons: MultiPolygonRings;
  readonly areaM2: number;
  readonly name: string | null;
}

export interface WaterAreaFeature extends FeatureBase {
  readonly kind: 'water';
  readonly polygons: MultiPolygonRings;
  readonly areaM2: number;
  readonly name: string | null;
}

export interface WaterwayFeature extends FeatureBase {
  readonly kind: 'waterway';
  /** OSM waterway value: river, canal, drain, ditch, stream, ... */
  readonly waterwayType: string;
  readonly polyline: FlatPolyline;
  readonly tunnel: boolean;
  readonly name: string | null;
}

export type LandUseCategory =
  | 'residential'
  | 'commercial'
  | 'retail'
  | 'industrial'
  | 'institutional'
  | 'religious'
  | 'other';

export interface LandUseFeature extends FeatureBase {
  readonly kind: 'landuse';
  readonly category: LandUseCategory;
  /** Raw OSM landuse/amenity value. */
  readonly value: string;
  readonly polygons: MultiPolygonRings;
  readonly areaM2: number;
  readonly name: string | null;
}

export interface RailwayFeature extends FeatureBase {
  readonly kind: 'railway';
  /** OSM railway value: rail, light_rail, subway, ... */
  readonly railwayType: string;
  readonly polyline: FlatPolyline;
  readonly layer: number;
  readonly bridge: boolean;
  readonly tunnel: boolean;
  readonly name: string | null;
}

export interface PointOfInterest extends FeatureBase {
  readonly kind: 'poi';
  /** Normalized category such as school, hospital, place_of_worship, bus_stop, marketplace. */
  readonly category: string;
  readonly x: number;
  readonly z: number;
  readonly name: string | null;
}

export interface TransitRoute {
  readonly id: string;
  readonly source: OsmSourceRef;
  /** OSM route value: bus, minibus, light_rail, ... */
  readonly mode: string;
  readonly ref: string | null;
  readonly name: string | null;
  /** Ids of road/railway features in this region that the route uses. */
  readonly featureIds: readonly string[];
  /** Ids of PointOfInterest stops in this region that belong to the route. */
  readonly stopIds: readonly string[];
}

export interface RegionStats {
  readonly buildings: number;
  readonly buildingsWithMappedHeight: number;
  readonly buildingsWithHoles: number;
  readonly multipartBuildings: number;
  readonly roads: number;
  readonly roadLengthM: number;
  readonly roadNodes: number;
  readonly bridges: number;
  readonly tunnels: number;
  readonly greenAreas: number;
  readonly waterAreas: number;
  readonly waterways: number;
  readonly landUse: number;
  readonly railways: number;
  readonly pois: number;
  readonly transitRoutes: number;
  readonly vertices: number;
  readonly buildingFootprintCoverage: number;
}

export interface RegionFile {
  readonly schemaVersion: typeof REGION_SCHEMA_VERSION;
  readonly regionId: string;
  readonly name: string;
  readonly datasetVersion: string;
  readonly crs: RegionCrs;
  readonly bounds: {
    /** The playable square in local metres. Clipped features lie within it. */
    readonly local: Bounds2;
    /** Envelope of the playable square in WGS84. */
    readonly lonLat: LonLatBounds;
    /** The playable square's corners in WGS84 (SW, SE, NE, NW). */
    readonly cornersLonLat: readonly LonLat[];
  };
  /** Bounds containing every feature, including whole buildings crossing the edge. */
  readonly contentBounds: Bounds2;
  readonly stats: RegionStats;
  readonly buildings: readonly BuildingFeature[];
  readonly roads: readonly RoadFeature[];
  readonly roadNodes: readonly RoadNode[];
  readonly greenAreas: readonly GreenAreaFeature[];
  readonly waterAreas: readonly WaterAreaFeature[];
  readonly waterways: readonly WaterwayFeature[];
  readonly landUse: readonly LandUseFeature[];
  readonly railways: readonly RailwayFeature[];
  readonly pois: readonly PointOfInterest[];
  readonly transitRoutes: readonly TransitRoute[];
}

/** One region's entry in data/lahore/manifest.json. */
export interface ManifestRegion {
  readonly regionId: string;
  readonly name: string;
  readonly description: string;
  readonly intendedScenario: 'clean-air' | 'floodproof' | 'gridlock';
  readonly file: string;
  readonly centerLonLat: LonLat;
  readonly sizeM: number;
  readonly lonLatBounds: LonLatBounds;
  readonly cornersLonLat: readonly LonLat[];
  readonly bytes: number;
  readonly gzipBytes: number;
  readonly sha256: string;
  readonly stats: RegionStats;
  readonly knownGaps: readonly string[];
}

export interface DatasetManifest {
  readonly schemaVersion: typeof REGION_SCHEMA_VERSION;
  readonly datasetVersion: string;
  readonly source: {
    readonly name: string;
    readonly url: string;
    readonly file: string;
    readonly md5: string;
    readonly sha256: string;
    /** OSM replication timestamp of the extract (ISO 8601), from the PBF header. */
    readonly osmDataTimestamp: string | null;
    readonly downloadedAt: string;
  };
  readonly license: {
    readonly name: 'Open Database License (ODbL) v1.0';
    readonly url: 'https://opendatacommons.org/licenses/odbl/1-0/';
    readonly attribution: '© OpenStreetMap contributors';
    readonly attributionUrl: 'https://www.openstreetmap.org/copyright';
  };
  readonly crs: {
    readonly geographic: 'EPSG:4326';
    readonly projected: 'EPSG:32643';
    readonly projDefinition: string;
  };
  readonly tooling: Readonly<Record<string, string>>;
  readonly generatedAt: string;
  readonly regions: readonly ManifestRegion[];
  readonly knownGaps: readonly string[];
}
