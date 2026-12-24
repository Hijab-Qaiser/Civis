/**
 * Blueprint validation and statistics. Pure functions: editing a blueprint never charges the
 * player; only constructing it does (see engine.placeInfrastructure).
 *
 * Base effects are expressed per unit of the base's capacity and are scaled by the final
 * capacity (base capacity × capacity multipliers + capacity additions). Component effects are
 * added as-is, multiplied by the component count.
 */
import type { Effect } from '../catalog/types.ts';
import type { BlueprintComponentRef } from '../types/game.ts';
import type { BlueprintIssue, BlueprintStats, ComponentCategory, WorkshopBaseDefinition, WorkshopComponentDefinition } from './types.ts';

export interface WorkshopCatalog {
  readonly bases: ReadonlyMap<string, WorkshopBaseDefinition>;
  readonly components: ReadonlyMap<string, WorkshopComponentDefinition>;
}

export function createWorkshopCatalog(bases: readonly WorkshopBaseDefinition[], components: readonly WorkshopComponentDefinition[]): WorkshopCatalog {
  return { bases: new Map(bases.map((b) => [b.id, b])), components: new Map(components.map((c) => [c.id, c])) };
}

export const MAX_BLUEPRINT_NAME = 60;

export function validateBlueprintName(name: string): BlueprintIssue | null {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_BLUEPRINT_NAME) {
    return { code: 'INVALID_NAME', message: `Blueprint name must be 1–${MAX_BLUEPRINT_NAME} characters`, componentId: null };
  }
  return null;
}

