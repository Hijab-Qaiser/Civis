import { useMemo, useState, type DragEvent, type ReactNode } from 'react';
import type { Blueprint, GameState, WorkshopBaseDefinition } from '@civis/engine';
import { AlertTriangle, ArrowLeft, Copy, Expand, Hammer, LayoutGrid, Minimize2, Plus, Save, Trash2, Wrench } from 'lucide-react';
import { RequireGame } from '../../components/RequireGame.tsx';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { Button, IconButton } from '../../design-system/Button.tsx';
import { Dialog } from '../../design-system/Dialog.tsx';
import { Meter } from '../../design-system/controls.tsx';
import { Wordmark } from '../../design-system/Wordmark.tsx';
import { href, navigate } from '../../routes/router.ts';
import { useBuild } from '../../stores/build.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { toast } from '../../stores/toasts.ts';
import { addComponent, useWorkshop } from '../../stores/workshop.ts';
import { formatNumber, formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { CATEGORY_BY_ID } from '../simulator/build/categories.ts';
import { ComponentPalette, componentStatuses } from './ComponentPalette.tsx';
import { WorkshopStage } from './WorkshopStage.tsx';

/** Infrastructure Workshop: design custom infrastructure from a base and components. */
export default function WorkshopPage() {
  return <RequireGame what="the Infrastructure Workshop">{(state) => <Workshop state={state} />}</RequireGame>;
}

function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="flex items-center gap-2 border-b border-line px-3 py-2 md:px-5">
      <a href={href('/play')} className="inline-flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-white/5 hover:text-ink" aria-label="Back to the city">
        <ArrowLeft aria-hidden className="size-[18px]" />
      </a>
      <a href={href('/')} aria-label="Civis home" className="hidden sm:block">
        <Wordmark size="sm" />
      </a>
      <span aria-hidden className="hidden text-faint sm:inline">
        /
      </span>
      <h1 data-route-focus tabIndex={-1} className="flex items-center gap-2 truncate text-base font-medium outline-none">
        <Wrench aria-hidden className="size-4 text-lavender" />
        <span className="hidden sm:inline">Infrastructure Workshop</span>
        <span className="sm:hidden">Workshop</span>
      </h1>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}

function Workshop({ state }: { state: GameState }) {
  const engine = useEngine();
  const catalog = useMemo(() => engine.getWorkshopCatalog(), [engine]);
  const baseId = useWorkshop((s) => s.baseId);
  const base = catalog.bases.find((b) => b.id === baseId);
  return (
    <main id="main" className="flex h-dvh flex-col bg-midnight">
      {base ? <Editor state={state} base={base} /> : <Start state={state} bases={catalog.bases} />}
    </main>
  );
}

