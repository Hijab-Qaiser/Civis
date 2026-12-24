/**
 * Infrastructure Workshop types: component-based custom infrastructure.
 */
import type { Effect, PlacementRules } from '../catalog/types.ts';
import type { InfrastructureCategory } from '../types/game.ts';

export type ComponentCategory = 'material' | 'roofing' | 'energy' | 'water' | 'accessibility' | 'capacity' | 'amenity';
export const COMPONENT_CATEGORIES: readonly ComponentCategory[] = ['material', 'roofing', 'energy', 'water', 'accessibility', 'capacity', 'amenity'];

/** A base structure: the starting point of every blueprint ("Base structure" category). */
export interface WorkshopBaseDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: InfrastructureCategory;
  readonly assetId: string;
  readonly placement: PlacementRules;
  readonly footprint: { readonly width: number; readonly depth: number };
  readonly cost: number;
  readonly maintenance: number;
  readonly capacity: { readonly value: number; readonly unit: string };
  /**
   * Effects at the base's nominal capacity. When components change the capacity, energy demand
   * scales with the square root of (capacity ÷ nominal capacity) and every other effect scales
   * with that ratio itself.
   */
  readonly effects: readonly Effect[];
  /** Categories that must contain at least one component. */
  readonly requiredCategories: readonly ComponentCategory[];
  /** Categories the base accepts at all. */
  readonly allowedCategories: readonly ComponentCategory[];
  /** Categories limited to a single component (e.g. one material, one roof). */
  readonly singleChoiceCategories: readonly ComponentCategory[];
  /** 0..100 starting ratings before components. */
  readonly baseSustainability: number;
  readonly baseAccessibility: number;
}

export interface WorkshopComponentDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: ComponentCategory;
  readonly assetId: string;
  readonly cost: number;
  readonly maintenance: number;
  /** Added to the blueprint's capacity, in the base's capacity unit (0 for most components). */
  readonly capacityAdd: number;
  /** Multiplies the blueprint's capacity (and with it the base's effects). */
  readonly capacityMultiplier: number;
  /** Metres added to the footprint (depth) — e.g. an extended platform. */
  readonly footprintDepthAdd: number;
  /** Rating points (0..100 scales, clamped) added to the blueprint. */
  readonly sustainabilityPoints: number;
  readonly accessibilityPoints: number;
  readonly effects: readonly Effect[];
  /** At least one of these component ids must be present. Empty = no requirement. */
  readonly requiresAny: readonly string[];
  readonly incompatibleWith: readonly string[];
  /** Bases that accept this component; null = any base that allows its category. */
  readonly allowedBases: readonly string[] | null;
  readonly maxCount: number;
}

export interface BlueprintIssue {
  readonly code: 'UNKNOWN_BASE' | 'UNKNOWN_COMPONENT' | 'MISSING_REQUIRED_COMPONENT' | 'INCOMPATIBLE_COMPONENTS' | 'CATEGORY_NOT_ALLOWED' | 'TOO_MANY' | 'INVALID_COUNT' | 'INVALID_NAME';
  readonly message: string;
  readonly componentId: string | null;
}

export interface BlueprintStats {
  readonly valid: boolean;
  readonly issues: readonly BlueprintIssue[];
  readonly constructionCost: number;
  readonly maintenanceCost: number;
  readonly capacity: number;
  readonly capacityUnit: string;
  /** 0..100 */
  readonly sustainabilityScore: number;
  /** 0..100 */
  readonly accessibilityScore: number;
  readonly footprint: { readonly width: number; readonly depth: number; readonly areaM2: number };
  readonly energyDemandMWh: number;
  readonly renewableMWh: number;
  /** Combined effects of the base and components (capacity-scaled), used by the simulation. */
  readonly effects: readonly Effect[];
  /** 0..100 summary rating (capacity, sustainability, accessibility vs cost) for the UI. */
  readonly performanceScore: number;
  /** Per-component cost lines for the UI. */
  readonly costBreakdown: readonly { readonly id: string; readonly name: string; readonly count: number; readonly cost: number; readonly maintenance: number }[];
}
