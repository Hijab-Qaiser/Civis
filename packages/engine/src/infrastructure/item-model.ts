/**
 * Resolves what a placed item does: its effects (with upgrades applied and per-metre / per-m²
 * scaling resolved), its recurring maintenance and the key used for diminishing returns.
 */
import type { Effect, InfrastructureDefinition, UpgradeDefinition } from '../catalog/types.ts';
import type { PlacedInfrastructure } from '../types/game.ts';

export interface ItemRegistry {
  readonly catalog: ReadonlyMap<string, InfrastructureDefinition>;
}

export const BLUEPRINT_PREFIX = 'blueprint:';

/** An effect with its amount already scaled to this item (no `per`). */
export interface ResolvedEffect {
  readonly factor: Effect['factor'];
  readonly amount: number;
  readonly radiusM: number | null;
}

export interface ItemModel {
  readonly effects: readonly ResolvedEffect[];
  readonly maintenancePerTurn: number;
  /** Items sharing a key show diminishing returns (stackingDecay^(rank)). */
  readonly stackingKey: string;
  readonly stackingDecay: number;
}

const scale = (e: Effect, quantity: number): number => (e.per === 'metre' || e.per === 'squareMetre' ? e.amount * quantity : e.amount);

/** Upgrade cost/maintenance unit: per metre for per-metre items, flat otherwise. */
export function upgradeUnits(def: InfrastructureDefinition, quantity: number): number {
  return def.cost.unit === 'perMetre' ? quantity : 1;
}

export function upgradeCost(def: InfrastructureDefinition, upgrade: UpgradeDefinition, quantity: number): number {
  return Math.round(upgrade.cost * upgradeUnits(def, quantity));
}

/**
 * Quantity that produces effects. When a retrofit's construction cost is capped (very large
 * roofs), the installation is sized to the cap: effects stop growing at cap ÷ unit cost.
 */
export function effectiveQuantity(def: InfrastructureDefinition, quantity: number): number {
  if (def.cost.unit === 'each' || def.cost.maxConstruction === null || def.cost.construction <= 0) return quantity;
  return Math.min(quantity, def.cost.maxConstruction / def.cost.construction);
}

export function resolveItemModel(item: PlacedInfrastructure, registry: ItemRegistry): ItemModel | null {
  if (item.origin === 'blueprint') {
    const snap = item.blueprint;
    if (!snap) return null;
    return {
      effects: snap.stats.effects.map((e) => ({ factor: e.factor, amount: scale(e, item.quantity), radiusM: e.radiusM ?? null })),
      maintenancePerTurn: snap.stats.maintenanceCost,
      stackingKey: `blueprint-base:${snap.baseId}`,
      stackingDecay: 0.85,
    };
  }
  const def = registry.catalog.get(item.definitionId);
  if (!def) return null;
  const q = effectiveQuantity(def, item.quantity);
  let multiplier = 1;
  const extra: ResolvedEffect[] = [];
  let maintenance = def.cost.maintenance * (def.cost.unit === 'each' ? 1 : q);
  for (const upId of item.upgrades) {
    const up = def.upgrades.find((u) => u.id === upId);
    if (!up) continue;
    multiplier *= up.effectMultiplier;
    maintenance += up.maintenanceDelta * upgradeUnits(def, item.quantity);
    for (const e of up.extraEffects) extra.push({ factor: e.factor, amount: scale(e, q), radiusM: e.radiusM ?? null });
  }
  const base = def.effects.map((e) => ({ factor: e.factor, amount: scale(e, q) * multiplier, radiusM: e.radiusM ?? null }));
  return {
    effects: [...base, ...extra],
    maintenancePerTurn: Math.round(maintenance * 100) / 100,
    stackingKey: def.id,
    stackingDecay: def.stackingDecay,
  };
}
