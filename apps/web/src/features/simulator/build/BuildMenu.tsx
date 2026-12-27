import { useMemo, useState } from 'react';
import type { CatalogEntry, GameState } from '@civis/engine';
import { Lock, PencilRuler, Wrench } from 'lucide-react';
import { useEngine, useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { useBuild } from '../../../stores/build.ts';
import { useMapUi } from '../../../stores/map-ui.ts';
import { href } from '../../../routes/router.ts';
import { formatPC, formatNumber } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';
import { CATEGORIES, priceLabel } from './categories.ts';

type Tab = (typeof CATEGORIES)[number]['id'] | 'designs';

/** The infrastructure catalog for the current game, grouped by category, plus saved designs. */
export function BuildMenu({ state, onChosen, className }: { state: GameState; onChosen?: () => void; className?: string }) {
  const engine = useEngine();
  const catalog = useEngineRead((e) => e.getInfrastructureCatalog());
  const [tab, setTab] = useState<Tab>('transportation');
  const activeTool = useBuild((s) => s.tool);
  const designs = useMemo(
    () =>
      state.blueprints.map((b) => {
        const stats = engine.calculateBlueprintStats({ baseId: b.baseId, components: b.components });
        return { blueprint: b, stats, valid: engine.validateBlueprint({ name: b.name, baseId: b.baseId, components: b.components }).valid };
      }),
    [engine, state.blueprints],
  );

  const choose = (entry: CatalogEntry) => {
    const d = entry.definition;
    useMapUi.getState().select(null);
    useBuild.getState().start({ kind: 'catalog', definitionId: d.id, mode: d.placement.mode, name: d.name });
    onChosen?.();
  };

  const entries = catalog.filter((c) => c.definition.category === tab);

  return (
    <section aria-label="Build" className={className}>
      <h2 className="text-sm font-semibold">Build</h2>
      <p className="num mt-0.5 text-[12px] text-muted">Budget {formatPC(state.budget.balance, { unlimited: state.budget.unlimited })}. Prices and effects are gameplay values.</p>
      <div role="tablist" aria-label="Categories" className="mt-3 grid grid-cols-4 gap-1 sm:grid-cols-7">
        {[...CATEGORIES, { id: 'designs' as const, label: 'Designs', icon: PencilRuler }].map((c) => (
          <button
            key={c.id}
            role="tab"
            type="button"
            aria-selected={tab === c.id}
            onClick={() => setTab(c.id)}
            className={cx('flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] text-muted hover:bg-white/5', tab === c.id && 'bg-white/[0.07] text-ink')}
          >
            <c.icon aria-hidden className="size-4" />
            {c.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === 'designs' ? (
          <>
            {designs.length === 0 ? <p className="py-4 text-sm text-muted">No saved designs yet. Create one in the Infrastructure Workshop.</p> : null}
            <ul className="space-y-1.5">
              {designs.map(({ blueprint: b, stats, valid }) => (
                <li key={b.id}>
                  <button
                    type="button"
                    disabled={!valid}
                    aria-pressed={activeTool?.kind === 'blueprint' && activeTool.blueprintId === b.id}
                    onClick={() => {
                      useMapUi.getState().select(null);
                      useBuild.getState().start({ kind: 'blueprint', blueprintId: b.id, name: b.name });
                      onChosen?.();
                    }}
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-left hover:border-line-strong disabled:opacity-55 aria-pressed:border-lavender"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{b.name}</span>
                      <span className="num shrink-0 text-[13px] text-mint">{formatPC(stats.constructionCost)}</span>
                    </span>
                    <span className="num mt-0.5 block text-[12px] text-muted">
                      v{b.version} · {formatNumber(stats.footprint.width)} × {formatNumber(stats.footprint.depth)} m · {valid ? `${formatPC(stats.maintenanceCost)}/turn upkeep` : 'Unfinished: complete it in the Workshop'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <a href={href('/workshop')} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-lavender hover:bg-white/5">
              <Wrench aria-hidden className="size-4" /> Open the Infrastructure Workshop
            </a>
          </>
        ) : (
          <ul className="space-y-1.5">
            {entries.map((entry) => {
              const d = entry.definition;
              const disabled = !entry.availableInScenario || entry.eligibleTargets === 0;
              const reason = entry.unavailableReason ?? (entry.eligibleTargets === 0 ? 'No eligible place on this map.' : null);
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={activeTool?.kind === 'catalog' && activeTool.definitionId === d.id}
                    aria-describedby={`desc-${d.id}`}
                    onClick={() => choose(entry)}
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-left transition-colors hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-55 aria-pressed:border-lavender aria-pressed:bg-lavender/10"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                        {disabled ? <Lock aria-hidden className="size-3.5 shrink-0 text-faint" /> : null}
                        <span className="truncate">{d.name}</span>
                      </span>
                      <span className="num shrink-0 text-[12px] text-mint">{priceLabel(d)}</span>
                    </span>
                    <span id={`desc-${d.id}`} className="mt-0.5 block text-[12px] leading-snug text-muted">
                      {reason ?? d.description}
                    </span>
                    {!disabled ? <span className="num mt-1 block text-[11px] text-faint">{entry.eligibleTargets} possible places on this map{d.maxPerGame !== null ? ` · up to ${d.maxPerGame} per game` : ''}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
