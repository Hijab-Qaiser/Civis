/**
 * Editable constants of the simulation formulas (see docs/simulation-rules.md). These are
 * gameplay tuning values, not empirical coefficients.
 */
export interface SimulationRules {
  readonly mobility: {
    /** Largest share of car trips that transit can absorb, and its saturation (× peak trips). */
    readonly maxTransitShift: number;
    readonly transitHalfSaturation: number;
    readonly busLaneBoost: number;
    readonly busLaneSaturationM: number;
    readonly cycleShift: number;
    readonly cycleSaturationM: number;
    readonly walkShift: number;
    readonly walkSaturation: number;
    readonly maxTotalShift: number;
    /** Extra traffic induced per unit of added road capacity (elasticity). */
    readonly inducedDemand: number;
    /** BPR travel-time function: 1 + alpha × (v/c)^beta. */
    readonly bprAlpha: number;
    readonly bprBeta: number;
    /** Travel-time index at which the congestion score reaches 0. */
    readonly worstTravelTimeIndex: number;
    readonly transitScoreSaturation: number;
    /** Circuity at which the network score reaches 0. */
    readonly worstCircuity: number;
    readonly weights: { readonly congestion: number; readonly transit: number; readonly network: number };
  };
  readonly air: {
    readonly congestionExponent: number;
    readonly electricReduction: number;
    readonly electricSaturation: number;
    /** Mitigation from mapped green cover (share of region area). */
    readonly maxBaselineGreenMitigation: number;
    readonly greenShareSaturation: number;
    /** Mitigation from new green (trees, parks, roofs) relative to region area. */
    readonly maxAddedGreenMitigation: number;
    readonly addedGreenSaturation: number;
  };
  readonly flood: {
    readonly imperviousRunoff: number;
    readonly perviousRunoff: number;
    /** Share of a local flood measure that still helps when it serves no hotspot. */
    readonly remoteShare: number;
    /** A measure serves a hotspot when the hotspot centre is within its radius plus this. */
    readonly hotspotReachMarginM: number;
  };
  readonly sustainability: {
    readonly renewableTarget: number;
    readonly greenTarget: number;
    readonly materialsBaselineWeight: number;
    readonly weights: { readonly renewable: number; readonly green: number; readonly permeability: number; readonly materials: number };
  };
  readonly accessibility: {
    readonly saturation: { readonly accessibleTransit: number; readonly accessibleCrossing: number; readonly walkability: number; readonly amenity: number };
    readonly weights: { readonly accessibleTransit: number; readonly accessibleCrossing: number; readonly walkability: number; readonly amenity: number };
  };
  readonly satisfaction: {
    readonly amenityBonus: number;
    readonly amenitySaturation: number;
    readonly deficitPenaltyPerTurn: number;
    readonly maxDeficitPenalty: number;
    readonly disruptionPerItem: number;
    readonly maxDisruption: number;
  };
  /** Effect loss per turn of unpaid maintenance, and its cap. */
  readonly maintenanceDeficitLoss: number;
  readonly maxMaintenanceDeficitLoss: number;
}

export const DEFAULT_SIMULATION_RULES: SimulationRules = {
  mobility: {
    maxTransitShift: 0.3,
    transitHalfSaturation: 0.5,
    busLaneBoost: 0.35,
    busLaneSaturationM: 1200,
    cycleShift: 0.1,
    cycleSaturationM: 2000,
    walkShift: 0.05,
    walkSaturation: 30,
    maxTotalShift: 0.45,
    inducedDemand: 0.5,
    bprAlpha: 0.15,
    bprBeta: 4,
    worstTravelTimeIndex: 2.6,
    transitScoreSaturation: 0.25,
    worstCircuity: 3,
    weights: { congestion: 0.5, transit: 0.3, network: 0.2 },
  },
  air: {
    congestionExponent: 0.3,
    electricReduction: 0.3,
    electricSaturation: 1500,
    maxBaselineGreenMitigation: 8,
    greenShareSaturation: 0.12,
    maxAddedGreenMitigation: 14,
    addedGreenSaturation: 0.025,
  },
  flood: {
    imperviousRunoff: 0.9,
    perviousRunoff: 0.3,
    remoteShare: 0.25,
    hotspotReachMarginM: 75,
  },
  sustainability: {
    renewableTarget: 0.5,
    greenTarget: 0.25,
    materialsBaselineWeight: 4,
    weights: { renewable: 0.35, green: 0.3, permeability: 0.2, materials: 0.15 },
  },
  accessibility: {
    saturation: { accessibleTransit: 5, accessibleCrossing: 8, walkability: 30, amenity: 10 },
    weights: { accessibleTransit: 0.35, accessibleCrossing: 0.25, walkability: 0.2, amenity: 0.2 },
  },
  satisfaction: {
    amenityBonus: 10,
    amenitySaturation: 10,
    deficitPenaltyPerTurn: 8,
    maxDeficitPenalty: 25,
    disruptionPerItem: 0.75,
    maxDisruption: 6,
  },
  maintenanceDeficitLoss: 0.15,
  maxMaintenanceDeficitLoss: 0.5,
};

/** Saturating response: 0 at x ≤ 0, approaching 1; reaches 63% at x = k. */
export function saturate(x: number, k: number): number {
  return x <= 0 || k <= 0 ? 0 : 1 - Math.exp(-x / k);
}

export function clamp(x: number, lo = 0, hi = 100): number {
  return Math.min(hi, Math.max(lo, x));
}