/** Validate a base + component selection. Returns all issues (empty when valid). */
export function validateComposition(catalog: WorkshopCatalog, baseId: string, refs: readonly BlueprintComponentRef[]): BlueprintIssue[] {
  const issues: BlueprintIssue[] = [];
  const base = catalog.bases.get(baseId);
  if (!base) return [{ code: 'UNKNOWN_BASE', message: `Unknown base structure "${baseId}"`, componentId: null }];

  const present = new Map<string, number>();
  for (const ref of refs) {
    if (!Number.isInteger(ref.count) || ref.count < 1) {
      issues.push({ code: 'INVALID_COUNT', message: `Component count must be a positive integer`, componentId: ref.componentId });
      continue;
    }
    present.set(ref.componentId, (present.get(ref.componentId) ?? 0) + ref.count);
  }
  const perCategory = new Map<ComponentCategory, number>();
  for (const [id, count] of present) {
    const c = catalog.components.get(id);
    if (!c) {
      issues.push({ code: 'UNKNOWN_COMPONENT', message: `Unknown component "${id}"`, componentId: id });
      continue;
    }
    if (!base.allowedCategories.includes(c.category) || (c.allowedBases !== null && !c.allowedBases.includes(base.id))) {
      issues.push({ code: 'CATEGORY_NOT_ALLOWED', message: `${c.name} cannot be added to a ${base.name}`, componentId: id });
    }
    if (count > c.maxCount) issues.push({ code: 'TOO_MANY', message: `At most ${c.maxCount} × ${c.name}`, componentId: id });
    perCategory.set(c.category, (perCategory.get(c.category) ?? 0) + 1);
    for (const other of c.incompatibleWith) {
      if (present.has(other) && id < other) {
        const o = catalog.components.get(other);
        issues.push({ code: 'INCOMPATIBLE_COMPONENTS', message: `${c.name} is not compatible with ${o?.name ?? other}`, componentId: id });
      }
    }
    if (c.requiresAny.length > 0 && !c.requiresAny.some((r) => present.has(r))) {
      const names = c.requiresAny.map((r) => catalog.components.get(r)?.name ?? r).join(' or ');
      issues.push({ code: 'MISSING_REQUIRED_COMPONENT', message: `${c.name} requires ${names}`, componentId: id });
    }
  }
  // Symmetric incompatibilities declared on only one side.
  for (const [id] of present) {
    const c = catalog.components.get(id);
    if (!c) continue;
    for (const [otherId] of present) {
      const o = catalog.components.get(otherId);
      if (o && o.incompatibleWith.includes(id) && !c.incompatibleWith.includes(otherId) && id < otherId) {
        issues.push({ code: 'INCOMPATIBLE_COMPONENTS', message: `${c.name} is not compatible with ${o.name}`, componentId: id });
      }
    }
  }
  for (const cat of base.singleChoiceCategories) {
    if ((perCategory.get(cat) ?? 0) > 1) issues.push({ code: 'TOO_MANY', message: `Choose only one ${cat} option`, componentId: null });
  }
  for (const cat of base.requiredCategories) {
    if ((perCategory.get(cat) ?? 0) === 0) issues.push({ code: 'MISSING_REQUIRED_COMPONENT', message: `A ${base.name} needs a ${cat} component`, componentId: null });
  }
  return issues;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Compute blueprint statistics (valid or not — `valid` and `issues` say which). */
export function calculateBlueprintStats(catalog: WorkshopCatalog, baseId: string, refs: readonly BlueprintComponentRef[]): BlueprintStats {
  const issues = validateComposition(catalog, baseId, refs);
  const base = catalog.bases.get(baseId);
  if (!base) {
    return {
      valid: false,
      issues,
      constructionCost: 0,
      maintenanceCost: 0,
      capacity: 0,
      capacityUnit: '',
      sustainabilityScore: 0,
      accessibilityScore: 0,
      footprint: { width: 0, depth: 0, areaM2: 0 },
      energyDemandMWh: 0,
      renewableMWh: 0,
      effects: [],
      performanceScore: 0,
      costBreakdown: [],
    };
  }
  let cost = base.cost;
  let maintenance = base.maintenance;
  let capacityMultiplier = 1;
  let capacityAdd = 0;
  let depthAdd = 0;
  let sustainability = base.baseSustainability;
  let accessibility = base.baseAccessibility;
  const componentEffects: Effect[] = [];
  const breakdown: { id: string; name: string; count: number; cost: number; maintenance: number }[] = [
    { id: base.id, name: base.name, count: 1, cost: base.cost, maintenance: base.maintenance },
  ];
  for (const ref of refs) {
    const c = catalog.components.get(ref.componentId);
    if (!c || !Number.isInteger(ref.count) || ref.count < 1) continue;
    cost += c.cost * ref.count;
    maintenance += c.maintenance * ref.count;
    capacityMultiplier *= c.capacityMultiplier ** ref.count;
    capacityAdd += c.capacityAdd * ref.count;
    depthAdd += c.footprintDepthAdd * ref.count;
    sustainability += c.sustainabilityPoints * ref.count;
    accessibility += c.accessibilityPoints * ref.count;
    for (const e of c.effects) componentEffects.push({ ...e, amount: e.amount * ref.count });
    breakdown.push({ id: c.id, name: c.name, count: ref.count, cost: c.cost * ref.count, maintenance: c.maintenance * ref.count });
  }
  const capacity = base.capacity.value * capacityMultiplier + capacityAdd;
  // Base effects are defined at nominal capacity and scale with the capacity ratio.
  const ratio = base.capacity.value > 0 ? capacity / base.capacity.value : 1;
  const baseEffects = base.effects.map((e) => ({ ...e, amount: e.amount * (e.factor === 'energyDemandMWh' ? Math.sqrt(ratio) : ratio) }));
  // Merge effects with the same factor and radius.
  const merged = new Map<string, Effect>();
  for (const e of [...baseEffects, ...componentEffects]) {
    const key = `${e.factor}|${e.radiusM ?? 'global'}|${e.per ?? 'unit'}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, amount: prev.amount + e.amount } : e);
  }
  const effects = [...merged.values()].map((e) => ({ ...e, amount: round2(e.amount) }));
  const energyDemand = effects.filter((e) => e.factor === 'energyDemandMWh').reduce((s, e) => s + e.amount, 0);
  const renewable = effects.filter((e) => e.factor === 'renewableMWh').reduce((s, e) => s + e.amount, 0);
  const width = base.footprint.width;
  const depth = base.footprint.depth + depthAdd;
  const sus = clamp(sustainability + (energyDemand > 0 ? Math.min(20, (renewable / energyDemand) * 20) : 10), 0, 100);
  const acc = clamp(accessibility, 0, 100);
  const capRatio = Math.min(2, capacity / base.capacity.value);
  const performance = clamp(35 * (capRatio / 2) + 35 * (sus / 100) + 30 * (acc / 100), 0, 100);
  return {
    valid: issues.length === 0,
    issues,
    constructionCost: round2(cost),
    maintenanceCost: round2(maintenance),
    capacity: round2(capacity),
    capacityUnit: base.capacity.unit,
    sustainabilityScore: Math.round(sus),
    accessibilityScore: Math.round(acc),
    footprint: { width, depth, areaM2: round2(width * depth) },
    energyDemandMWh: round2(Math.max(0, energyDemand)),
    renewableMWh: round2(renewable),
    effects,
    performanceScore: Math.round(performance),
    costBreakdown: breakdown,
  };
}
