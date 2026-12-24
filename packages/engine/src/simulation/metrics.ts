/**
 * The Live Urban Impact Engine: computes the six 0–100 metrics and their explainable
 * breakdowns from the immutable region, the scenario's hypothetical assumptions and the
 * player's infrastructure. Pure and deterministic.
 */
import type { FactorId } from '../catalog/types.ts';
import { resolveItemModel, type ItemRegistry } from '../infrastructure/item-model.ts';
import type { LocalPoint } from '../types/geometry.ts';
import type { MetricId, PlacedInfrastructure, TemporaryModifier } from '../types/game.ts';
import type { RegionContext } from '../world/region-context.ts';
import type { RegionSites } from '../world/sites.ts';
import { networkCircuity } from './network.ts';
import { clamp, DEFAULT_SIMULATION_RULES, saturate, type SimulationRules } from './rules.ts';
import { activityFactor, cellsNear, distanceToItem, floodHotspots, regionSpatialModel } from './spatial.ts';
import {
  SIMULATION_DISCLAIMER,
  type FloodHotspotResult,
  type ItemContribution,
  type MetricBreakdown,
  type MetricComponent,
  type SimulationAssumptions,
  type SimulationResult,
} from './types.ts';

export interface SimulationInput {
  readonly ctx: RegionContext;
  readonly sites: RegionSites;
  readonly registry: ItemRegistry;
  readonly assumptions: SimulationAssumptions;
  readonly infrastructure: readonly PlacedInfrastructure[];
  /** Modifiers active this turn. */
  readonly modifiers: readonly TemporaryModifier[];
  readonly maintenanceDeficit: number;
  readonly turn: number;
  /** Difficulty multiplier on recurring costs. */
  readonly maintenanceMultiplier: number;
  readonly rules?: SimulationRules;
}

const FLOOD_FACTORS: ReadonlySet<FactorId> = new Set<FactorId>(['perviousAreaM2', 'stormStorageM3', 'drainageM3', 'floodProtection']);
/** Factors that are costs or neutral quantities: never scaled by stacking, location or upkeep. */
const RAW_FACTORS: ReadonlySet<FactorId> = new Set<FactorId>(['energyDemandMWh', 'materialSustainability']);

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Representative geometry of a placed item: an anchor point and, for linear items, a line. */
export function itemGeometry(item: PlacedInfrastructure, ctx: RegionContext, sites: RegionSites): { anchor: LocalPoint; line: readonly number[] | null } {
  const p = item.placement;
  if (p.mode === 'proposed-road') {
    const link = sites.proposedRoads.find((l) => l.id === p.proposedRoadId);
    if (link) {
      const l = link.polyline;
      return { anchor: { x: ((l[0] as number) + (l[l.length - 2] as number)) / 2, z: ((l[1] as number) + (l[l.length - 1] as number)) / 2 }, line: l };
    }
  }
  if (p.targetFeatureId !== null && p.mode !== 'roadside') {
    const f = ctx.features.get(p.targetFeatureId);
    if (f?.kind === 'road') {
      const mid = Math.floor(f.polyline.length / 4) * 2;
      return { anchor: { x: f.polyline[mid] as number, z: f.polyline[mid + 1] as number }, line: f.polyline };
    }
    if (f?.kind === 'poi') return { anchor: { x: f.x, z: f.z }, line: null };
    if (f) return { anchor: { x: (f.bbox.minX + f.bbox.maxX) / 2, z: (f.bbox.minZ + f.bbox.maxZ) / 2 }, line: null };
  }
  return { anchor: p.position ?? { x: 0, z: 0 }, line: null };
}

