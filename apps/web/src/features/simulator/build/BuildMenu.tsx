import { useMemo, useState } from 'react';
import type { CatalogEntry, GameState } from '@civis/engine';
import { Lock, PencilRuler, Wrench } from 'lucide-react';
import { useEngine, useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { useBuild } from '../../../stores/build.ts';
import { useMapUi } from '../../../stores/map-ui.ts';
import { href } from '../../../routes/router.ts';
import { formatPC, formatNumber } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';
import { CATEGORIES, priceLabel, shortPrice } from './categories.ts';

type Tab = (typeof CATEGORIES)[number]['id'] | 'designs';

/** The infrastructure catalog for the current game, grouped by category, plus saved designs. */
export function BuildMenu({ state, onChosen, className }: { state: GameState; onChosen?: () => void; className?: string }) {
  const engine = useEngine();
  const catalog = useEngineRead((e) => e.getInfrastructureCatalog());
  const [tab, setTab] = useState<Tab>('transportation');
  const [hint, setHint] = useState<string | null>(null);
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
  const hinted = entries.find((c) => c.definition.id === hint) ?? entries.find((c) => c.availableInScenario) ?? null;

  return (
    <section aria-label="Build" className={className}>
      <h2 className="text-lg">Build</h2>
      <div role="tablist" aria-label="Categories" className="-mx-1.5 mt-3 grid grid-cols-7">
        {[...CATEGORIES, { id: 'designs' as const, label: 'Designs', icon: PencilRuler }].map((c) => (
          <button
            key={c.id}
            role="tab"
            type="button"
            aria-selected={tab === c.id}
            onClick={() => setTab(c.id)}
            className={cx('flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl text-[10.5px] text-muted transition-colors hover:text-ink', tab === c.id && 'bg-ink/[0.09] text-ink')}
          >
            <c.icon aria-hidden className="size-[18px]" strokeWidth={1.6} />
            {c.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="-mx-2 mt-3 min-h-0 flex-1 overflow-y-auto">
        {tab === 'designs' ? (
          <>
            {designs.length === 0 ? <p className="px-2 py-3 text-sm text-muted">No designs yet.</p> : null}
            <ul>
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
                    className="min-h-12 w-full rounded-xl px-2 py-2 text-left transition-colors hover:bg-ink/[0.07] disabled:opacity-55 aria-pressed:bg-ink/[0.1]"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{b.name}</span>
                      <span className="num shrink-0 text-[13px] text-muted">{formatPC(stats.constructionCost)}</span>
                    </span>
                    <span className="num mt-0.5 block text-[12px] text-muted">
                      {valid ? `${formatNumber(stats.footprint.width)} × ${formatNumber(stats.footprint.depth)} m` : 'Unfinished. Complete it in the Workshop.'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <a href={href('/workshop')} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm text-ink hover:bg-ink/[0.07]">
              <Wrench aria-hidden className="size-4" /> Open the Workshop
            </a>
          </>
        ) : (
          <ul>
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
                    onPointerEnter={() => setHint(d.id)}
                    onFocus={() => setHint(d.id)}
                    className="min-h-12 w-full rounded-xl px-2 py-2 text-left transition-colors hover:bg-ink/[0.07] disabled:cursor-not-allowed disabled:hover:bg-transparent aria-pressed:bg-ink/[0.1]"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={cx('flex min-w-0 items-center gap-1.5 text-sm', disabled && 'text-faint')}>
                        {disabled ? <Lock aria-hidden className="size-3.5 shrink-0" /> : null}
                        <span className="truncate">{d.name}</span>
                      </span>
                      <span className="num shrink-0 text-[13px] text-muted">{shortPrice(d)}</span>
                    </span>
                    {reason ? <span className="mt-0.5 block text-[12px] leading-snug text-faint">{reason}</span> : null}
                    <span id={`desc-${d.id}`} className="sr-only">
                      {d.description} {priceLabel(d)}. {entry.eligibleTargets} possible places on this map{d.maxPerGame !== null ? `, up to ${d.maxPerGame} per game` : ''}.
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {/* Details follow the pointer or keyboard focus, so the list itself stays short. */}
      {hinted ? (
        <div aria-hidden className="mt-2 hidden min-h-[4.75rem] border-t border-line pt-3 text-[12px] leading-snug text-muted md:block">
          <p>{hinted.definition.description}</p>
          <p className="num mt-1 text-faint">
            {hinted.eligibleTargets} places{hinted.definition.maxPerGame !== null ? `, ${hinted.definition.maxPerGame} per game` : ''}
          </p>
        </div>
      ) : null}
    </section>
  );
}
