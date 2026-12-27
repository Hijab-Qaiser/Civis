import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameState } from '@civis/engine';
import { ArrowLeft, ArrowRight, Check, Compass, Hammer, Hourglass, LineChart, Target, Wrench, type LucideIcon } from 'lucide-react';
import { Button } from '../../design-system/Button.tsx';
import { useSettings } from '../../stores/settings.ts';
import { create } from 'zustand';

interface Step {
  readonly id: string;
  /** `data-tour` value of the control this step points at. */
  readonly target: string;
  readonly icon: LucideIcon;
  readonly title: string;
  readonly body: (state: GameState) => string;
}

export const TUTORIAL_STEPS: readonly Step[] = [
  {
    id: 'camera',
    target: 'camera',
    icon: Compass,
    title: 'Look around',
    body: () => 'Drag to turn, scroll or pinch to zoom.',
  },
  {
    id: 'goals',
    target: 'goals',
    icon: Target,
    title: 'Know the goal',
    body: (s) => (s.mode === 'sandbox' ? 'No goals here. Build freely.' : `Meet these within ${s.maxTurns ?? 'unlimited'} turns.`),
  },
  {
    id: 'build',
    target: 'build',
    icon: Hammer,
    title: 'Build something',
    body: () => 'Pick an item. Green means it fits; pink says why not.',
  },
  {
    id: 'workshop',
    target: 'workshop',
    icon: Wrench,
    title: 'Design your own',
    body: () => 'Assemble your own stations and pavilions in the Workshop.',
  },
  {
    id: 'turn',
    target: 'end-turn',
    icon: Hourglass,
    title: 'Advance time',
    body: () => 'A month passes: income arrives, upkeep is paid. Progress saves itself.',
  },
  {
    id: 'metrics',
    target: 'metrics',
    icon: LineChart,
    title: 'Read the impact',
    body: () => 'Six simulated scores, 0 to 100. Tap one to see why it changed.',
  },
];

/** Open/closed state, so the help button can replay the tour. */
export const useTutorial = create<{ open: boolean; step: number; start(): void; close(): void; go(step: number): void }>()((set) => ({
  open: false,
  step: 0,
  start: () => set({ open: true, step: 0 }),
  close: () => set({ open: false }),
  go: (step) => set({ step }),
}));

/** The first visible element for a tour target (desktop and phone layouts have different ones). */
function findTarget(name: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  for (const el of all) if (el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden') return el;
  return null;
}

/**
 * A light, non-blocking tour of the real controls. It starts once for new players, can be
 * skipped at any step, and can be replayed from the help button or Settings.
 */
export function Tutorial({ state }: { state: GameState }) {
  const completed = useSettings((s) => s.tutorialCompleted);
  const open = useTutorial((s) => s.open);
  const step = useTutorial((s) => s.step);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!completed) useTutorial.getState().start();
  }, [completed]);

  const current = TUTORIAL_STEPS[step] as Step;
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => setRect(findTarget(current.target)?.getBoundingClientRect() ?? null);
    update();
    window.addEventListener('resize', update);
    const t = window.setInterval(update, 500);
    return () => {
      window.removeEventListener('resize', update);
      window.clearInterval(t);
    };
  }, [open, current.target]);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open, step]);

  if (!open) return null;
  const finish = () => {
    useSettings.getState().update({ tutorialCompleted: true });
    useTutorial.getState().close();
  };
  const last = step === TUTORIAL_STEPS.length - 1;

  return (
    <>
      {rect ? <div aria-hidden className="tour-ring pointer-events-none fixed z-[45] rounded-xl" style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} /> : null}
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            finish();
          }
        }}
        className="panel panel-in fixed inset-x-2 bottom-[5rem] z-[46] p-5 md:inset-x-auto md:bottom-14 md:left-1/2 md:w-[22rem] md:-translate-x-1/2"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="num text-[12px] font-normal text-faint">
            Quick tour · {step + 1} of {TUTORIAL_STEPS.length}
          </p>
          <button type="button" onClick={finish} className="min-h-9 rounded-lg px-2 text-[12px] text-muted hover:bg-ink/[0.07] hover:text-ink">
            Skip tour
          </button>
        </div>
        <h2 id="tour-title" ref={heading} tabIndex={-1} className="mt-1 flex items-center gap-2 font-display text-xl outline-none">
          {current.title}
        </h2>
        <p id="tour-body" className="mt-1.5 text-sm leading-relaxed text-muted">
          {current.body(state)}
        </p>
        <div aria-hidden className="mt-3 flex gap-1">
          {TUTORIAL_STEPS.map((s, i) => (
            <span key={s.id} className={`h-0.5 flex-1 rounded-full ${i <= step ? 'bg-ink' : 'bg-ink/10'}`} />
          ))}
        </div>
        <div className="mt-3 flex justify-between gap-2">
          <Button size="sm" variant="ghost" icon={ArrowLeft} disabled={step === 0} onClick={() => useTutorial.getState().go(step - 1)}>
            Back
          </Button>
          {last ? (
            <Button size="sm" variant="primary" icon={Check} onClick={finish}>
              Start playing
            </Button>
          ) : (
            <Button size="sm" variant="primary" iconRight={ArrowRight} onClick={() => useTutorial.getState().go(step + 1)}>
              Next
            </Button>
          )}
        </div>
      </section>
    </>
  );
}
