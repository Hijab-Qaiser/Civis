import { useState, type ReactNode } from 'react';
import type { GameState } from '@civis/engine';
import { Map, Play } from 'lucide-react';
import { useEngine, useGameState } from '../engine-adapter/engine-context.tsx';
import { resumeSave, useResumableSaves } from '../engine-adapter/session.ts';
import { presentErrors } from '../engine-adapter/errors.ts';
import { Button, LinkButton } from '../design-system/Button.tsx';
import { toast } from '../stores/toasts.ts';
import { href } from '../routes/router.ts';

/**
 * Renders children only while a game is active. Screens that work on the current game (city,
 * workshop, dashboard, report) never start or restart one by themselves.
 */
export function RequireGame({ children, what }: { children: (state: GameState) => ReactNode; what: string }) {
  const state = useGameState();
  const saves = useResumableSaves(0, state === null);
  const engine = useEngine();
  const [busy, setBusy] = useState(false);
  if (state) return <>{children(state)}</>;
  const latest = saves[0];
  // After a page reload the game is no longer in memory: continue the latest save right here.
  const resume = async () => {
    if (!latest) return;
    setBusy(true);
    const r = await resumeSave(engine, latest.slot);
    setBusy(false);
    if (!r.ok) toast({ tone: 'error', title: 'This save could not be opened', body: presentErrors(r.errors).headline });
  };
  return (
    <main tabIndex={-1} className="grid min-h-full place-items-center p-6 outline-none">
      <div className="panel max-w-md p-6">
        <h1 data-route-focus tabIndex={-1} className="text-xl font-semibold outline-none">
          No city in progress
        </h1>
        <p className="mt-2 text-sm text-muted">Start a challenge or the sandbox first, then come back to {what}.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <LinkButton href={href('/scenarios')} variant="primary" icon={Map}>
            Choose a scenario
          </LinkButton>
          {latest ? (
            <Button icon={Play} loading={busy} onClick={resume}>
              Continue {latest.label || 'your last game'}
            </Button>
          ) : null}
        </div>
      </div>
    </main>
  );
}