export function computeSimulation(input: SimulationInput): SimulationResult {
  const R = input.rules ?? DEFAULT_SIMULATION_RULES;
  const A = input.assumptions;
  const { ctx, sites } = input;
  const spatial = regionSpatialModel(ctx);
  const hotspots = floodHotspots(ctx, A.floodHotspots);
  const regionArea = ctx.stats.areaM2;

  // ---- Aggregate effects -------------------------------------------------------------
  const totals = new Map<FactorId, number>();
  const add = (f: FactorId, v: number) => totals.set(f, (totals.get(f) ?? 0) + v);
  const hsPervious = new Float64Array(hotspots.length);
  const hsStorage = new Float64Array(hotspots.length);
  const hsProtectionKeep = new Float64Array(hotspots.length).fill(1);
  const hsWeight = hotspots.map((h) => h.areaM2);
  const hsWeightSum = hsWeight.reduce((s, w) => s + w, 0) || 1;
  const materials: number[] = [];
  const ranks = new Map<string, number>();
  const contributions: ItemContribution[] = [];
  const deficitKeep = 1 - Math.min(R.maxMaintenanceDeficitLoss, R.maintenanceDeficitLoss * Math.max(0, input.maintenanceDeficit));
  let maintenance = 0;

  for (const item of input.infrastructure) {
    const model = resolveItemModel(item, input.registry);
    if (!model) continue;
    maintenance += model.maintenancePerTurn;
    const rank = ranks.get(model.stackingKey) ?? 0;
    ranks.set(model.stackingKey, rank + 1);
    const stacking = model.stackingDecay ** rank;
    const geo = itemGeometry(item, ctx, sites);
    const locCache = new Map<number, number>();
    const locFactors: number[] = [];
    let materialRating: number | null = null;

    for (const e of model.effects) {
      if (e.factor === 'materialSustainability') {
        materialRating = (materialRating ?? 0) + e.amount;
        continue;
      }
      if (RAW_FACTORS.has(e.factor) || e.amount < 0) {
        // Costs and negative side-effects apply in full, wherever the item is.
        if (FLOOD_FACTORS.has(e.factor)) allocateFlood(e.factor, e.amount, e.radiusM);
        else add(e.factor, e.amount);
        continue;
      }
      const amount = e.amount * stacking * deficitKeep;
      if (FLOOD_FACTORS.has(e.factor)) {
        allocateFlood(e.factor, amount, e.radiusM);
        continue;
      }
      let loc = 1;
      if (e.radiusM !== null) {
        const cached = locCache.get(e.radiusM);
        loc = cached ?? activityFactor(spatial, cellsNear(ctx.grid, geo.anchor, geo.line, e.radiusM));
        locCache.set(e.radiusM, loc);
        locFactors.push(loc);
      }
      add(e.factor, amount * loc);
    }
    if (item.origin === 'blueprint') materials.push(Math.min(1, materialRating ?? 0.2));
    const locationFactor = locFactors.length ? locFactors.reduce((s, v) => s + v, 0) / locFactors.length : 1;
    const notes: string[] = [];
    if (rank > 0) notes.push(`diminishing returns ×${r2(stacking)} (${rank + 1}${rank === 1 ? 'nd' : rank === 2 ? 'rd' : 'th'} similar item)`);
    if (locFactors.length) notes.push(`location ×${r2(locationFactor)}`);
    if (deficitKeep < 1) notes.push(`unpaid maintenance ×${r2(deficitKeep)}`);
    contributions.push({ infrastructureId: item.id, effectiveness: r2(stacking * deficitKeep * locationFactor), locationFactor: r2(locationFactor), stackingFactor: r2(stacking), note: notes.join('; ') || 'full effect' });

    /** Flood measures serve the simulated hotspots they reach; otherwise a small remote share. */
    function allocateFlood(factor: FactorId, amount: number, radiusM: number | null): void {
      if (factor === 'perviousAreaM2') add('perviousAreaM2', amount);
      const reach = radiusM === null ? [] : hotspots.map((h, i) => (distanceToItem(h, geo.anchor, geo.line) <= radiusM + R.flood.hotspotReachMarginM ? i : -1)).filter((i) => i >= 0);
      if (factor === 'floodProtection') {
        for (const i of reach) hsProtectionKeep[i] = (hsProtectionKeep[i] as number) * (1 - Math.min(0.95, amount));
        return;
      }
      const target = factor === 'perviousAreaM2' ? hsPervious : hsStorage;
      if (reach.length > 0) {
        for (const i of reach) target[i] = (target[i] as number) + amount / reach.length;
      } else {
        const share = radiusM === null ? 1 : R.flood.remoteShare;
        hotspots.forEach((_, i) => {
          target[i] = (target[i] as number) + (amount * share * (hsWeight[i] as number)) / hsWeightSum;
        });
      }
    }
  }
  const F = (f: FactorId) => totals.get(f) ?? 0;
  const mods = input.modifiers;
  const demandMultiplier = mods.reduce((m, x) => m * x.demandMultiplier, 1);
  const stormMultiplier = mods.reduce((m, x) => m * x.stormMultiplier, 1);
  const pollutionDelta = mods.reduce((s, x) => s + x.backgroundPollutionDelta, 0);
  const satisfactionDelta = mods.reduce((s, x) => s + x.satisfactionDelta, 0);

  // ---- Mobility -----------------------------------------------------------------------
  const M = R.mobility;
  const T0 = A.peakVehicleTrips;
  const T = T0 * demandMultiplier;
  const busBoost = 1 + M.busLaneBoost * saturate(F('busLaneM'), M.busLaneSaturationM);
  const transit0 = A.existingTransitCapacity;
  const transitEff = (transit0 + F('transitCapacity')) * busBoost;
  const transitShare = (x: number) => M.maxTransitShift * saturate(x, M.transitHalfSaturation * T0);
  const transitShift = T * Math.max(0, transitShare(transitEff) - transitShare(transit0));
  const cycleShift = T * M.cycleShift * saturate(F('cycleLaneM'), M.cycleSaturationM);
  const walkShift = T * M.walkShift * saturate(F('walkability'), M.walkSaturation);
  const mixedUse = F('tripReduction');
  const shifted = Math.min(M.maxTotalShift * T, transitShift + cycleShift + walkShift + mixedUse);
  const laneKm0 = Math.max(0.1, ctx.stats.mainRoadLaneKm);
  const laneKm = Math.max(0.5 * laneKm0, laneKm0 + F('roadLaneKm'));
  const capacityFactor = laneKm / laneKm0;
  const induced = capacityFactor > 1 ? 1 + M.inducedDemand * (capacityFactor - 1) : 1;
  const carTrips = (T - shifted) * induced;
  const vc = (A.baseVolumeCapacityRatio * (carTrips / T0)) / capacityFactor;
  const tti = 1 + M.bprAlpha * vc ** M.bprBeta;
  const tti0 = 1 + M.bprAlpha * A.baseVolumeCapacityRatio ** M.bprBeta;
  const congestion = 100 * clamp((M.worstTravelTimeIndex - tti) / (M.worstTravelTimeIndex - 1), 0, 1);
  const transitScore = 100 * saturate(transitEff, M.transitScoreSaturation * T0);
  const builtLinks = sites.proposedRoads.filter((l) => input.infrastructure.some((i) => i.placement.mode === 'proposed-road' && i.placement.proposedRoadId === l.id));
  const circuity = networkCircuity(ctx, sites, builtLinks);
  const networkScore = 100 * clamp((M.worstCircuity - circuity) / (M.worstCircuity - 1), 0, 1);
  const mobility = clamp(M.weights.congestion * congestion + M.weights.transit * transitScore + M.weights.network * networkScore);

  // ---- Air quality --------------------------------------------------------------------
  const Air = R.air;
  const background = A.backgroundPollution + pollutionDelta;
  const electric = Air.electricReduction * saturate(F('electricTransitCapacity'), Air.electricSaturation);
  const traffic = A.trafficPollution * (carTrips / T0) * (tti / tti0) ** Air.congestionExponent * (1 - electric);
  const greenM2 = Math.max(0, ctx.stats.greenAreaM2 + F('greenAreaM2'));
  const greenShare = greenM2 / regionArea;
  const baselineMitigation = Air.maxBaselineGreenMitigation * saturate(ctx.stats.greenAreaM2 / regionArea, Air.greenShareSaturation);
  const addedGreen = F('greenAreaM2');
  const addedMitigation = addedGreen >= 0
    ? Air.maxAddedGreenMitigation * saturate(addedGreen / regionArea, Air.addedGreenSaturation)
    : -Air.maxAddedGreenMitigation * saturate(-addedGreen / regionArea, Air.addedGreenSaturation);
  const mitigation = baselineMitigation + addedMitigation;
  const airQuality = clamp(100 - background - traffic + mitigation);

  // ---- Flood resilience -----------------------------------------------------------------
  const Fl = R.flood;
  const storm = A.designStormMm * stormMultiplier;
  let runoffSum = 0;
  let floodedSum = 0;
  let capacitySum = 0;
  const hotspotResults: FloodHotspotResult[] = hotspots.map((h, i) => {
    const imp = clamp(h.imperviousM2 - (hsPervious[i] as number), 0, h.areaM2);
    const runoff = (storm / 1000) * (Fl.imperviousRunoff * imp + Fl.perviousRunoff * (h.areaM2 - imp));
    const capacity = Math.max(0, (A.existingDrainageMm / 1000) * h.areaM2 + (hsStorage[i] as number));
    const protection = 1 - (hsProtectionKeep[i] as number);
    const flooded = Math.max(0, runoff - capacity) * (1 - protection);
    runoffSum += runoff;
    floodedSum += flooded;
    capacitySum += capacity;
    return { id: h.id, x: h.x, z: h.z, radiusM: h.radiusM, runoffM3: Math.round(runoff), capacityM3: Math.round(capacity), protection: r2(protection), exposure: r2(runoff > 0 ? flooded / runoff : 0), provenance: 'simulated' };
  });
  const floodResilience = clamp(100 * (1 - (runoffSum > 0 ? floodedSum / runoffSum : 0)));

  // ---- Sustainability -------------------------------------------------------------------
  const S = R.sustainability;
  const energyDemand = Math.max(0, A.energyDemandMWh + F('energyDemandMWh'));
  const renewable = Math.max(0, A.renewableMWh + F('renewableMWh'));
  const renewableShare = energyDemand > 0 ? renewable / energyDemand : 1;
  const imperviousM2 = Math.max(0, regionImpervious(ctx, spatial.impervious) - F('perviousAreaM2'));
  const imperviousShare = clamp(imperviousM2 / regionArea, 0, 1);
  const w0 = S.materialsBaselineWeight;
  const materialsScore = (A.baseMaterialSustainability * w0 + materials.reduce((s, m) => s + m, 0)) / (w0 + materials.length);
  const sRenew = S.weights.renewable * Math.min(1, renewableShare / S.renewableTarget);
  const sGreen = S.weights.green * Math.min(1, greenShare / S.greenTarget);
  const sPerm = S.weights.permeability * (1 - imperviousShare);
  const sMat = S.weights.materials * materialsScore;
  const sustainability = clamp(100 * (sRenew + sGreen + sPerm + sMat));

  // ---- Accessibility --------------------------------------------------------------------
  const Ac = R.accessibility;
  const parts = {
    accessibleTransit: Ac.weights.accessibleTransit * saturate(F('accessibleTransit'), Ac.saturation.accessibleTransit),
    accessibleCrossing: Ac.weights.accessibleCrossing * saturate(F('accessibleCrossing'), Ac.saturation.accessibleCrossing),
    walkability: Ac.weights.walkability * saturate(F('walkability'), Ac.saturation.walkability),
    amenity: Ac.weights.amenity * saturate(F('amenity'), Ac.saturation.amenity),
  };
  const headroom = 100 - A.baseAccessibility;
  const accessibility = clamp(A.baseAccessibility + headroom * (parts.accessibleTransit + parts.accessibleCrossing + parts.walkability + parts.amenity));

  // ---- Satisfaction ---------------------------------------------------------------------
  const Sa = R.satisfaction;
  const core = (airQuality + mobility + sustainability + floodResilience + accessibility) / 5;
  const amenityBonus = Sa.amenityBonus * saturate(F('amenity'), Sa.amenitySaturation);
  const deficitPenalty = Math.min(Sa.maxDeficitPenalty, Sa.deficitPenaltyPerTurn * Math.max(0, input.maintenanceDeficit));
  const builtNow = input.infrastructure.filter((i) => i.builtTurn === input.turn).length;
  const disruption = Math.min(Sa.maxDisruption, Sa.disruptionPerItem * builtNow);
  const satisfaction = clamp(core + A.satisfactionOffset + amenityBonus - deficitPenalty + satisfactionDelta - disruption);

  // ---- Breakdowns -----------------------------------------------------------------------
  const c = (id: string, label: string, value: number, unit: string, points: number): MetricComponent => ({ id, label, value: r2(value), unit, points: r1(points) });
  const breakdown = (metric: MetricId, value: number, summary: string, components: MetricComponent[]): MetricBreakdown => ({ metric, value: r1(value), provenance: 'simulated', summary, components });
  const breakdowns: Record<MetricId, MetricBreakdown> = {
    airQuality: breakdown('airQuality', airQuality, '100 − background pollution − traffic pollution + green mitigation (simulated index, not an AQI).', [
      c('background', 'Background pollution (assumed)', background, 'index points', -background),
      c('traffic', 'Local traffic pollution', traffic, 'index points', -traffic),
      c('electric', 'Electric transit reduction', electric * 100, '% of traffic pollution', 0),
      c('mappedGreen', 'Mapped green cover', (ctx.stats.greenAreaM2 / regionArea) * 100, '% of area', baselineMitigation),
      c('newGreen', 'New green (location-weighted)', addedGreen, 'm²', addedMitigation),
    ]),
    mobility: breakdown('mobility', mobility, 'Weighted congestion (BPR travel-time index), transit capacity and network directness on the mapped roads.', [
      c('congestion', 'Congestion score', tti, 'travel-time index', M.weights.congestion * congestion),
      c('transit', 'Transit score', transitEff, 'passengers/hour', M.weights.transit * transitScore),
      c('network', 'Network directness', circuity, 'mean circuity', M.weights.network * networkScore),
      c('shift', 'Car trips shifted to other modes', shifted, 'trips/hour', 0),
      c('carTrips', 'Peak car trips', carTrips, 'trips/hour', 0),
    ]),
    sustainability: breakdown('sustainability', sustainability, 'Renewable share of energy, green cover, permeable surface and material choices.', [
      c('renewable', 'Renewable share', renewableShare * 100, '%', 100 * sRenew),
      c('green', 'Green cover', greenShare * 100, '%', 100 * sGreen),
      c('permeability', 'Permeable surface', (1 - imperviousShare) * 100, '%', 100 * sPerm),
      c('materials', 'Sustainable materials', materialsScore * 100, '%', 100 * sMat),
    ]),
    floodResilience: breakdown('floodResilience', floodResilience, `Share of a hypothetical ${r1(storm)} mm design storm handled at ${hotspots.length} simulated hotspots.`, [
      c('runoff', 'Runoff at hotspots', runoffSum, 'm³', 0),
      c('capacity', 'Drainage and storage capacity', capacitySum, 'm³', 0),
      c('flooded', 'Unmanaged runoff', floodedSum, 'm³', -(100 - floodResilience)),
    ]),
    accessibility: breakdown('accessibility', accessibility, 'Assumed baseline plus accessible transit, crossings, walkability and amenities (with diminishing returns).', [
      c('baseline', 'Baseline (assumed)', A.baseAccessibility, 'points', A.baseAccessibility),
      c('accessibleTransit', 'Accessible transit points', F('accessibleTransit'), 'points', headroom * parts.accessibleTransit),
      c('accessibleCrossing', 'Accessible crossings', F('accessibleCrossing'), 'points', headroom * parts.accessibleCrossing),
      c('walkability', 'Walkability', F('walkability'), 'points', headroom * parts.walkability),
      c('amenity', 'Amenities', F('amenity'), 'points', headroom * parts.amenity),
    ]),
    satisfaction: breakdown('satisfaction', satisfaction, 'Average of the other metrics, adjusted for amenities, events, construction disruption and unpaid maintenance.', [
      c('core', 'Average of other metrics', core, 'points', core),
      c('offset', 'Local mood (assumed)', A.satisfactionOffset, 'points', A.satisfactionOffset),
      c('amenity', 'Amenities', F('amenity'), 'points', amenityBonus),
      c('events', 'Scenario events', satisfactionDelta, 'points', satisfactionDelta),
      c('disruption', 'Construction this turn', builtNow, 'items', -disruption),
      c('deficit', 'Unpaid maintenance', input.maintenanceDeficit, 'turns', -deficitPenalty),
    ]),
  };

  return {
    metrics: {
      airQuality: r1(airQuality),
      mobility: r1(mobility),
      sustainability: r1(sustainability),
      floodResilience: r1(floodResilience),
      accessibility: r1(accessibility),
      satisfaction: r1(satisfaction),
    },
    breakdowns,
    energyDemandMWh: r1(energyDemand),
    renewableMWh: r1(renewable),
    maintenancePerTurn: r2(maintenance * input.maintenanceMultiplier),
    infrastructureCount: input.infrastructure.length,
    traffic: { carTrips: Math.round(carTrips), volumeCapacityRatio: r2(vc), travelTimeIndex: r2(tti), circuity: r2(circuity) },
    floodHotspots: hotspotResults,
    items: contributions,
    provenance: 'simulated',
    disclaimer: SIMULATION_DISCLAIMER,
  };
}

const imperviousCache = new WeakMap<RegionContext, number>();
function regionImpervious(ctx: RegionContext, impervious: Float64Array): number {
  const cached = imperviousCache.get(ctx);
  if (cached !== undefined) return cached;
  let s = 0;
  for (const cell of ctx.grid.cells) s += cell.areaM2 * (impervious[cell.index] ?? 0);
  imperviousCache.set(ctx, s);
  return s;
}
