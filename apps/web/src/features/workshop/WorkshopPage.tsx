import { useMemo, useState, type DragEvent } from 'react';
import type { Blueprint, GameState, WorkshopBaseDefinition } from '@civis/engine';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Copy, Expand, LayoutGrid, Minimize2, Trash2 } from 'lucide-react';
import busStation from '../../assets/renders/base-bus-station.webp';
import communityHub from '../../assets/renders/base-community-hub.webp';
import parkPavilion from '../../assets/renders/base-park-pavilion.webp';
import stormwater from '../../assets/renders/base-water-station.webp';
import { PageHeader } from '../../components/PageHeader.tsx';
import { RequireGame } from '../../components/RequireGame.tsx';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { Button, IconButton } from '../../design-system/Button.tsx';
import { Dialog } from '../../design-system/Dialog.tsx';
import { Meter } from '../../design-system/controls.tsx';
import { href, navigate } from '../../routes/router.ts';
import { useBuild } from '../../stores/build.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { toast } from '../../stores/toasts.ts';
import { addComponent, useWorkshop } from '../../stores/workshop.ts';
import { formatNumber, formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { ComponentPalette, componentStatuses } from './ComponentPalette.tsx';
import { WorkshopStage } from './WorkshopStage.tsx';

/** Rendered from the bases' own 3D models (tools/renders.capture.ts). */
const BASE_PICTURES: Readonly<Record<string, string>> = { 'base-bus-station': busStation, 'base-community-hub': communityHub, 'base-park-pavilion': parkPavilion, 'base-water-station': stormwater };
const shortBase = (name: string) => name.replace(/ base$/i, '');

/** Infrastructure Workshop: design custom infrastructure from a base and components. */
export default function WorkshopPage() {
  return <RequireGame what="the Infrastructure Workshop">{(state) => <Workshop state={state} />}</RequireGame>;
}

function Workshop({ state }: { state: GameState }) {
  const engine = useEngine();
  const catalog = useMemo(() => engine.getWorkshopCatalog(), [engine]);
  const baseId = useWorkshop((s) => s.baseId);
  const base = catalog.bases.find((b) => b.id === baseId);
  return (
    <main id="main" className="relative flex h-dvh flex-col bg-midnight">
      {base ? <Editor state={state} base={base} /> : <Start state={state} bases={catalog.bases} />}
    </main>
  );
}

/** Choose a base for a new design, or open a saved one. */
function Start({ state, bases }: { state: GameState; bases: readonly WorkshopBaseDefinition[] }) {
  const engine = useEngine();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-12">
      <PageHeader title="Workshop" back="/play" backLabel="Back to the city" note="Pick a structure and make it yours." />
      <div className="mx-auto max-w-[1440px] px-5 md:px-12">
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 md:mt-12 lg:grid-cols-4 lg:gap-x-5">
          {bases.map((b) => {
            const name = shortBase(b.name);
            const picture = BASE_PICTURES[b.id];
            return (
              <li key={b.id} title={b.description}>
                <button type="button" onClick={() => useWorkshop.getState().newDesign(b.id, `My ${name.toLowerCase()}`)} aria-label={`Design a ${name.toLowerCase()}`} aria-describedby={`base-${b.id}`} className="group block w-full text-left">
                  <span className="block aspect-[4/5] overflow-hidden rounded-3xl bg-surface-1">
                    {picture ? <img src={picture} alt="" width={640} height={800} className="size-full object-cover transition-transform duration-[1200ms] ease-civis group-hover:scale-[1.05]" /> : null}
                  </span>
                  <span className="mt-4 block text-lg font-medium leading-tight tracking-tight">{name}</span>
                  <span className="num mt-1 block text-sm text-muted">From {formatPC(b.cost)}</span>
                </button>
                <span id={`base-${b.id}`} className="sr-only">
                  {b.description} Capacity {formatNumber(b.capacity.value)} {b.capacity.unit}. Footprint {b.footprint.width} × {b.footprint.depth} m.
                </span>
              </li>
            );
          })}
        </ul>
        {state.blueprints.length > 0 ? (
          <section aria-labelledby="saved-designs" className="mt-16">
            <h2 id="saved-designs" className="text-2xl">
              Your designs
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {state.blueprints.map((b) => {
                const stats = engine.calculateBlueprintStats({ baseId: b.baseId, components: b.components });
                return (
                  <li key={b.id}>
                    <button type="button" onClick={() => useWorkshop.getState().load(b)} className="group flex min-h-16 w-full items-center gap-4 text-left">
                      <span className="min-w-0 flex-1 truncate font-medium">{b.name}</span>
                      <span className="num text-sm text-muted">{stats.valid ? formatPC(stats.constructionCost) : 'Unfinished'}</span>
                      <ArrowRight aria-hidden className="size-4 text-muted transition-transform duration-300 group-hover:translate-x-1" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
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
  const [tab, setTab] = useState<'parts' | 'stats'>('parts');
  const [details, setDetails] = useState(false);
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
    toast({ tone: 'success', title: `Saved “${r.value.blueprint.name}” (version ${r.value.blueprint.version})`, body: validation.valid ? 'Ready to build in the city.' : 'Not finished yet.' });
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

  const scores = [
    ['Sustainability', stats.sustainabilityScore, 'var(--color-mint)'],
    ['Accessibility', stats.accessibilityScore, 'var(--color-lavender)'],
    ['Performance', stats.performanceScore, 'var(--color-blue)'],
  ] as const;
  const status =
    issues.length > 0 ? (
      <ul aria-label="Design issues" className="space-y-1.5">
        {issues.map((i, n) => (
          <li key={n} className="flex gap-2 text-[13px] leading-snug text-pink">
            <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {i.message}
          </li>
        ))}
      </ul>
    ) : (
      <p className="flex items-center gap-2 text-[13px] text-mint">
        <Check aria-hidden className="size-3.5" /> Ready to build
      </p>
    );
  const figures = (
    <dl className="num grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
      <StatRow label="Cost" value={formatPC(stats.constructionCost)} />
      <StatRow label="Upkeep" value={`${formatPC(stats.maintenanceCost)} / turn`} />
      <StatRow label="Capacity" value={`${formatNumber(Math.round(stats.capacity))} ${stats.capacityUnit}`} />
      <StatRow label="Footprint" value={`${formatNumber(stats.footprint.width)} × ${formatNumber(stats.footprint.depth)} m`} />
      <StatRow label="Energy use" value={`${formatNumber(stats.energyDemandMWh)} MWh / turn`} />
      <StatRow label="Renewable" value={`${formatNumber(stats.renewableMWh)} MWh / turn`} />
    </dl>
  );
  const breakdown = (
    <details className="disclosure text-[13px]">
      <summary className="text-muted hover:text-ink">Cost breakdown</summary>
      <ul className="space-y-1.5 pb-2">
        {stats.costBreakdown.map((l) => (
          <li key={l.id} className="num flex justify-between gap-3">
            <span className="text-muted">
              {l.name}
              {l.count > 1 ? ` × ${l.count}` : ''}
            </span>
            <span title={`${formatPC(l.maintenance)} upkeep per turn`}>{formatPC(l.cost)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
  const meters = scores.map(([label, v, color]) => (
    <div key={label} className="min-w-0 flex-1">
      <p className="num flex items-baseline justify-between gap-2 text-[12px] text-muted">
        {label} <span className="text-[15px] font-medium text-ink">{Math.round(v)}</span>
      </p>
      <div className="mt-2">
        <Meter label={label} value={v} color={color} compact />
      </div>
    </div>
  ));

  const duplicate = () => {
    if (!editingId) return;
    const r = engine.duplicateBlueprint(editingId);
    if (r.ok) {
      useWorkshop.getState().load(r.value.blueprint);
      toast({ tone: 'success', title: `Created “${r.value.blueprint.name}”` });
    } else toast({ tone: 'error', title: presentErrors(r.errors).headline });
  };

  return (
    <>
      <header className="pointer-events-none z-20 flex items-start justify-between gap-2 p-2 lg:absolute lg:inset-x-0 lg:top-0 lg:p-4">
        <div className="pointer-events-auto flex h-14 min-w-0 items-center pr-2">
          <a href={href('/play')} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/[0.07] hover:text-ink" aria-label="Back to the city" title="Back to the city">
            <ArrowLeft aria-hidden className="size-[18px]" />
          </a>
          <h1 data-route-focus tabIndex={-1} className="ml-1 truncate text-[15px] outline-none">
            Workshop
          </h1>
          <span aria-live="polite" className="ml-3 hidden whitespace-nowrap text-[13px] text-muted md:inline">
            {dirty ? 'Unsaved changes' : saved ? `Saved, version ${saved.version}` : ''}
          </span>
        </div>
        <div className="pointer-events-auto flex h-14 items-center gap-1.5">
          <Button onClick={() => save()} disabled={!validation.savable || over} className="max-md:px-4">
            Save design
          </Button>
          <Button variant="primary" onClick={placeInCity} disabled={!validation.valid || over} className="max-md:px-4">
            Place in city
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:static">
        {/* The model fills the studio; everything else floats over it. */}
        <div
          data-studio
          className={cx('relative h-[42dvh] shrink-0 lg:absolute lg:inset-0 lg:h-auto', dropActive && 'ring-2 ring-inset ring-lavender')}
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
          <div className="panel absolute bottom-3 right-2 flex items-center rounded-full! p-1 lg:bottom-auto lg:right-4 lg:top-1/2 lg:-translate-y-1/2 lg:flex-col">
            <IconButton icon={exploded ? Minimize2 : Expand} label={exploded ? 'Assemble' : 'Exploded view'} pressed={exploded} onClick={() => useWorkshop.getState().setExploded(!exploded)} />
            {editingId ? (
              <>
                <IconButton icon={Copy} label="Duplicate this design" onClick={duplicate} />
                <IconButton icon={Trash2} label="Delete this design" onClick={() => setConfirmDelete(true)} />
              </>
            ) : null}
          </div>
        </div>

        {/* Library */}
        <aside className={cx('flex min-h-0 flex-1 flex-col px-5 pt-4 lg:panel lg:absolute lg:bottom-4 lg:left-4 lg:top-[5.25rem] lg:w-[330px] lg:rounded-3xl! lg:p-5', tab !== 'parts' && 'max-lg:hidden')}>
          <div className="flex shrink-0 items-center gap-1">
            <input
              aria-label="Design name"
              value={name}
              maxLength={40}
              onChange={(e) => useWorkshop.getState().setName(e.target.value)}
              className="-ml-2 h-11 min-w-0 flex-1 rounded-xl bg-transparent px-2 font-display text-xl font-medium tracking-tight outline-none transition-colors hover:bg-ink/[0.05] focus:bg-ink/[0.08]"
            />
            <IconButton icon={LayoutGrid} label="All designs" className="-mr-2" onClick={() => (dirty ? setConfirmLeave(true) : useWorkshop.getState().clear())} />
          </div>
          <p className="shrink-0 text-[13px] text-muted">{shortBase(base.name)}</p>
          <ComponentPalette base={base} className="mt-4 min-h-0 flex-1" />
        </aside>

        {/* Live figures: a bar on wide screens, a tab on phones. */}
        <section aria-label="Design statistics" className="pointer-events-none absolute bottom-4 left-[23rem] right-4 hidden flex-col items-center gap-2 lg:flex">
          {details ? <div className="panel panel-in pointer-events-auto w-full max-w-[21rem] self-end space-y-2 rounded-3xl! p-5">{figures}{breakdown}</div> : null}
          <div className="panel pointer-events-auto w-full max-w-3xl rounded-3xl! px-6 py-4">
            <div className="flex items-end gap-7">
              <div className="shrink-0">
                <p className="text-[12px] text-muted">Cost</p>
                <p className="num mt-1 text-xl font-medium leading-none tracking-tight">{formatPC(stats.constructionCost)}</p>
              </div>
              {meters}
              <Button size="sm" variant="ghost" aria-expanded={details} onClick={() => setDetails((d) => !d)} className="-mr-2">
                Details
              </Button>
            </div>
            <div className="mt-4 border-t border-line pt-3">{status}</div>
          </div>
        </section>
        <section aria-label="Design statistics" className={cx('min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 lg:hidden', tab !== 'stats' && 'hidden')}>
          {status}
          <div className="flex gap-4">{meters}</div>
          {figures}
          {breakdown}
        </section>
      </div>

      {/* Phone tabs */}
      <nav aria-label="Workshop panels" className="flex shrink-0 gap-1 border-t border-line p-1.5 lg:hidden">
        {(
          [
            ['parts', 'Components'],
            ['stats', `Stats · ${formatPC(stats.constructionCost)}`],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className="min-h-12 flex-1 rounded-full text-sm text-muted aria-pressed:bg-ink/[0.1] aria-pressed:text-ink">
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
        description="What you built from it stays. Undo in the city brings it back."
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
