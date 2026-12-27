import { useEffect, useRef, useState } from 'react';
import type { CivisEngine, GameState } from '@civis/engine';
import { BarChart3, CalendarDays, CircleHelp, FileText, MoreHorizontal, RotateCcw, Save, Settings, Wrench } from 'lucide-react';
import { manualSlot } from '../../../engine-adapter/autosave.ts';
import { useEngine } from '../../../engine-adapter/engine-context.tsx';
import { presentErrors } from '../../../engine-adapter/errors.ts';
import { IconButton } from '../../../design-system/Button.tsx';
import { ambientFor } from '../../../scene/effects/ambient.ts';
import { captureCity } from '../../../stores/snapshot.ts';
import { gameKey, useRecords } from '../../../stores/records.ts';
import { toast } from '../../../stores/toasts.ts';
import { href } from '../../../routes/router.ts';
import { useTutorial } from '../../onboarding/Tutorial.tsx';
import { cx } from '../../../utilities/cx.ts';

export function saveLabel(state: GameState, scenarioName: string | null | undefined): string {
  return `${scenarioName ?? 'Sandbox'} · turn ${state.turn}`;
}

export function saveNow(engine: CivisEngine, state: GameState, scenarioName: string | null | undefined) {
  const r = engine.saveGame(manualSlot(state), saveLabel(state, scenarioName));
  toast(r.ok ? { tone: 'success', title: 'Game saved in this browser', body: 'Continue it later from the home page or Settings.' } : { tone: 'error', title: presentErrors(r.errors).headline }, 3500);
}

const linkClass = 'inline-flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-white/5 hover:text-ink';

/** Takes the city picture before leaving for the dashboard or report. */
function snap(state: GameState) {
  captureCity(gameKey(state), state.turn);
}

export function ImpactLink({ state, className }: { state: GameState; className?: string }) {
  return (
    <a href={href('/impact')} aria-label="Impact dashboard" title="Impact dashboard" data-tour="impact" onClick={() => snap(state)} className={cx(linkClass, className)}>
      <BarChart3 aria-hidden className="size-[18px]" />
    </a>
  );
}

export function WorkshopLink({ className }: { className?: string }) {
  return (
    <a href={href('/workshop')} aria-label="Infrastructure Workshop" title="Infrastructure Workshop" data-tour="workshop" className={cx(linkClass, className)}>
      <Wrench aria-hidden className="size-[18px]" />
    </a>
  );
}

/** Desktop: inline actions. */
export function DesktopActions({ state, scenarioName }: { state: GameState; scenarioName: string | null | undefined }) {
  const engine = useEngine();
  return (
    <>
      <IconButton icon={Save} label="Save the game" onClick={() => saveNow(engine, state, scenarioName)} />
      <WorkshopLink />
      <IconButton icon={CircleHelp} label="Quick tour" onClick={() => useTutorial.getState().start()} />
    </>
  );
}

/** Phones: the less frequent actions behind one menu button. */
export function GameMenu({ state, scenarioName, onReset }: { state: GameState; scenarioName: string | null | undefined; onReset: () => void }) {
  const engine = useEngine();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const item = 'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm text-ink hover:bg-white/5';
  return (
    <div ref={root} className="relative">
      <IconButton icon={MoreHorizontal} label="Game menu" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} />
      {open ? (
        <div className="panel absolute right-0 top-12 z-50 w-56 p-1 shadow-panel">
          <button type="button" className={item} onClick={() => (setOpen(false), saveNow(engine, state, scenarioName))}>
            <Save aria-hidden className="size-4 text-muted" /> Save the game
          </button>
          <a href={href('/impact')} className={item} onClick={() => snap(state)}>
            <BarChart3 aria-hidden className="size-4 text-muted" /> Impact dashboard
          </a>
          <a href={href('/report')} className={item} onClick={() => snap(state)}>
            <FileText aria-hidden className="size-4 text-muted" /> City report
          </a>
          <button type="button" className={item} onClick={() => (setOpen(false), useTutorial.getState().start())}>
            <CircleHelp aria-hidden className="size-4 text-muted" /> Quick tour
          </button>
          <button type="button" className={item} onClick={() => (setOpen(false), onReset())}>
            <RotateCcw aria-hidden className="size-4 text-muted" /> Reset the city
          </button>
          <a href={href('/settings')} className={item}>
            <Settings aria-hidden className="size-4 text-muted" /> Settings
          </a>
        </div>
      ) : null}
    </div>
  );
}

/** Active simulated events, so rain and haze on the map always have a stated cause. */
export function EventBanner({ state, className }: { state: GameState; className?: string }) {
  const events = ambientFor(state, null).events;
  if (events.length === 0) return null;
  return (
    <div role="status" className={cx('panel flex items-center gap-2 px-3 py-1.5 text-[12px]', className)}>
      <CalendarDays aria-hidden className="size-4 shrink-0 text-blue" />
      <span className="min-w-0 truncate">
        <span className="font-medium">{events.join(', ')}</span> <span className="text-faint">· simulated event</span>
      </span>
    </div>
  );
}

/** Counts finished challenges toward the scenario records (best score, completed). */
export function useRecordFinishedGame(state: GameState) {
  const engine = useEngine();
  const finished = state.status !== 'active' && state.mode === 'scenario';
  const key = gameKey(state);
  useEffect(() => {
    if (!finished) return;
    const r = engine.generateCityReport();
    if (r.ok) useRecords.getState().recordReport(r.value, key);
  }, [engine, finished, key]);
}
