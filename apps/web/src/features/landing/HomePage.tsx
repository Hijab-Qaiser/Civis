import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { resumeSave, useManifest, useResumableSaves } from '../../engine-adapter/session.ts';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { Button, LinkButton } from '../../design-system/Button.tsx';
import { Wordmark } from '../../design-system/Wordmark.tsx';
import { CreatorCredit, MapAttribution, SimulationDisclosure } from '../../components/Attribution.tsx';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import { href, navigate } from '../../routes/router.ts';
import { useRecords } from '../../stores/records.ts';
import { toast } from '../../stores/toasts.ts';
import { scenarioMeta } from '../scenarios/scenario-meta.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { LandingStage } from './LandingStage.tsx';
import { HERO, SCENARIO_SHOTS, type Shot } from './shots.ts';
import type { StageInput } from './StageCanvas.tsx';
import { WorkshopTeaser } from './WorkshopTeaser.tsx';

const navLink = 'inline-flex min-h-11 items-center rounded-full px-2.5 text-[13px] text-muted transition-colors hover:text-ink sm:px-4 sm:text-sm';

/** Which chapter is on screen, as a decimal: 1.5 is halfway between the second and the third. */
function usePosition(count: number, input: React.RefObject<StageInput>): number {
  const [chapter, setChapter] = useState(0);
  useEffect(() => {
    const read = () => {
      const h = window.innerHeight || 1;
      input.current.position = Math.min(count - 1, Math.max(0, window.scrollY / h));
      setChapter(Math.round(input.current.position));
    };
    read();
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, [count, input]);
  return chapter;
}

export default function HomePage() {
  const engine = useEngine();
  const saves = useResumableSaves();
  const manifest = useManifest();
  const scenarios = engine.getAvailableScenarios();
  const records = useRecords((r) => r.records);
  const reduced = useReducedMotion();
  const latest = saves[0];
  const [resuming, setResuming] = useState(false);
  const [help, setHelp] = useState(false);
  const [paused, setPaused] = useState(false);
  const [heroRegion, setHeroRegion] = useState(HERO.regionId);

  const regions = manifest.status === 'ready' ? manifest.value.regions : [];
  const regionName = (id: string) => regions.find((r) => r.regionId === id)?.name ?? 'Lahore';
  const chapters = scenarios.filter((s) => SCENARIO_SHOTS[s.id]);
  const shots = useMemo<Shot[]>(() => [{ ...HERO, regionId: heroRegion }, ...chapters.map((s) => SCENARIO_SHOTS[s.id] as Shot)], [heroRegion, chapters.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const input = useRef<StageInput>({ position: 0, yaw: 0 });
  const chapter = usePosition(shots.length, input);

  const drag = useRef<number | null>(null);
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('a,button')) return;
    drag.current = e.clientX;
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current === null) return;
    input.current.yaw -= (e.clientX - drag.current) * 0.005;
    drag.current = e.clientX;
  };
  const onUp = () => {
    drag.current = null;
  };

  const resume = async (slot: string) => {
    setResuming(true);
    const r = await resumeSave(engine, slot);
    setResuming(false);
    if (r.ok) navigate('/play');
    else toast({ tone: 'error', title: 'This save could not be loaded', body: presentErrors(r.errors).headline });
  };
  const latestName = latest ? (latest.settings.mode === 'sandbox' ? 'Sandbox' : (scenarios.find((s) => s.id === latest.settings.scenarioId)?.name ?? 'Game')) : '';
  const best = (id: string) => {
    const scores = Object.values(records).filter((r) => r.scenarioId === id).map((r) => r.bestScore);
    return scores.length ? Math.round(Math.max(...scores)) : null;
  };

  return (
    <main id="main" tabIndex={-1} className="min-h-full overflow-x-clip outline-none">
      <header className="absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[1440px] items-center justify-between px-5 pt-4 md:px-12 md:pt-7">
        <Wordmark size="sm" />
        <nav aria-label="Site" className="-mr-2.5 flex sm:-mr-4">
          <a href={href('/scenarios')} className={navLink}>
            Challenges
          </a>
          <button type="button" onClick={() => setHelp(true)} className={navLink}>
            How to Play
          </button>
          <a href={href('/settings')} className={navLink}>
            Settings
          </a>
        </nav>
      </header>

      <div className="relative touch-pan-y select-none md:cursor-grab md:active:cursor-grabbing" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onPointerCancel={onUp}>
        <div className="sticky top-0 h-svh overflow-hidden">
          <LandingStage shots={shots} chapter={chapter} input={input} moving={!paused} reduced={reduced} />
          <div className="absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-[1440px] items-center justify-end gap-1 px-3 pb-2 md:px-10 md:pb-5">
            <MapAttribution />
            {reduced ? null : (
              <button type="button" aria-pressed={paused} aria-label={paused ? 'Resume the moving view' : 'Pause the moving view'} onClick={() => setPaused((p) => !p)} className="inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-ink">
                {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
              </button>
            )}
          </div>
        </div>

        <div className="relative -mt-[100svh]">
          <section aria-label="Civis" className="relative mx-auto flex h-svh max-w-[1440px] flex-col justify-end px-5 pb-20 md:justify-center md:px-12 md:pb-0">
            <h1 data-route-focus tabIndex={-1} className="rise-in statement text-[clamp(3.25rem,7.4vw,7rem)] outline-none">
              <span className="block text-muted">Reimagine</span>
              <span className="block text-ink">Lahore.</span>
            </h1>
            <p className="rise-in-2 mt-5 text-lg text-muted md:mt-7 md:text-xl">Small decisions. Better cities.</p>
            <div className="rise-in-3 mt-7 flex flex-wrap items-center gap-2 md:mt-9">
              <LinkButton href={href('/scenarios')} variant="primary" size="lg">
                Play Civis
              </LinkButton>
              {latest ? (
                <Button size="lg" variant="ghost" onClick={() => resume(latest.slot)} loading={resuming}>
                  Continue
                  <span className="num text-muted">
                    {latestName}, turn {latest.summary.turn}
                  </span>
                </Button>
              ) : null}
            </div>
            {regions.length > 1 ? (
              <div role="radiogroup" aria-label="Neighbourhood on show" className="rise-in-3 mt-8 hidden gap-6 md:absolute md:bottom-6 md:flex">
                {regions.map((r) => (
                  <button key={r.regionId} type="button" role="radio" aria-checked={r.regionId === heroRegion} onClick={() => setHeroRegion(r.regionId)} className="min-h-11 text-[13px] text-faint transition-colors hover:text-ink aria-checked:text-ink">
                    {r.name.split(' – ')[0]}
                  </button>
                ))}
              </div>
            ) : null}
          </section>

          {chapters.map((s) => {
            const meta = scenarioMeta(s.id);
            const score = best(s.id);
            return (
              <section key={s.id} aria-labelledby={`chapter-${s.id}`} className="mx-auto flex h-svh max-w-[1440px] flex-col justify-end px-5 pb-20 md:justify-center md:px-12 md:pb-0">
                <div className="scroll-settle">
                  <p className="flex items-center gap-2 text-sm text-muted">
                    <meta.icon aria-hidden className="size-4" style={{ color: meta.accent }} />
                    {s.name}
                    {score !== null ? <span className="num text-faint">Best {score}</span> : null}
                  </p>
                  <h2 id={`chapter-${s.id}`} className="statement mt-4 max-w-[9ch] text-[clamp(2.75rem,5.6vw,5.25rem)]">
                    {meta.headline}
                  </h2>
                  <p className="mt-4 text-muted">{regionName(s.regionId)}</p>
                  <a href={href('/scenarios', { scenario: s.id })} aria-label={`Play ${s.name}`} className="group mt-6 inline-flex min-h-11 items-center gap-2 font-medium">
                    Play <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </a>
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <WorkshopTeaser />

      <footer className="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 pb-10 pt-20 md:flex-row md:items-end md:justify-between md:px-12">
        <div className="space-y-3">
          <Wordmark size="sm" />
          <SimulationDisclosure className="max-w-lg" />
        </div>
        <div className="space-y-1 md:text-right">
          <CreatorCredit />
          <MapAttribution className="-ml-1.5 md:-mr-1.5 md:ml-0" />
        </div>
      </footer>
      <HowToPlay open={help} onClose={() => setHelp(false)} />
    </main>
  );
}