/** Choose a base for a new design, or open a saved one. */
function Start({ state, bases }: { state: GameState; bases: readonly WorkshopBaseDefinition[] }) {
  const engine = useEngine();
  return (
    <>
      <Header />
      <div className="mx-auto w-full max-w-6xl flex-1 overflow-y-auto px-4 py-6 md:px-8">
        <p className="max-w-2xl text-sm text-muted">Design your own infrastructure: choose a base structure, then add materials, roofing, energy, water, accessibility, capacity and amenity components. Every cost and score is a gameplay value calculated by the simulation, not an engineering estimate.</p>
        <h2 className="mt-6 text-lg font-semibold">Start a new design</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {bases.map((b) => {
            const cat = CATEGORY_BY_ID[b.category];
            return (
              <li key={b.id} className="panel flex flex-col p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-lavender">
                  <cat.icon aria-hidden className="size-3.5" /> {cat.label}
                </p>
                <h3 className="mt-1 font-semibold">{b.name}</h3>
                <p className="mt-1 flex-1 text-[13px] leading-snug text-muted">{b.description}</p>
                <dl className="num mt-3 grid grid-cols-2 gap-y-1 text-[12px]">
                  <dt className="text-faint">From</dt>
                  <dd className="text-right">{formatPC(b.cost)}</dd>
                  <dt className="text-faint">Capacity</dt>
                  <dd className="text-right">
                    {formatNumber(b.capacity.value)} {b.capacity.unit}
                  </dd>
                  <dt className="text-faint">Footprint</dt>
                  <dd className="text-right">
                    {b.footprint.width} × {b.footprint.depth} m
                  </dd>
                </dl>
                <Button className="mt-4" variant="build" icon={Plus} onClick={() => useWorkshop.getState().newDesign(b.id, `My ${b.name.replace(/ base$/i, '').toLowerCase()}`)}>
                  Design from this base
                </Button>
              </li>
            );
          })}
        </ul>
        <h2 className="mt-8 text-lg font-semibold">Your designs</h2>
        {state.blueprints.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Saved designs appear here and in the city’s Build menu.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {state.blueprints.map((b) => {
              const stats = engine.calculateBlueprintStats({ baseId: b.baseId, components: b.components });
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => useWorkshop.getState().load(b)} className="panel w-full p-3 text-left hover:border-line-strong">
                    <span className="flex justify-between gap-2">
                      <span className="truncate font-medium">{b.name}</span>
                      <span className="num text-[12px] text-faint">v{b.version}</span>
                    </span>
                    <span className="num mt-0.5 block text-[12px] text-muted">
                      {formatPC(stats.constructionCost)} · {b.components.length} components · {stats.valid ? 'ready to build' : 'unfinished'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{value}</dd>
    </>
  );
}

function Editor({ state, base }: { state: GameState; base: WorkshopBaseDefinition }) {
  const engine = useEngine();
  const name = useWorkshop((s) => s.name);
  const components = useWorkshop((s) => s.components);
  const editingId = useWorkshop((s) => s.editingId);
  const dirty = useWorkshop((s) => s.dirty);
  const exploded = useWorkshop((s) => s.exploded);
  const focus = useWorkshop((s) => s.focus);
  const [tab, setTab] = useState<'parts' | 'stats'>('parts');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [dropActive, setDropActive] = useState(false);

  const catalog = useMemo(() => engine.getWorkshopCatalog(), [engine]);
  const byId = useMemo(() => new Map(catalog.components.map((c) => [c.id, c])), [catalog]);
  const stats = useMemo(() => engine.calculateBlueprintStats({ baseId: base.id, components }), [engine, base.id, components]);
  const validation = useMemo(() => engine.validateBlueprint({ name, baseId: base.id, components }), [engine, name, base.id, components]);
  const footprint = useMemo(() => ({ width: stats.footprint.width, depth: stats.footprint.depth }), [stats.footprint.width, stats.footprint.depth]);
  const labels = useMemo(() => {
    const m = new Map<string, string>([['base', base.name]]);
    for (const c of catalog.components) m.set(c.id, c.name);
    return m;
  }, [base.name, catalog.components]);
  const saved: Blueprint | undefined = state.blueprints.find((b) => b.id === editingId);
  const over = state.status !== 'active';

  const save = (): string | null => {
    const draft = { name: name.trim(), baseId: base.id, components };
    const r = editingId ? engine.updateBlueprint({ id: editingId, ...draft }) : engine.createBlueprint(draft);
    if (!r.ok) {
      toast({ tone: 'error', title: presentErrors(r.errors).headline });
      return null;
    }
    useWorkshop.getState().markSaved(r.value.blueprint.id);
    toast({ tone: 'success', title: `Saved “${r.value.blueprint.name}” (version ${r.value.blueprint.version})`, body: validation.valid ? 'Ready to build in the city.' : 'Saved as unfinished: complete it to build it.' });
    return r.value.blueprint.id;
  };

  const placeInCity = () => {
    const id = dirty || !editingId ? save() : editingId;
    if (!id) return;
    useMapUi.getState().select(null);
    useBuild.getState().start({ kind: 'blueprint', blueprintId: id, name: name.trim() });
    navigate('/play');
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropActive(false);
    const id = e.dataTransfer.getData('application/x-civis-component');
    const c = byId.get(id);
    if (!c) return;
    const status = componentStatuses(engine, base, components, [c]).get(c.id);
    if (status?.blocked) {
      toast({ tone: 'warning', title: status.blocked });
      return;
    }
    if (status?.full) return;
    useWorkshop.getState().setComponents(addComponent(components, c, base, byId));
    useWorkshop.getState().setFocus(c.id);
  };

  const issues = validation.issues;

  const statsPanel = (
    <section aria-label="Design statistics" className="space-y-4">
      <div>
        <dl className="num grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
          <StatRow label="Construction" value={formatPC(stats.constructionCost)} />
          <StatRow label="Upkeep" value={`${formatPC(stats.maintenanceCost)} / turn`} />
          <StatRow label="Capacity" value={`${formatNumber(Math.round(stats.capacity))} ${stats.capacityUnit}`} />
          <StatRow label="Footprint" value={`${formatNumber(stats.footprint.width)} × ${formatNumber(stats.footprint.depth)} m`} />
          <StatRow label="Energy use" value={`${formatNumber(stats.energyDemandMWh)} MWh / turn`} />
          <StatRow label="Renewable" value={`${formatNumber(stats.renewableMWh)} MWh / turn`} />
        </dl>
      </div>
      <div className="space-y-2.5">
        {(
          [
            ['Sustainability', stats.sustainabilityScore, 'var(--color-mint)'],
            ['Accessibility', stats.accessibilityScore, 'var(--color-lavender)'],
            ['Overall performance', stats.performanceScore, 'var(--color-blue)'],
          ] as const
        ).map(([label, v, color]) => (
          <div key={label}>
            <div className="num flex justify-between text-[12px]">
              <span className="text-muted">{label}</span>
              <span>{Math.round(v)} / 100</span>
            </div>
            <div className="mt-1">
              <Meter label={label} value={v} color={color} />
            </div>
          </div>
        ))}
      </div>
      {issues.length > 0 ? (
        <ul aria-label="Design issues" className="space-y-1 rounded-xl border border-pink/30 bg-pink/5 p-2.5">
          {issues.map((i, n) => (
            <li key={n} className="flex gap-1.5 text-[12px] leading-snug text-pink">
              <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {i.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-mint/30 bg-mint/5 p-2.5 text-[12px] text-mint">Complete: this design can be built.</p>
      )}
      <details className="text-[12px]">
        <summary className="min-h-9 cursor-pointer py-2 text-ink">Cost breakdown</summary>
        <ul className="divide-y divide-line">
          {stats.costBreakdown.map((l) => (
            <li key={l.id} className="num flex justify-between gap-2 py-1.5">
              <span className="text-muted">
                {l.name}
                {l.count > 1 ? ` × ${l.count}` : ''}
              </span>
              <span>
                {formatPC(l.cost)} <span className="text-faint">+{formatPC(l.maintenance)}/turn</span>
              </span>
            </li>
          ))}
        </ul>
      </details>
      <p className="text-[11px] leading-snug text-faint">Gameplay values from the simulation’s editable assumptions, not engineering estimates.</p>
    </section>
  );

  return (
    <>
      <Header>
        <span className="hidden text-[12px] text-faint md:inline">{dirty ? 'Unsaved changes' : saved ? `Saved · v${saved.version}` : ''}</span>
        <Button size="sm" icon={Save} onClick={() => save()} disabled={!validation.savable || over}>
          Save
        </Button>
        <Button size="sm" variant="primary" icon={Hammer} onClick={placeInCity} disabled={!validation.valid || over}>
          <span className="hidden sm:inline">Place in city</span>
          <span className="sm:hidden">Place</span>
        </Button>
      </Header>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(16rem,44dvh)_1fr] lg:grid-cols-[340px_1fr_320px] lg:grid-rows-1">
        {/* Parts (left on desktop) */}
        <aside className={cx('min-h-0 overflow-y-auto border-line p-4 lg:order-1 lg:block lg:border-r', tab !== 'parts' && 'max-lg:hidden', 'max-lg:order-2')}>
          <label className="block">
            <span className="text-[12px] text-muted">Design name</span>
            <input value={name} maxLength={40} onChange={(e) => useWorkshop.getState().setName(e.target.value)} className="mt-1 h-11 w-full rounded-[10px] border border-line bg-surface-2 px-3 text-sm outline-none focus:border-line-strong" />
          </label>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[12px] text-muted">
              Base: <span className="text-ink">{base.name}</span>
            </p>
            <Button size="sm" variant="ghost" icon={LayoutGrid} onClick={() => (dirty ? setConfirmLeave(true) : useWorkshop.getState().clear())}>
              All designs
            </Button>
          </div>
          <p className="mt-3 hidden text-[12px] text-faint lg:block">Drag components onto the model, or use the + buttons.</p>
          <ComponentPalette base={base} className="mt-3" />
        </aside>

        {/* Stage */}
        <div
          className={cx('relative min-h-0 lg:order-2', dropActive && 'ring-2 ring-inset ring-lavender')}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-civis-component')) {
              e.preventDefault();
              setDropActive(true);
            }
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={onDrop}
        >
          <WorkshopStage baseId={base.id} footprint={footprint} components={components} labels={labels} className="absolute inset-0" />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
            <div className="panel pointer-events-auto px-3 py-2">
              <p className="text-sm font-semibold">{name || 'Untitled design'}</p>
              <p className="num text-[12px] text-muted">
                {formatPC(stats.constructionCost)} · {components.reduce((n, c) => n + c.count, 0)} components
              </p>
            </div>
            <Button size="sm" className="pointer-events-auto" icon={exploded ? Minimize2 : Expand} aria-pressed={exploded} onClick={() => useWorkshop.getState().setExploded(!exploded)}>
              {exploded ? 'Assemble' : 'Exploded view'}
            </Button>
          </div>
          {focus ? (
            <p aria-live="polite" className="panel pointer-events-none absolute bottom-3 left-3 px-3 py-1.5 text-[12px]">
              {labels.get(focus) ?? focus}
            </p>
          ) : null}
          <div className="absolute bottom-3 right-3 flex gap-1">
            {editingId ? (
              <>
                <IconButton
                  icon={Copy}
                  label="Duplicate this design"
                  className="panel"
                  onClick={() => {
                    const r = engine.duplicateBlueprint(editingId);
                    if (r.ok) {
                      useWorkshop.getState().load(r.value.blueprint);
                      toast({ tone: 'success', title: `Created “${r.value.blueprint.name}”` });
                    } else toast({ tone: 'error', title: presentErrors(r.errors).headline });
                  }}
                />
                <IconButton icon={Trash2} label="Delete this design" className="panel" onClick={() => setConfirmDelete(true)} />
              </>
            ) : null}
          </div>
        </div>

        {/* Stats (right on desktop) */}
        <aside className={cx('min-h-0 overflow-y-auto border-line p-4 lg:order-3 lg:block lg:border-l', tab !== 'stats' && 'max-lg:hidden', 'max-lg:order-2')}>{statsPanel}</aside>
      </div>

      {/* Mobile tabs */}
      <nav aria-label="Workshop panels" className="flex border-t border-line lg:hidden">
        {(
          [
            ['parts', 'Components'],
            ['stats', `Stats · ${formatPC(stats.constructionCost)}`],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className="min-h-12 flex-1 text-sm text-muted aria-pressed:bg-white/[0.06] aria-pressed:text-ink">
            {label}
          </button>
        ))}
      </nav>

      <Dialog
        open={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        title="Leave without saving?"
        description="Your unsaved changes to this design will be lost."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmLeave(false)}>
              Keep editing
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmLeave(false);
                useWorkshop.getState().clear();
              }}
            >
              Discard changes
            </Button>
          </>
        }
      />
      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete “${saved?.name ?? name}”?`}
        description="Anything already built from it stays in the city unchanged. To bring the design back, use Undo in the city."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={() => {
                setConfirmDelete(false);
                if (!editingId) return;
                const r = engine.deleteBlueprint(editingId);
                if (r.ok) {
                  useWorkshop.getState().clear();
                  toast({ tone: 'info', title: 'Design deleted' });
                } else toast({ tone: 'error', title: presentErrors(r.errors).headline });
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </>
  );
}
