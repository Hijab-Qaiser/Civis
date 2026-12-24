/**
 * Simulation types. Every number produced by the simulation is a gameplay quantity derived from
 * editable, hypothetical assumptions — never a measured AQI, traffic count, flood forecast or
 * validated planning result.
 */
import type { MetricId } from '../types/game.ts';

export const SIMULATION_DISCLAIMER =
  'Simulated educational values based on editable, hypothetical assumptions. Not a measured AQI, real-time traffic reading, flood forecast or validated planning result.';

/**
 * Hypothetical scenario baselines. Each value is an editable gameplay assumption (provenance
 * "simulated"); none is sourced from measurements of the real area.
 */
export interface SimulationAssumptions {
  /** Peak-hour vehicle trips using the area's main roads. */
  readonly peakVehicleTrips: number;
  /** Peak volume/capacity ratio of the main roads before any intervention. */
  readonly baseVolumeCapacityRatio: number;
  /** Existing public transport capacity (passengers/hour) serving the area. */
  readonly existingTransitCapacity: number;
  /** Pollution index points from sources outside the player's control (0..100 scale). */
  readonly backgroundPollution: number;
  /** Pollution index points from local road traffic at baseline. */
  readonly trafficPollution: number;
  /** Design storm rainfall depth (mm) used for runoff. */
  readonly designStormMm: number;
  /** Rainfall depth (mm) the existing drainage can absorb over each hotspot catchment. */
  readonly existingDrainageMm: number;
  /** Number of simulated flood hotspots (derived from mapped imperviousness). */
  readonly floodHotspots: number;
  /** Starting accessibility (0..100). */
  readonly baseAccessibility: number;
  /** Public-service energy demand and existing renewable supply in MWh per turn. */
  readonly energyDemandMWh: number;
  readonly renewableMWh: number;
  /** Fraction of construction materials rated sustainable before interventions (0..1). */
  readonly baseMaterialSustainability: number;
  /** Satisfaction offset (points) for local mood not captured by other metrics. */
  readonly satisfactionOffset: number;
}

export interface MetricComponent {
  readonly id: string;
  readonly label: string;
  /** The underlying quantity (with unit) — simulated unless stated. */
  readonly value: number;
  readonly unit: string;
  /** Contribution to the metric in points (signed). */
  readonly points: number;
}

export interface MetricBreakdown {
  readonly metric: MetricId;
  readonly value: number;
  readonly provenance: 'simulated';
  readonly summary: string;
  readonly components: readonly MetricComponent[];
}

export interface FloodHotspotResult {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radiusM: number;
  readonly runoffM3: number;
  readonly capacityM3: number;
  readonly protection: number;
  /** Share (0..1) of the design-storm runoff that floods after drainage, storage and protection. */
  readonly exposure: number;
  readonly provenance: 'simulated';
}

export interface ItemContribution {
  readonly infrastructureId: string;
  /** Combined multiplier from location, stacking, upgrades and maintenance state. */
  readonly effectiveness: number;
  readonly locationFactor: number;
  readonly stackingFactor: number;
  readonly note: string;
}

export interface SimulationResult {
  readonly metrics: Readonly<Record<MetricId, number>>;
  readonly breakdowns: Readonly<Record<MetricId, MetricBreakdown>>;
  readonly energyDemandMWh: number;
  readonly renewableMWh: number;
  readonly maintenancePerTurn: number;
  readonly infrastructureCount: number;
  readonly traffic: {
    readonly carTrips: number;
    readonly volumeCapacityRatio: number;
    readonly travelTimeIndex: number;
    readonly circuity: number;
  };
  readonly floodHotspots: readonly FloodHotspotResult[];
  readonly items: readonly ItemContribution[];
  readonly provenance: 'simulated';
  readonly disclaimer: string;
}
