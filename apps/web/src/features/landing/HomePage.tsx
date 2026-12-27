import { useState } from 'react';
import { ArrowRight, Award, CheckCircle2, CloudRain, Droplets, Play, Settings, TrafficCone, Wind } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { resumeSave, useManifest, useResumableSaves } from '../../engine-adapter/session.ts';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { Button, LinkButton } from '../../design-system/Button.tsx';
import { Wordmark } from '../../design-system/Wordmark.tsx';
import { CreatorCredit, MapAttribution, SimulationDisclosure } from '../../components/Attribution.tsx';
import { href, navigate } from '../../routes/router.ts';
import { useRecords } from '../../stores/records.ts';
import { toast } from '../../stores/toasts.ts';
import { formatPC } from '../../utilities/format.ts';
import { EMPHASIS, RegionPlan } from '../scenarios/RegionPlan.tsx';
import { HeroCity } from './HeroCity.tsx';
import { WorkshopTeaser } from './WorkshopTeaser.tsx';

const SCENARIO_ICONS = { 'clean-air': Wind, floodproof: Droplets, gridlock: TrafficCone } as const;
const SCENARIO_ACCENT = { 'clean-air': 'var(--color-mint)', floodproof: 'var(--color-blue)', gridlock: 'var(--color-lavender)' } as const;

const PROBLEMS = [
  { icon: Wind, label: 'Smog', text: 'Winter smog closes schools and fills hospitals.', color: 'text-mint' },
  { icon: CloudRain, label: 'Monsoon flooding', text: 'A heavy downpour can turn underpasses into ponds.', color: 'text-blue' },
  { icon: TrafficCone, label: 'Gridlock', text: 'Main roads around the markets jam every evening.', color: 'text-lavender' },
] as const;

