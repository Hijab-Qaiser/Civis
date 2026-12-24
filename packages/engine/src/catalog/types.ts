/**
 * Infrastructure catalog types. Definitions are plain data (see default-catalog.ts) so costs,
 * effects and placement rules can be edited without touching engine logic.
 */
import type { InfrastructureCategory, PlacementMode } from '../types/game.ts';
import type { RoadClass } from '../types/region.ts';

/**
 * Simulation factors that infrastructure contributes to. All are gameplay quantities, not
 * real-world measurements; see docs/simulation-rules.md for how each feeds the metrics.
 */
export type FactorId =
  /** m² of vegetated area (parks, trees, green roofs count at reduced weight via amount). */
  | 'greenAreaM2'
  /** m² of surface converted to permeable / infiltrating surface. */
  | 'perviousAreaM2'
  /** m³ of stormwater storage (ponds, tanks, rainwater harvesting). */
  | 'stormStorageM3'
  /** m³ per design storm of additional drainage conveyance. */
  | 'drainageM3'
  /** 0..1 share of flood exposure prevented inside the radius. */
  | 'floodProtection'
  /** Passengers per hour of public transport service offered at a location. */
  | 'transitCapacity'
  /** Passengers per hour of that service operated with electric vehicles. */
  | 'electricTransitCapacity'
  /** Metres of bus priority lane. */
  | 'busLaneM'
  /** Metres of protected cycle lane. */
  | 'cycleLaneM'
  /** Walkability points (crossings, pedestrian space). */
  | 'walkability'
  /** Added lane-kilometres of general traffic capacity. */
  | 'roadLaneKm'
  /** Renewable generation, MWh per turn. */
  | 'renewableMWh'
  /** Energy consumption, MWh per turn. */
  | 'energyDemandMWh'
  /** Step-free / accessible public transport access points. */
  | 'accessibleTransit'
  /** Accessible crossing points. */
  | 'accessibleCrossing'
  /** Public amenity / community service points. */
  | 'amenity'
  /** Car trips per hour avoided through mixed-use development. */
  | 'tripReduction'
  /** 0..1 sustainability rating of materials and design (averaged over items). */
  | 'materialSustainability';

export interface Effect {
  readonly factor: FactorId;
  readonly amount: number;
  /** How `amount` scales: per item (default), per metre of road, or per m² of roof. */
  readonly per?: 'unit' | 'metre' | 'squareMetre';
  /** Local catchment radius in metres; omitted = applies region-wide. */
  readonly radiusM?: number;
}

export interface UpgradeDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /**
   * Cost per metre when the base item is costed per metre (road retrofits); otherwise a flat
   * cost per item (including roof retrofits). The same rule applies to maintenanceDelta.
   */
  readonly cost: number;
  readonly maintenanceDelta: number;
  /** Multiplier applied to the item's effects once the upgrade is installed. */
  readonly effectMultiplier: number;
  readonly extraEffects: readonly Effect[];
}

export interface PlacementRules {
  readonly mode: PlacementMode;
  /** Rectangle footprint in metres for site/roadside items (width along local x before rotation). */
  readonly footprint: { readonly width: number; readonly depth: number } | null;
  readonly rotatable: boolean;
  /** Zone kinds the item may be built in (site mode). */
  readonly zoneKinds: readonly string[];
  /** Eligible mapped road classes (roadside / road-retrofit), or road classes that count as access (site). */
  readonly roadClasses: readonly RoadClass[];
  /** Site items: maximum distance (m) from the footprint to an eligible road; null = no access needed. */
  readonly roadAccessWithinM: number | null;
  /** Building retrofits: minimum footprint and allowed building types (empty = any). */
  readonly building: { readonly minAreaM2: number; readonly maxAreaM2: number; readonly types: readonly string[] } | null;
  /** Facility retrofits: eligible POI categories. */
  readonly facilityCategories: readonly string[];
  /** May the item sit on mapped green areas (parks)? */
  readonly allowedOnGreen: boolean;
  /** Retrofits sharing a group cannot be applied to the same mapped feature (e.g. one roof surface). */
  readonly exclusiveGroup?: string;
}

export interface InfrastructureDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: InfrastructureCategory;
  /** Identifier the frontend maps to a 3D model / material. */
  readonly assetId: string;
  readonly placement: PlacementRules;
  readonly cost: {
    /** Construction cost (planning credits), per item / metre / m² according to `unit`. */
    readonly construction: number;
    /** Maintenance per turn, in the same unit. */
    readonly maintenance: number;
    readonly unit: 'each' | 'perMetre' | 'perSquareMetre';
    /** Optional cap on the construction cost of one retrofit (large roofs). */
    readonly maxConstruction: number | null;
  };
  readonly capacity: { readonly value: number; readonly unit: string } | null;
  readonly effects: readonly Effect[];
  /** Effect multiplier for the n-th identical item is stackingDecay^(n-1) (diminishing returns). */
  readonly stackingDecay: number;
  readonly maxPerGame: number | null;
  readonly upgrades: readonly UpgradeDefinition[];
  /** Plain-language requirements and trade-offs for the UI. */
  readonly requirements: readonly string[];
  readonly tradeoffs: readonly string[];
}
