import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GameState, TurnReport } from '@civis/engine';
import { ArrowLeft, FileText, Hammer, Layers, List, Target, X, type LucideIcon } from 'lucide-react';
import { RequireGame } from '../../components/RequireGame.tsx';
import { MapAttribution, SimulationNote } from '../../components/Attribution.tsx';
import { IconButton } from '../../design-system/Button.tsx';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { useRegionRenderData } from '../../engine-adapter/use-region.ts';
import { CityCanvas } from '../../scene/CityCanvas.tsx';
import { buildFeatureIndex, humanize } from '../../scene/feature-index.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { useBuild } from '../../stores/build.ts';
import { href } from '../../routes/router.ts';
import { formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { CameraControls } from './CameraControls.tsx';
import { FeatureInspector } from './FeatureInspector.tsx';
import { FeatureList } from './FeatureList.tsx';
import { MapLegend } from './MapLegend.tsx';
import { PerfOverlay } from './PerfOverlay.tsx';
import { handleMapKey, MAP_KEYBOARD_HELP } from './map-keyboard.ts';
import { BuildMenu } from './build/BuildMenu.tsx';
import { PlacementCard } from './build/PlacementCard.tsx';
import { InfrastructureInspector } from './build/InfrastructureInspector.tsx';
import { commitBuild, useBuildPreview } from './build/build-actions.ts';
import { MetricsStrip } from './hud/MetricsStrip.tsx';
import { ObjectivesPanel } from './hud/ObjectivesPanel.tsx';
import { EndTurnButton, ResetCityDialog, TurnSummary, UndoRedo, useUndoShortcuts } from './hud/TurnControls.tsx';
import { EventBanner, GameMenu, ImpactLink, useRecordFinishedGame, WorkshopLink } from './hud/GameActions.tsx';
import { AnalysisBar, AnalysisLegend } from './analysis/AnalysisOverlays.tsx';
import { Tutorial } from '../onboarding/Tutorial.tsx';
import { captureCity } from '../../stores/snapshot.ts';
import { gameKey } from '../../stores/records.ts';

/** City simulator: the real region in 3D, construction, turns, objectives and undo. */
export default function SimulatorPage() {
  return <RequireGame what="the city">{(state) => <Simulator state={state} />}</RequireGame>;
}

type LeftPanel = 'build' | 'objectives' | 'features' | 'legend';
const LEFT_PANELS: readonly { id: LeftPanel; label: string; icon: LucideIcon; tour?: string }[] = [
  { id: 'build', label: 'Build', icon: Hammer, tour: 'build' },
  { id: 'objectives', label: 'Goals', icon: Target, tour: 'goals' },
  { id: 'features', label: 'Map features', icon: List },
  { id: 'legend', label: 'Layers', icon: Layers },
];

/**
 * Panels float over the map on desktop and become bottom sheets on small screens (above the
 * dock), so the map stays visible and every control is within thumb reach.
 */
const SHEET =
  'panel panel-in panel-in-sheet fixed inset-x-0 bottom-[4.25rem] z-30 flex max-h-[min(62dvh,36rem)] flex-col rounded-b-none! rounded-t-3xl! p-5 pt-6 md:absolute md:inset-x-auto md:bottom-auto md:max-h-[calc(100%-10rem)] md:w-[340px] md:rounded-3xl! md:pt-5';

/** The grip on a phone sheet: drag it down, or tap it, to put the sheet away. */
function Grip({ onClose }: { onClose: () => void }) {
  const from = useRef<number | null>(null);
  return (
    <div
      aria-hidden
      className="absolute inset-x-16 top-0 z-10 flex h-7 touch-none items-start justify-center pt-2.5 md:hidden"
      onPointerDown={(e) => {
        from.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const sheet = e.currentTarget.parentElement;
        if (from.current !== null && sheet) sheet.style.translate = `0 ${Math.max(0, e.clientY - from.current)}px`;
      }}
      onPointerUp={(e) => {
        const sheet = e.currentTarget.parentElement;
        const moved = e.clientY - (from.current ?? e.clientY);
        from.current = null;
        if (sheet) sheet.style.translate = '';
        if (Math.abs(moved) < 4 || moved > 56) onClose();
      }}
    >
      <span className="h-1 w-9 rounded-full bg-ink/25" />
    </div>
  );
}

const isSmallScreen = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;

function Sheet({ children, onClose, closeLabel, className }: { children: ReactNode; onClose: () => void; closeLabel: string; className?: string }) {
  return (
    <div className={cx(SHEET, className)}>
      <Grip onClose={onClose} />
      <div className="absolute right-3 top-3 z-10">
        <IconButton icon={X} label={closeLabel} onClick={onClose} />
      </div>
      {children}
    </div>
  );
}

const Rule = () => <div aria-hidden className="mx-2.5 my-1 h-px bg-line" />;

function Simulator({ state }: { state: GameState }) {
  const engine = useEngine();
  const data = useRegionRenderData(state.regionId);
  const index = useMemo(() => (data ? buildFeatureIndex(data.region) : null), [data]);
  const scenarioName = useMemo(() => (state.scenarioId ? engine.getAvailableScenarios().find((s) => s.id === state.scenarioId)?.name : null), [engine, state.scenarioId]);
  const panels = useMapUi((s) => s.panels);
  const togglePanel = useMapUi((s) => s.togglePanel);
  const selected = useMapUi((s) => s.selected);
  const hovered = useMapUi((s) => s.hovered);
  const tool = useBuild((s) => s.tool);
  const [report, setReport] = useState<TurnReport | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const analysis = useMapUi((s) => s.analysis);
  const helpId = useId();

  useBuildPreview(engine);
  useUndoShortcuts();
  useRecordFinishedGame(state);
  useEffect(() => {
    useBuild.setState({ commit: () => commitBuild(engine) });
    return () => {
      useBuild.getState().cancel();
      useBuild.setState({ commit: null });
    };
  }, [engine]);
  // Clear selection and tools when the region changes (not on first mount: the Workshop's
  // "Place in city" arrives here with a tool already chosen).
  const regionRef = useRef(state.regionId);
  useEffect(() => {
    if (regionRef.current === state.regionId) return;
    regionRef.current = state.regionId;
    useMapUi.getState().resetForNewRegion();
    useBuild.getState().cancel();
  }, [state.regionId]);
  // A deleted or undone item can no longer be inspected.
  useEffect(() => {
    if (selected?.kind === 'infrastructure' && !state.infrastructure.some((i) => i.id === selected.id)) useMapUi.getState().select(null);
  }, [state, selected]);

  if (!data || !index) {
    return (
      <main className="grid min-h-full place-items-center p-6">
        <div role="alert" className="panel max-w-md p-6">
          <h1 data-route-focus tabIndex={-1} className="text-lg font-semibold outline-none">
            The map for this game could not be loaded
          </h1>
          <p className="mt-2 text-sm text-muted">Reload the page to try again. Your saved progress is not affected.</p>
        </div>
      </main>
    );
  }

  const region = data.region;
  const title = state.mode === 'sandbox' ? 'Sandbox' : (scenarioName ?? 'Challenge');
  const openLeft = (k: LeftPanel) => {
    const on = !panels[k];
    for (const p of LEFT_PANELS) togglePanel(p.id, p.id === k ? on : false);
    if (on && isSmallScreen()) useMapUi.getState().select(null);
  };
  const leftOpen = LEFT_PANELS.find((p) => panels[p.id])?.id ?? null;
  const closeLeft = () => leftOpen && togglePanel(leftOpen, false);
  // On small screens only one sheet is shown: placing beats inspecting beats the left panels.
  const rightContent = tool ? 'placement' : selected && panels.inspector ? (selected.kind === 'infrastructure' ? 'infrastructure' : 'feature') : null;

  const budget = formatPC(state.budget.balance, { unlimited: state.budget.unlimited });

  return (
    <main id="main" className="relative h-dvh w-full overflow-hidden bg-midnight">
      <section
        aria-label={`3D map of ${region.name}`}
        aria-roledescription="interactive 3D map"
        aria-describedby={helpId}
        tabIndex={0}
        onKeyDown={(e) => handleMapKey(e)}
        className={cx('absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mint', tool ? 'cursor-crosshair' : hovered ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing')}
      >
        <CityCanvas data={data} index={index} label={`3D view of ${region.name}, built from OpenStreetMap data`} />
      </section>
      <p id={helpId} className="sr-only">
        {MAP_KEYBOARD_HELP}. Every mapped feature is also listed in Map features.
      </p>

      {/* Top bar: where you are, how the city is doing, and what time it is. */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 p-2 md:p-4">
        <div className="flex items-start justify-between gap-2 md:gap-3">
          <div className="panel pointer-events-auto flex h-14 min-w-0 items-center pl-1 pr-3 md:pl-1.5 md:pr-5 xl:min-w-52">
            <a href={href('/scenarios')} aria-label="Back to challenges" title="Back to challenges" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/[0.07] hover:text-ink">
              <ArrowLeft aria-hidden className="size-[18px]" />
            </a>
            <div className="min-w-0 md:ml-1">
              <h1 data-route-focus tabIndex={-1} className="truncate text-[15px] leading-tight outline-none">
                {title}
              </h1>
              <p className="truncate text-[12px] text-muted">
                {region.name.split(' – ')[0]}
                <span className="sr-only">, Lahore{state.mode === 'scenario' ? ` · ${humanize(state.difficulty)}` : ''}</span>
              </p>
            </div>
          </div>
          <MetricsStrip state={state} className="hidden min-w-0 xl:flex xl:flex-col xl:items-center" />
          <div className="panel pointer-events-auto relative z-30 flex h-14 items-center gap-2 pl-3.5 pr-1 md:gap-4 md:pl-5 md:pr-1.5">
            <dl className="flex items-center gap-3 md:gap-5">
              <div>
                <dt className="text-[11px] text-muted">Turn</dt>
                <dd className="num mt-0.5 text-[15px] font-medium leading-none">
                  {state.turn}
                  {state.maxTurns !== null ? <span className="font-normal text-muted">/{state.maxTurns}</span> : null}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">Budget</dt>
                <dd className="num mt-0.5 whitespace-nowrap text-[15px] font-medium leading-none">{budget}</dd>
              </div>
            </dl>
            <span className="-ml-1 flex items-center md:hidden">
              <WorkshopLink />
              <GameMenu state={state} scenarioName={scenarioName} onReset={() => setResetOpen(true)} onLayers={() => openLeft('legend')} />
            </span>
            {/* On phones End turn lives in the bottom dock. */}
            <span className="hidden md:inline-flex">
              <EndTurnButton state={state} onReport={setReport} />
            </span>
          </div>
        </div>
        <MetricsStrip state={state} className="min-w-0 xl:hidden" />
        <div className="flex flex-col items-center gap-2">
          <EventBanner state={state} className="pointer-events-auto max-w-full" />
          {state.status !== 'active' ? (
            <a
              href={href('/report')}
              onClick={() => captureCity(gameKey(state), state.turn)}
              className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-midnight shadow-panel hover:bg-white"
            >
              <FileText aria-hidden className="size-4" />
              View your report
            </a>
          ) : null}
        </div>
      </header>

      {/* Desktop rail */}
      <nav aria-label="Panels" className="panel absolute left-4 top-[9.75rem] z-20 hidden flex-col rounded-full! p-1 md:flex xl:top-[5.75rem]">
        {LEFT_PANELS.map((p) => (
          <IconButton key={p.id} icon={p.icon} label={p.label} pressed={panels[p.id]} data-tour={p.tour} onClick={() => openLeft(p.id)} />
        ))}
        <Rule />
        <WorkshopLink />
        <ImpactLink state={state} />
        <Rule />
        <UndoRedo className="flex-col" />
        <Rule />
        <GameMenu side="right" state={state} scenarioName={scenarioName} onReset={() => setResetOpen(true)} />
      </nav>

      {leftOpen ? (
        <Sheet onClose={closeLeft} closeLabel="Close the panel" className={cx('panel-in-left md:left-[5.25rem] md:top-[9.75rem] xl:top-[5.75rem]', rightContent && 'max-md:hidden')}>
          {leftOpen === 'build' ? <BuildMenu state={state} className="flex min-h-0 flex-1 flex-col" onChosen={() => isSmallScreen() && togglePanel('build', false)} /> : null}
          {leftOpen === 'objectives' ? <ObjectivesPanel state={state} className="flex min-h-0 flex-1 flex-col" /> : null}
          {leftOpen === 'features' ? <FeatureList region={region} index={index} className="flex min-h-0 flex-1 flex-col" /> : null}
          {leftOpen === 'legend' ? <MapLegend region={region} className="min-h-0 flex-1 overflow-y-auto" /> : null}
        </Sheet>
      ) : null}

      {rightContent ? (
        <div key={rightContent} className={cx(SHEET, 'panel-in-right overflow-y-auto md:right-[5.25rem] md:top-[9.75rem] xl:top-[5.75rem]')}>
          <Grip onClose={() => (rightContent === 'placement' ? useBuild.getState().cancel() : useMapUi.getState().select(null))} />
          {rightContent === 'placement' ? <PlacementCard state={state} data={data} /> : null}
          {rightContent === 'infrastructure' ? <InfrastructureInspector state={state} /> : null}
          {rightContent === 'feature' ? <FeatureInspector index={index} /> : null}
        </div>
      ) : null}

      <CameraControls gridConvergenceDeg={region.crs.gridConvergenceDeg} className="absolute right-2 top-[9.75rem] z-20 max-md:top-[8.5rem] md:right-4 xl:top-[5.75rem]" />

      {/* Mobile dock */}
      <nav aria-label="Game controls" className="panel fixed inset-x-0 bottom-0 z-40 flex h-[4.25rem] items-center justify-between gap-0.5 rounded-none! px-2 md:hidden">
        {LEFT_PANELS.slice(0, 3).map((p) => (
          <button key={p.id} type="button" aria-pressed={panels[p.id]} data-tour={p.tour} onClick={() => openLeft(p.id)} className="flex min-h-12 min-w-12 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-muted aria-pressed:bg-ink/[0.1] aria-pressed:text-ink">
            <p.icon aria-hidden className="size-[18px]" />
            {p.id === 'features' ? 'Places' : p.label}
          </button>
        ))}
        <UndoRedo />
        <EndTurnButton state={state} onReport={setReport} className="ml-1 h-12 px-4" />
      </nav>

      {/* Analysis overlays: chips above the dock on phones, bottom centre on desktop. */}
      <div className={cx('pointer-events-none absolute inset-x-2 bottom-[6.75rem] z-20 flex flex-col items-center gap-2 md:inset-x-auto md:bottom-4 md:left-1/2 md:-translate-x-1/2', (leftOpen || rightContent) && 'max-md:hidden')}>
        {analysis ? <AnalysisLegend state={state} data={data} className="pointer-events-auto max-h-[38dvh] max-w-full overflow-y-auto md:hidden" /> : null}
        <AnalysisBar className="pointer-events-auto max-w-full" />
      </div>
      {analysis ? <AnalysisLegend state={state} data={data} className={cx('absolute left-[5.25rem] top-[9.75rem] z-20 hidden max-h-[calc(100%-14rem)] overflow-y-auto md:block xl:top-[5.75rem]', leftOpen && 'md:left-[27.25rem]')} /> : null}

      <footer className="pointer-events-none absolute inset-x-0 bottom-[4.25rem] z-10 flex flex-col items-end gap-2 p-2 md:bottom-0 md:p-4">
        <PerfOverlay />
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-midnight/80 px-3 py-1">
          <SimulationNote />
          <MapAttribution className="px-0" />
        </div>
      </footer>

      <TurnSummary report={report} state={state} onClose={() => setReport(null)} />
      <ResetCityDialog open={resetOpen} onClose={() => setResetOpen(false)} />
      <Tutorial state={state} />
    </main>
  );
}
