import { useEffect, useState } from 'react';
import type { GameState, TurnReport } from '@civis/engine';
import { FileText, Flag, Hourglass, Map as MapIcon, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import { useEngine, useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { Button, IconButton, LinkButton } from '../../../design-system/Button.tsx';
import { Dialog } from '../../../design-system/Dialog.tsx';
import { presentErrors } from '../../../engine-adapter/errors.ts';
import { toast } from '../../../stores/toasts.ts';
import { useBuild } from '../../../stores/build.ts';
import { useMapUi } from '../../../stores/map-ui.ts';
import { captureCity } from '../../../stores/snapshot.ts';
import { gameKey } from '../../../stores/records.ts';
import { href } from '../../../routes/router.ts';
import { formatPC } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

/** Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y for undo and redo, and Esc to stop placing. */
export function useUndoShortcuts() {
  const engine = useEngine();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]') && useBuild.getState().tool) {
        // Esc stops placing wherever focus is (the map handles it first when focused).
        useBuild.getState().cancel();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo(engine);
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        redo(engine);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine]);
}

function undo(engine: ReturnType<typeof useEngine>) {
  const r = engine.undo();
  if (r.ok) {
    useBuild.getState().cancel();
    toast({ tone: 'info', title: `Undid: ${r.value.undone}` }, 2500);
  }
}

function redo(engine: ReturnType<typeof useEngine>) {
  const r = engine.redo();
  if (r.ok) {
    useBuild.getState().cancel();
    toast({ tone: 'info', title: `Redid: ${r.value.redone}` }, 2500);
  }
}

export function UndoRedo({ className }: { className?: string }) {
  const engine = useEngine();
  const history = useEngineRead((e) => e.getHistoryStatus());
  return (
    <div role="group" aria-label="History" className={cx('flex', className)}>
      <IconButton icon={Undo2} label={history.canUndo ? `Undo ${history.undoLabel ?? ''} (Ctrl+Z)` : 'Nothing to undo'} disabled={!history.canUndo} onClick={() => undo(engine)} />
      <IconButton icon={Redo2} label={history.canRedo ? `Redo ${history.redoLabel ?? ''} (Ctrl+Shift+Z)` : 'Nothing to redo'} disabled={!history.canRedo} onClick={() => redo(engine)} />
    </div>
  );
}

export function EndTurnButton({ state, onReport, className }: { state: GameState; onReport: (r: TurnReport) => void; className?: string }) {
  const engine = useEngine();
  const upkeep = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value.maintenancePerTurn : 0;
  });
  const over = state.status !== 'active';
  return (
    <Button
      variant="primary"
      icon={Hourglass}
      data-tour="end-turn"
      className={className}
      disabled={over}
      title={`Collect income and pay ${formatPC(upkeep)} upkeep`}
      onClick={() => {
        useBuild.getState().cancel();
        const r = engine.advanceTurn();
        if (r.ok) onReport(r.value.report);
        else toast({ tone: 'error', title: presentErrors(r.errors).headline });
      }}
    >
      {over ? 'Game over' : 'End turn'}
    </Button>
  );
}

export function TurnSummary({ report, state, onClose }: { report: TurnReport | null; state: GameState; onClose: () => void }) {
  if (!report) return null;
  const ended = report.status !== 'active';
  const title = report.status === 'completed' ? 'Challenge complete' : report.status === 'failed' ? 'Challenge over' : `Turn ${report.turn} complete`;
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={
        report.status === 'completed'
          ? 'Every required objective is met. Your city report is ready.'
          : report.status === 'failed'
            ? 'A required objective can no longer be met, or the last turn has passed. You can still look around, undo, and read the report.'
            : 'Income collected and upkeep paid. Simulated events this turn are listed below.'
      }
      footer={
        ended ? (
          <>
            <LinkButton href={href('/scenarios')} icon={MapIcon} onClick={onClose}>
              New game
            </LinkButton>
            <LinkButton
              href={href('/report')}
              variant="primary"
              icon={FileText}
              onClick={() => {
                captureCity(gameKey(state), state.turn);
                onClose();
              }}
            >
              View the report
            </LinkButton>
          </>
        ) : (
          <Button variant="primary" onClick={onClose}>
            Continue
          </Button>
        )
      }
    >
      <dl className="num grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-muted">Income</dt>
        <dd className="text-right text-mint">+{formatPC(report.income)}</dd>
        <dt className="text-muted">Upkeep paid</dt>
        <dd className="text-right">−{formatPC(report.maintenancePaid)}</dd>
        {report.maintenancePaid < report.maintenanceDue ? (
          <>
            <dt className="text-pink">Upkeep unpaid</dt>
            <dd className="text-right text-pink">{formatPC(report.maintenanceDue - report.maintenancePaid)}</dd>
          </>
        ) : null}
        <dt className="text-muted">Balance</dt>
        <dd className="text-right font-medium">{formatPC(state.budget.balance, { unlimited: state.budget.unlimited })}</dd>
      </dl>
      {report.maintenancePaid < report.maintenanceDue ? <p className="mt-2 text-[12px] text-pink">Unpaid upkeep reduces how well your infrastructure works until it is paid.</p> : null}
      {report.events.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {report.events.map((ev) => (
            <li key={ev.eventId} className="rounded-xl border border-line bg-surface-2 p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Flag aria-hidden className="size-3.5 text-lavender" /> {ev.label} <span className="text-[11px] font-normal text-faint">simulated event</span>
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-muted">{ev.description}</p>
              {ev.cost > 0 ? <p className="num mt-1 text-[12px] text-pink">Cost {formatPC(ev.cost)}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}

export function ResetCityButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon={RotateCcw} label="Reset the city" onClick={() => setOpen(true)} />
      <ResetCityDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function ResetCityDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const engine = useEngine();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Reset the city?"
      description="Everything you built is removed and the budget and turn go back to the start. Your saved designs are kept. You can undo this."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            icon={RotateCcw}
            onClick={() => {
              onClose();
              useBuild.getState().cancel();
              useMapUi.getState().select(null);
              const r = engine.resetCity();
              toast(r.ok ? { tone: 'info', title: 'City reset to the mapped baseline' } : { tone: 'error', title: presentErrors(r.errors).headline });
            }}
          >
            Reset
          </Button>
        </>
      }
    />
  );
}
