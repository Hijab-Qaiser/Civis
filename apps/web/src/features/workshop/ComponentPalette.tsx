import { useMemo, useState } from 'react';
import type { BlueprintComponentRef, CivisEngine, ComponentCategory, WorkshopBaseDefinition, WorkshopComponentDefinition } from '@civis/engine';
import { Accessibility, Armchair, BatteryCharging, BrickWall, Check, Droplets, House, Minus, Plus, Trees, type LucideIcon } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { addComponent, countOf, removeComponent, useWorkshop } from '../../stores/workshop.ts';
import { formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';

export const COMPONENT_CATEGORY_META: Readonly<Record<ComponentCategory, { label: string; short: string; icon: LucideIcon }>> = {
  material: { label: 'Material', short: 'Material', icon: BrickWall },
  roofing: { label: 'Roofing', short: 'Roof', icon: House },
  energy: { label: 'Energy', short: 'Energy', icon: BatteryCharging },
  water: { label: 'Water', short: 'Water', icon: Droplets },
  accessibility: { label: 'Accessibility', short: 'Access', icon: Accessibility },
  capacity: { label: 'Capacity', short: 'Size', icon: Armchair },
  amenity: { label: 'Amenities', short: 'Extras', icon: Trees },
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

/** The component library: one category at a time, each part a single row that can be dragged or added. */
export function ComponentPalette({ base, className }: { base: WorkshopBaseDefinition; className?: string }) {
  const engine = useEngine();
  const components = useWorkshop((s) => s.components);
  const focus = useWorkshop((s) => s.focus);
  const catalog = useMemo(() => engine.getWorkshopCatalog().components, [engine]);
  const byId = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const statuses = useMemo(() => componentStatuses(engine, base, components, catalog), [engine, base, components, catalog]);
  const add = (c: WorkshopComponentDefinition) => useWorkshop.getState().setComponents(addComponent(useWorkshop.getState().components, c, base, byId));
  const remove = (id: string) => useWorkshop.getState().setComponents(removeComponent(useWorkshop.getState().components, id));

  const itemsOf = (cat: ComponentCategory) => catalog.filter((c) => c.category === cat && (c.allowedBases === null || c.allowedBases.includes(base.id)));
  const categories = base.allowedCategories.filter((cat) => itemsOf(cat).length > 0);
  const [chosen, setTab] = useState<ComponentCategory>(categories[0] ?? 'material');
  const tab = categories.includes(chosen) ? chosen : (categories[0] ?? 'material');
  const [hint, setHint] = useState<string | null>(null);
  const items = itemsOf(tab);
  const hinted = items.find((c) => c.id === hint) ?? items[0];
  const single = base.singleChoiceCategories.includes(tab);
  const filled = (cat: ComponentCategory) => components.some((x) => byId.get(x.componentId)?.category === cat);

  return (
    <section aria-label="Components" className={cx('flex min-h-0 flex-col', className)}>
      <div role="tablist" aria-label="Component categories" className="-mx-1.5 grid shrink-0" style={{ gridTemplateColumns: `repeat(${categories.length}, minmax(0, 1fr))` }}>
        {categories.map((cat) => {
          const meta = COMPONENT_CATEGORY_META[cat];
          const missing = base.requiredCategories.includes(cat) && !filled(cat);
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={tab === cat}
              aria-label={[meta.short, meta.label !== meta.short && meta.label, missing && 'required'].filter(Boolean).join(', ')}
              title={meta.label}
              onClick={() => setTab(cat)}
              className={cx('relative flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl text-[10.5px] text-muted transition-colors hover:text-ink', tab === cat && 'bg-ink/[0.09] text-ink')}
            >
              <meta.icon aria-hidden className="size-[18px]" strokeWidth={1.6} />
              {meta.short}
              {missing ? <span aria-hidden className="absolute right-2 top-1.5 size-1.5 rounded-full bg-pink" /> : null}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" aria-label={COMPONENT_CATEGORY_META[tab].label} className="-mx-2 mt-3 min-h-0 flex-1 overflow-y-auto">
      <ul>
        {items.map((c) => {
          const s = statuses.get(c.id) ?? { count: 0, blocked: null, needs: null, full: false };
          const canAdd = !s.blocked && !s.full;
          const note = s.blocked ?? s.needs;
          return (
            <li
              key={c.id}
              draggable={canAdd}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-civis-component', c.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onMouseEnter={() => {
                setHint(c.id);
                if (s.count > 0) useWorkshop.getState().setFocus(c.id);
              }}
              onMouseLeave={() => focus === c.id && useWorkshop.getState().setFocus(null)}
              onFocus={() => setHint(c.id)}
              className={cx('flex min-h-13 items-center gap-2 rounded-xl py-1.5 pl-2 pr-1 transition-colors', focus === c.id ? 'bg-ink/[0.1]' : 'hover:bg-ink/[0.06]', canAdd && 'cursor-grab')}
            >
              <div className="min-w-0 flex-1">
                <p className={cx('text-sm leading-snug', s.blocked && 'text-faint')}>{c.name}</p>
                <p className="num text-[12px] leading-snug text-muted">{note ?? (c.cost === 0 ? 'Included' : formatPC(c.cost))}</p>
                <span className="sr-only">{c.description}</span>
              </div>
              <div className="flex shrink-0 items-center" role="group" aria-label={c.name}>
                {s.count > 0 ? (
                  <button type="button" onClick={() => remove(c.id)} aria-label={`Remove ${c.name}`} title="Remove" className="grid size-11 place-items-center rounded-full text-muted hover:bg-ink/[0.08] hover:text-ink">
                    <Minus aria-hidden className="size-4" />
                  </button>
                ) : null}
                {s.count > 1 ? <span className="num w-4 text-center text-sm">{s.count}</span> : null}
                {canAdd ? (
                  <button type="button" onClick={() => add(c)} aria-label={single && filled(tab) ? `Switch to ${c.name}` : `Add ${c.name}`} title={single && filled(tab) ? 'Switch' : 'Add'} className="grid size-11 place-items-center rounded-full hover:bg-ink/[0.1]">
                    <Plus aria-hidden className="size-4" />
                  </button>
                ) : s.count > 0 ? (
                  <span aria-hidden className="grid size-11 place-items-center">
                    <Check className="size-4 text-mint" />
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      </div>
      {hinted ? (
        <p aria-hidden className="mt-2 hidden min-h-[3.75rem] shrink-0 border-t border-line pt-3 text-[12px] leading-snug text-muted lg:block">
          {hinted.description}
        </p>
      ) : null}
    </section>
  );
}
