import { useMemo } from 'react';
import type { BlueprintComponentRef, CivisEngine, ComponentCategory, WorkshopBaseDefinition, WorkshopComponentDefinition } from '@civis/engine';
import { Accessibility, Armchair, BatteryCharging, Droplets, GripVertical, Home, Minus, Plus, Sparkles, type LucideIcon } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { addComponent, countOf, removeComponent, useWorkshop } from '../../stores/workshop.ts';
import { formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';

export const COMPONENT_CATEGORY_META: Readonly<Record<ComponentCategory, { label: string; icon: LucideIcon }>> = {
  material: { label: 'Material', icon: Home },
  roofing: { label: 'Roofing', icon: Home },
  energy: { label: 'Energy', icon: BatteryCharging },
  water: { label: 'Water', icon: Droplets },
  accessibility: { label: 'Accessibility', icon: Accessibility },
  capacity: { label: 'Capacity', icon: Armchair },
  amenity: { label: 'Amenities', icon: Sparkles },
};

const BLOCKING = new Set(['INCOMPATIBLE_COMPONENTS', 'CATEGORY_NOT_ALLOWED', 'TOO_MANY', 'UNKNOWN_COMPONENT']);

export interface ComponentStatus {
  readonly count: number;
  /** Engine message explaining why it cannot be added, if so. */
  readonly blocked: string | null;
  /** Engine message for something it still needs (it can be added; the design stays unfinished). */
  readonly needs: string | null;
  /** Already at its maximum count. */
  readonly full: boolean;
}

/** What adding each component would do, judged by the engine's own blueprint validation. */
export function componentStatuses(engine: CivisEngine, base: WorkshopBaseDefinition, components: readonly BlueprintComponentRef[], all: readonly WorkshopComponentDefinition[]): Map<string, ComponentStatus> {
  const byId = new Map(all.map((c) => [c.id, c]));
  const current = engine.validateBlueprint({ name: 'draft', baseId: base.id, components }).issues;
  const before = new Set(current.map((i) => i.message));
  const out = new Map<string, ComponentStatus>();
  for (const c of all) {
    const count = countOf(components, c.id);
    // Already in the design: report a prerequisite it is still missing.
    const missing = count > 0 ? (current.find((i) => i.code === 'MISSING_REQUIRED_COMPONENT' && i.componentId === c.id)?.message ?? null) : null;
    if (count >= c.maxCount) {
      out.set(c.id, { count, blocked: null, needs: missing, full: true });
      continue;
    }
    const next = addComponent(components, c, base, byId);
    const added = engine.validateBlueprint({ name: 'draft', baseId: base.id, components: next }).issues.filter((i) => !before.has(i.message));
    const blocking = added.find((i) => BLOCKING.has(i.code));
    const needs = added.find((i) => i.code === 'MISSING_REQUIRED_COMPONENT' && i.componentId === c.id);
    out.set(c.id, { count, blocked: blocking?.message ?? null, needs: needs?.message ?? missing, full: false });
  }
  return out;
}

export function ComponentPalette({ base, className }: { base: WorkshopBaseDefinition; className?: string }) {
  const engine = useEngine();
  const components = useWorkshop((s) => s.components);
  const focus = useWorkshop((s) => s.focus);
  const catalog = useMemo(() => engine.getWorkshopCatalog().components, [engine]);
  const byId = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const statuses = useMemo(() => componentStatuses(engine, base, components, catalog), [engine, base, components, catalog]);
  const add = (c: WorkshopComponentDefinition) => useWorkshop.getState().setComponents(addComponent(useWorkshop.getState().components, c, base, byId));
  const remove = (id: string) => useWorkshop.getState().setComponents(removeComponent(useWorkshop.getState().components, id));

  return (
    <section aria-label="Components" className={className}>
      {base.allowedCategories.map((cat) => {
        const meta = COMPONENT_CATEGORY_META[cat];
        const items = catalog.filter((c) => c.category === cat && (c.allowedBases === null || c.allowedBases.includes(base.id)));
        if (items.length === 0) return null;
        const required = base.requiredCategories.includes(cat);
        const single = base.singleChoiceCategories.includes(cat);
        return (
          <div key={cat} className="mt-4 first:mt-0">
            <h3 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
              <meta.icon aria-hidden className="size-3.5" /> {meta.label}
              {required ? <span className="normal-case tracking-normal text-lavender">· required</span> : null}
              {single ? <span className="normal-case tracking-normal">· choose one</span> : null}
            </h3>
            <ul className="mt-1.5 space-y-1.5">
              {items.map((c) => {
                const s = statuses.get(c.id) ?? { count: 0, blocked: null, needs: null, full: false };
                const canAdd = !s.blocked && !s.full;
                return (
                  <li
                    key={c.id}
                    draggable={canAdd}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-civis-component', c.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onMouseEnter={() => s.count > 0 && useWorkshop.getState().setFocus(c.id)}
                    onMouseLeave={() => focus === c.id && useWorkshop.getState().setFocus(null)}
                    className={cx('group rounded-xl border bg-surface-2 p-2.5 transition-colors', s.count > 0 ? 'border-lavender/60' : 'border-line', focus === c.id && 'bg-lavender/10', canAdd && 'cursor-grab')}
                  >
                    <div className="flex items-start gap-2">
                      {canAdd ? <GripVertical aria-hidden className="mt-0.5 size-4 shrink-0 text-faint group-hover:text-muted" /> : <span className="w-4 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium">{c.name}</span>
                          <span className="num shrink-0 text-[12px] text-mint">{c.cost === 0 ? 'Included' : `+${formatPC(c.cost)}`}</span>
                        </div>
                        <p className="mt-0.5 text-[12px] leading-snug text-muted">{s.blocked ?? c.description}</p>
                        {!s.blocked && s.needs ? <p className="mt-0.5 text-[12px] text-lavender">{s.needs}</p> : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label={c.name}>
                        {s.count > 0 ? (
                          <button type="button" onClick={() => remove(c.id)} aria-label={`Remove ${c.name}`} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-ink">
                            <Minus aria-hidden className="size-4" />
                          </button>
                        ) : null}
                        {s.count > 1 ? <span className="num w-4 text-center text-sm">{s.count}</span> : null}
                        {canAdd ? (
                          <button type="button" onClick={() => add(c)} aria-label={single && components.some((x) => byId.get(x.componentId)?.category === cat) ? `Switch to ${c.name}` : `Add ${c.name}`} className="grid size-9 place-items-center rounded-lg bg-lavender/15 text-lavender hover:bg-lavender/25">
                            <Plus aria-hidden className="size-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
