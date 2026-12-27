/**
 * The design being edited in the Infrastructure Workshop. Only the draft lives here; validity,
 * stats and every rule come from the engine (`validateBlueprint`, `calculateBlueprintStats`).
 * Kept in memory so a design survives a trip to the city and back.
 */
import { create } from 'zustand';
import type { Blueprint, BlueprintComponentRef, WorkshopBaseDefinition, WorkshopComponentDefinition } from '@civis/engine';

export interface WorkshopDraft {
  /** The saved blueprint being edited, or null for a new design. */
  readonly editingId: string | null;
  readonly name: string;
  readonly baseId: string | null;
  readonly components: readonly BlueprintComponentRef[];
}

interface WorkshopStore extends WorkshopDraft {
  /** True when the draft differs from what was last saved or loaded. */
  dirty: boolean;
  exploded: boolean;
  /** Component (or 'base') highlighted in the 3D stage and the parts list. */
  focus: string | null;
  newDesign(baseId: string, name: string): void;
  load(b: Blueprint): void;
  setName(name: string): void;
  setBase(baseId: string): void;
  setComponents(components: readonly BlueprintComponentRef[]): void;
  markSaved(id: string): void;
  setExploded(on: boolean): void;
  setFocus(id: string | null): void;
  clear(): void;
}

const EMPTY: WorkshopDraft = { editingId: null, name: '', baseId: null, components: [] };

export const useWorkshop = create<WorkshopStore>()((set) => ({
  ...EMPTY,
  dirty: false,
  exploded: false,
  focus: null,
  newDesign: (baseId, name) => set({ editingId: null, baseId, name, components: [], dirty: true, focus: null }),
  load: (b) => set({ editingId: b.id, name: b.name, baseId: b.baseId, components: b.components.map((c) => ({ ...c })), dirty: false, focus: null }),
  setName: (name) => set({ name, dirty: true }),
  setBase: (baseId) => set({ baseId, dirty: true }),
  setComponents: (components) => set({ components, dirty: true }),
  markSaved: (id) => set({ editingId: id, dirty: false }),
  setExploded: (exploded) => set({ exploded }),
  setFocus: (focus) => set({ focus }),
  clear: () => set({ ...EMPTY, dirty: false, focus: null }),
}));

export function countOf(components: readonly BlueprintComponentRef[], id: string): number {
  return components.find((c) => c.componentId === id)?.count ?? 0;
}

/**
 * Adds one of a component. In a single-choice category (one material, one roof) the new choice
 * replaces the old one, which is what people expect when they pick a different material.
 */
export function addComponent(components: readonly BlueprintComponentRef[], component: WorkshopComponentDefinition, base: WorkshopBaseDefinition | undefined, byId: ReadonlyMap<string, WorkshopComponentDefinition>): BlueprintComponentRef[] {
  let next = components.map((c) => ({ ...c }));
  if (base?.singleChoiceCategories.includes(component.category)) {
    next = next.filter((c) => byId.get(c.componentId)?.category !== component.category || c.componentId === component.id);
  }
  const existing = next.find((c) => c.componentId === component.id);
  if (existing) {
    if (base?.singleChoiceCategories.includes(component.category)) return next;
    existing.count += 1;
  } else next.push({ componentId: component.id, count: 1 });
  return next;
}

export function removeComponent(components: readonly BlueprintComponentRef[], id: string): BlueprintComponentRef[] {
  return components.flatMap((c) => (c.componentId !== id ? [{ ...c }] : c.count > 1 ? [{ ...c, count: c.count - 1 }] : []));
}