export default function HomePage() {
  const engine = useEngine();
  const saves = useResumableSaves();
  const manifest = useManifest();
  const scenarios = engine.getAvailableScenarios();
  const records = useRecords((r) => r.records);
  const latest = saves[0];
  const [resuming, setResuming] = useState<string | null>(null);

  const resume = async (slot: string) => {
    setResuming(slot);
    const r = await resumeSave(engine, slot);
    setResuming(null);
    if (r.ok) navigate('/play');
    else toast({ tone: 'error', title: 'This save could not be loaded', body: presentErrors(r.errors).headline });
  };

  const regionName = (id: string) => (manifest.status === 'ready' ? manifest.value.regions.find((r) => r.regionId === id)?.name : undefined) ?? id;
  const scenarioName = (id: string | null | undefined) => (id ? (scenarios.find((s) => s.id === id)?.name ?? id) : 'Sandbox');
  const bestFor = (id: string) => {
    const rs = Object.values(records).filter((r) => r.scenarioId === id);
    if (rs.length === 0) return null;
    return { best: Math.max(...rs.map((r) => r.bestScore)), completed: rs.some((r) => r.completed) };
  };

  return (
    <main id="main" tabIndex={-1} className="min-h-full overflow-x-clip outline-none">
      {/* Ambient glow behind the hero. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[90vh] bg-[radial-gradient(60%_50%_at_75%_30%,rgb(201_184_245/0.10),transparent_70%),radial-gradient(50%_40%_at_20%_10%,rgb(179_231_210/0.07),transparent_70%)]" />
      <header className="relative mx-auto flex max-w-7xl items-center justify-between px-5 pt-5 md:px-8">
        <Wordmark size="sm" />
        <nav aria-label="Site" className="flex items-center gap-1">
          <a href={href('/scenarios')} className="hidden min-h-11 items-center rounded-[10px] px-3 text-sm text-muted hover:bg-white/5 hover:text-ink sm:inline-flex">
            Scenarios
          </a>
          <a href={href('/settings')} className="inline-flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-white/5 hover:text-ink" aria-label="Settings">
            <Settings aria-hidden className="size-[18px]" />
          </a>
        </nav>
      </header>

      <section className="relative mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-8 md:px-8 lg:min-h-[calc(100vh-5rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 lg:pb-16">
        <div className="max-w-xl">
          <p className="rise-in text-[11px] font-medium uppercase tracking-[0.2em] text-lavender">An urban planning game set in Lahore</p>
          <h1 className="rise-in mt-4">
            <Wordmark size="xl" />
          </h1>
          <p data-route-focus tabIndex={-1} className="rise-in-2 mt-5 font-display text-2xl text-ink outline-none md:text-3xl">
            Small decisions. Better cities.
          </p>
          <p className="rise-in-2 mt-5 max-w-md text-[15px] leading-relaxed text-muted">
            Plan real, OpenStreetMap-mapped corners of Lahore. Place parks, drains, transit and your own designs, then watch the simulated effect of every decision on air, flooding, traffic and the people who live there.
          </p>
          <div className="rise-in-3 mt-8 flex flex-wrap gap-3">
            <LinkButton href={href('/scenarios')} variant="primary" size="lg" iconRight={ArrowRight}>
              Build your city
            </LinkButton>
            {latest ? (
              <Button size="lg" icon={Play} onClick={() => resume(latest.slot)} loading={resuming === latest.slot} disabled={resuming !== null}>
                Continue
                <span className="num text-muted">
                  · {scenarioName(latest.settings.mode === 'sandbox' ? null : latest.settings.scenarioId)} · turn {latest.summary.turn}
                </span>
              </Button>
            ) : null}
          </div>
          {saves.length > 1 ? (
            <p className="rise-in-3 mt-3 text-[12px] text-faint">
              {saves.length} saved games in this browser ·{' '}
              <a href={href('/settings')} className="text-muted underline-offset-2 hover:text-ink hover:underline">
                manage saves
              </a>
            </p>
          ) : null}
        </div>
        <HeroCity className="rise-in-2" />
      </section>

      <section aria-labelledby="problem-heading" className="relative mx-auto max-w-7xl px-5 pb-14 md:px-8">
        <h2 id="problem-heading" className="max-w-2xl font-display text-2xl font-semibold md:text-3xl">
          A city of millions, three everyday problems, and a budget that never covers everything.
        </h2>
        <ul className="mt-6 grid gap-3 md:grid-cols-3">
          {PROBLEMS.map((p) => (
            <li key={p.label} className="flex items-start gap-3 rounded-2xl border border-line bg-white/[0.02] p-4">
              <p.icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${p.color}`} />
              <div>
                <p className="text-sm font-medium">{p.label}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12px] text-faint">Every number in the game is a simulated gameplay value, not a measurement of these places.</p>
      </section>

      <section aria-labelledby="scenarios-heading" className="relative mx-auto max-w-7xl px-5 pb-16 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="scenarios-heading" className="text-sm font-medium uppercase tracking-[0.14em] text-muted">
            Three real places, three challenges
          </h2>
          <a href={href('/scenarios')} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
            All challenges and the sandbox <ArrowRight aria-hidden className="size-4" />
          </a>
        </div>
        <ul className="mt-5 grid gap-4 md:grid-cols-3">
          {scenarios.map((s) => {
            const Icon = SCENARIO_ICONS[s.id as keyof typeof SCENARIO_ICONS] ?? Wind;
            const accent = SCENARIO_ACCENT[s.id as keyof typeof SCENARIO_ACCENT] ?? 'var(--color-mint)';
            const rec = bestFor(s.id);
            return (
              <li key={s.id}>
                <a href={href('/scenarios', { scenario: s.id })} className="panel group flex h-full flex-col overflow-hidden no-underline transition-[border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-line-strong">
                  <div className="relative">
                    <RegionPlan regionId={s.regionId} emphasis={EMPHASIS[s.id] ?? 'none'} accent={accent} className="aspect-[16/9] transition-transform duration-700 group-hover:scale-[1.03]" />
                    <div aria-hidden className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-surface-1 to-transparent" />
                  </div>
                  <div className="flex flex-1 flex-col p-5 pt-3">
                    <div className="flex items-center gap-2.5">
                      <Icon aria-hidden className="size-5" style={{ color: accent }} />
                      <h3 className="text-lg font-semibold">{s.name}</h3>
                      {rec ? (
                        <span className="num ml-auto inline-flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-muted">
                          {rec.completed ? <CheckCircle2 aria-hidden className="size-3.5 text-mint" /> : <Award aria-hidden className="size-3.5 text-lavender" />}
                          Best {Math.round(rec.best)}
                          <span className="sr-only">{rec.completed ? ', completed' : ''}</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[13px] text-muted">{regionName(s.regionId)}, Lahore</p>
                    <p className="mt-3 flex-1 text-sm leading-relaxed text-ink/85">{s.tagline}</p>
                    <p className="num mt-4 text-[12px] text-faint">
                      From {formatPC(s.startingBudget.standard)} · {s.maxTurns.standard} turns on standard
                    </p>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Infrastructure Workshop" className="relative mx-auto max-w-7xl px-5 pb-20 md:px-8">
        <WorkshopTeaser />
        <div className="mt-5 flex md:justify-end">
          <LinkButton href={href('/scenarios')} variant="build" iconRight={ArrowRight}>
            Start a city to design
          </LinkButton>
        </div>
      </section>

      <footer className="relative border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-6 md:flex-row md:items-end md:justify-between md:px-8">
          <div className="space-y-1">
            <Wordmark size="sm" />
            <CreatorCredit />
            <SimulationDisclosure className="max-w-2xl" />
          </div>
          <MapAttribution className="-ml-1.5 self-start md:self-auto" />
        </div>
      </footer>
    </main>
  );
}
