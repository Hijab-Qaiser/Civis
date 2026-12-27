import { useEffect, useState } from 'react';
import type { Difficulty, ManifestRegion, ScenarioSummary } from '@civis/engine';
import { Award, Building2, CheckCircle2, CircleDot, Coins, Droplets, Flag, Infinity as InfinityIcon, Info, Route as RouteIcon, Timer, TrafficCone, Wind } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { startGame, useManifest } from '../../engine-adapter/session.ts';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { Button } from '../../design-system/Button.tsx';
import { SegmentedControl, type SegmentOption } from '../../design-system/controls.tsx';
import { MapAttribution, SimulationDisclosure } from '../../components/Attribution.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { navigate, useRoute } from '../../routes/router.ts';
import { toast } from '../../stores/toasts.ts';
import { formatConditionValue, formatDistance, formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { recordKey, useRecords } from '../../stores/records.ts';
import { EMPHASIS, RegionPlan } from './RegionPlan.tsx';

export const DIFFICULTY_OPTIONS: readonly SegmentOption<Difficulty>[] = [
  { value: 'beginner', label: 'Beginner', hint: 'Cheaper upkeep, more income, fewer events' },
  { value: 'standard', label: 'Standard' },
  { value: 'expert', label: 'Expert', hint: 'Costlier upkeep, less income, more events' },
];

const ICONS = { 'clean-air': Wind, floodproof: Droplets, gridlock: TrafficCone } as const;
const ACCENTS = { 'clean-air': 'var(--color-mint)', floodproof: 'var(--color-blue)', gridlock: 'var(--color-lavender)' } as const;
const EMPHASIS_NOTE: Record<string, string> = {
  'clean-air': 'Parks and green areas highlighted',
  floodproof: 'Simulated low points where runoff collects highlighted',
  gridlock: 'Main roads highlighted',
};

type StartState = { key: string } | null;

export default function ScenarioSelectPage() {
  const engine = useEngine();
  const manifest = useManifest();
  const { params } = useRoute();
  const scenarios = engine.getAvailableScenarios();
  const [starting, setStarting] = useState<StartState>(null);

  // Fetch the 3D view while the player reads the cards, so a city opens without a second wait.
  useEffect(() => {
    void import('../simulator/SimulatorPage.tsx').catch(() => undefined);
  }, []);

  const focusId = params.get('scenario');
  useEffect(() => {
    if (!focusId) return;
    document.getElementById(`scenario-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId]);

  const regions = manifest.status === 'ready' ? manifest.value.regions : [];
  const regionOf = (id: string) => regions.find((r) => r.regionId === id);

  const begin = async (key: string, run: () => ReturnType<typeof startGame>) => {
    setStarting({ key });
    const r = await run();
    setStarting(null);
    if (r.ok) navigate('/play');
    else toast({ tone: 'error', title: 'The game could not start', body: presentErrors(r.errors).headline });
  };

  return (
    <main id="main" tabIndex={-1} className="min-h-full pb-12 outline-none">
      <PageHeader title="Choose a challenge" />
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <p className="mt-6 max-w-2xl text-sm text-muted">
          The streets and buildings are real OpenStreetMap data. Every scenario value (traffic, pollution, rainfall, budgets, events and targets) is a hypothetical gameplay assumption, not a measurement of these places.
        </p>
        {manifest.status === 'error' ? (
          <p role="alert" className="mt-4 rounded-lg border border-pink/40 bg-pink/10 p-3 text-sm text-pink">
            The map data could not be loaded: {presentErrors(manifest.errors).headline}
          </p>
        ) : null}

        <ul className="mt-6 grid gap-4 lg:grid-cols-3">
          {scenarios.map((s) => (
            <li key={s.id} id={`scenario-${s.id}`}>
              <ScenarioCard
                scenario={s}
                region={regionOf(s.regionId)}
                highlighted={focusId === s.id}
                starting={starting?.key === s.id}
                disabled={starting !== null}
                onStart={(difficulty) => begin(s.id, () => startGame(engine, { mode: 'scenario', scenarioId: s.id, difficulty }))}
              />
            </li>
          ))}
        </ul>

        <SandboxCard
          regions={regions}
          starting={starting?.key === 'sandbox'}
          disabled={starting !== null || regions.length === 0}
          onStart={(regionId, unlimited) => begin('sandbox', () => startGame(engine, unlimited ? { mode: 'sandbox', regionId, unlimitedBudget: true } : { mode: 'sandbox', regionId, startingBudget: 20000 }))}
        />

        <div className="mt-8 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <SimulationDisclosure className="max-w-2xl" />
          <MapAttribution className="-ml-1.5" />
        </div>
      </div>
    </main>
  );
}

function RegionFacts({ region }: { region: ManifestRegion | undefined }) {
  if (!region) return <p className="h-5 text-[12px] text-faint">Loading map facts…</p>;
  const st = region.stats;
  return (
    <dl className="num grid grid-cols-3 gap-2 text-[12px]">
      <div>
        <dt className="text-faint">Mapped buildings</dt>
        <dd className="mt-0.5 flex items-center gap-1 text-ink">
          <Building2 aria-hidden className="size-3.5 text-muted" />
          {st.buildings}
        </dd>
      </div>
      <div>
        <dt className="text-faint">Roads</dt>
        <dd className="mt-0.5 flex items-center gap-1 text-ink">
          <RouteIcon aria-hidden className="size-3.5 text-muted" />
          {formatDistance(st.roadLengthM)}
        </dd>
      </div>
      <div>
        <dt className="text-faint" title="Share of the region's ground area covered by mapped building footprints. Many real buildings may be unmapped.">
          Ground coverage
        </dt>
        <dd className="mt-0.5 text-ink">{Math.round(st.buildingFootprintCoverage * 100)}% mapped</dd>
      </div>
    </dl>
  );
}

function ScenarioCard({ scenario: s, region, highlighted, starting, disabled, onStart }: { scenario: ScenarioSummary; region: ManifestRegion | undefined; highlighted: boolean; starting: boolean; disabled: boolean; onStart: (d: Difficulty) => void }) {
  const [difficulty, setDifficulty] = useState<Difficulty>('standard');
  const Icon = ICONS[s.id as keyof typeof ICONS] ?? Flag;
  const accent = ACCENTS[s.id as keyof typeof ACCENTS] ?? 'var(--color-mint)';
  const required = s.objectives.filter((o) => o.required);
  const bonus = s.objectives.filter((o) => !o.required);
  const record = useRecords((r) => r.records[recordKey(s.id, difficulty)]);

  return (
    <article aria-labelledby={`title-${s.id}`} className={cx('panel flex h-full flex-col overflow-hidden p-5', highlighted && 'ring-1 ring-line-strong')}>
      <figure className="relative -mx-5 -mt-5 mb-5">
        <RegionPlan regionId={s.regionId} emphasis={EMPHASIS[s.id] ?? 'none'} accent={accent} className="aspect-[16/9]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-surface-1 to-transparent" />
        <figcaption className="absolute bottom-2 left-5 right-5 flex items-end justify-between gap-2 text-[11px] text-muted">
          <span>Plan of the mapped area · {EMPHASIS_NOTE[s.id] ?? 'OpenStreetMap data'}</span>
          <span aria-hidden>N ↑</span>
        </figcaption>
      </figure>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${accent} 14%, transparent)` }}>
          <Icon aria-hidden className="size-5" style={{ color: accent }} />
        </span>
        <div className="min-w-0">
          <h2 id={`title-${s.id}`} className="text-xl font-semibold">
            {s.name}
          </h2>
          <p className="text-[13px] text-muted">{region ? `${region.name}, Lahore · ${(region.sizeM / 1000).toFixed(1)} km square` : 'Lahore'}</p>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-ink/85">{s.description}</p>
      <div className="mt-4">
        <RegionFacts region={region} />
      </div>

      {record ? (
        <p className="num mt-4 flex flex-wrap items-center gap-2 text-[12px]">
          {record.completed ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-mint/12 px-2 py-1 text-mint">
              <CheckCircle2 aria-hidden className="size-3.5" /> Completed
            </span>
          ) : (
            <span className="rounded-md bg-white/5 px-2 py-1 text-muted">Not completed yet</span>
          )}
          <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-ink">
            <Award aria-hidden className="size-3.5 text-lavender" /> Best score {Math.round(record.bestScore)}
          </span>
          <span className="text-faint">
            {record.plays} finished game{record.plays === 1 ? '' : 's'} on {DIFFICULTY_OPTIONS.find((d) => d.value === difficulty)?.label}
          </span>
        </p>
      ) : null}

      <div className="mt-5">
        <SegmentedControl label={`${s.name} difficulty`} options={DIFFICULTY_OPTIONS} value={difficulty} onChange={setDifficulty} className="w-full" />
      </div>

      <dl className="num mt-4 grid grid-cols-3 gap-2 rounded-xl border border-line bg-surface-2 p-3 text-[12px]">
        <div>
          <dt className="flex items-center gap-1 text-faint">
            <Coins aria-hidden className="size-3.5" /> Budget
          </dt>
          <dd className="mt-0.5 text-sm text-ink">{formatPC(s.startingBudget[difficulty])}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-faint">
            <CircleDot aria-hidden className="size-3.5" /> Income
          </dt>
          <dd className="mt-0.5 text-sm text-ink" title="Before the satisfaction and difficulty adjustments">
            ~{formatPC(s.incomePerTurn)}/turn
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-1 text-faint">
            <Timer aria-hidden className="size-3.5" /> Turns
          </dt>
          <dd className="mt-0.5 text-sm text-ink">{s.maxTurns[difficulty]} months</dd>
        </div>
      </dl>

      <div className="mt-4 flex-1">
        <h3 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Objectives</h3>
        <ul className="mt-2 space-y-1.5">
          {required.map((o) => (
            <li key={o.id} className="flex items-start gap-2 text-[13px]">
              <Flag aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ink" />
              <span>
                <span className="text-ink">{o.byDifficulty[difficulty].label}</span>
                <span className="sr-only"> (required)</span>
              </span>
            </li>
          ))}
          {bonus.map((o) => (
            <li key={o.id} className="flex items-start gap-2 text-[13px] text-muted">
              <span aria-hidden className="mt-1 size-2.5 shrink-0 rounded-full border border-muted" />
              <span>
                Bonus: {o.byDifficulty[difficulty].label}
                {o.byDifficulty[difficulty].children.length === 0 && o.byDifficulty[difficulty].unit !== 'items' ? (
                  <span className="sr-only"> (target {formatConditionValue(o.byDifficulty[difficulty].target, o.byDifficulty[difficulty].unit)})</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <details className="group mt-4 rounded-xl border border-line px-3 py-2 text-[13px]">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-muted hover:text-ink">
          <Info aria-hidden className="size-3.5" /> Hypothetical assumptions
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-muted">
          {s.assumptionNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </details>

      <Button variant="primary" className="mt-5 w-full" loading={starting} disabled={disabled} onClick={() => onStart(difficulty)}>
        Start {s.name} · {DIFFICULTY_OPTIONS.find((d) => d.value === difficulty)?.label}
      </Button>
    </article>
  );
}

function SandboxCard({ regions, starting, disabled, onStart }: { regions: readonly ManifestRegion[]; starting: boolean; disabled: boolean; onStart: (regionId: string, unlimited: boolean) => void }) {
  const [regionId, setRegionId] = useState<string>('gulberg-liberty');
  const [budget, setBudget] = useState<'unlimited' | 'fixed'>('unlimited');
  const options: SegmentOption<string>[] = regions.map((r) => ({ value: r.regionId, label: r.name }));
  return (
    <section aria-labelledby="sandbox-title" className="panel mt-4 flex flex-col gap-5 p-5 lg:flex-row lg:items-end">
      <div className="max-w-md">
        <h2 id="sandbox-title" className="flex items-center gap-2 text-xl font-semibold">
          <InfinityIcon aria-hidden className="size-5 text-lavender" /> Sandbox
        </h2>
        <p className="mt-1 text-sm text-muted">No objectives and no turn limit. Build freely on any region, try Workshop designs and add fictional extension zones beside the map.</p>
      </div>
      <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-end">
        {options.length > 0 ? <SegmentedControl label="Sandbox region" options={options} value={regionId} onChange={setRegionId} className="md:flex-1" /> : null}
        <SegmentedControl
          label="Sandbox budget"
          options={[
            { value: 'unlimited', label: 'Unlimited' },
            { value: 'fixed', label: formatPC(20000) },
          ]}
          value={budget}
          onChange={setBudget}
        />
        <Button variant="build" loading={starting} disabled={disabled} onClick={() => onStart(regionId, budget === 'unlimited')}>
          Open sandbox
        </Button>
      </div>
    </section>
  );
}
