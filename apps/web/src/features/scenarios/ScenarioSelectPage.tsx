import { useEffect, useState, type ReactNode } from 'react';
import type { Difficulty, ManifestRegion, ScenarioSummary } from '@civis/engine';
import { CheckCircle2 } from 'lucide-react';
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
import { RegionPlan } from './RegionPlan.tsx';
import { regionPicture } from './region-pictures.ts';
import { scenarioMeta } from './scenario-meta.ts';

export const DIFFICULTY_OPTIONS: readonly SegmentOption<Difficulty>[] = [
  { value: 'beginner', label: 'Beginner', hint: 'Cheaper upkeep, more income, fewer events' },
  { value: 'standard', label: 'Standard' },
  { value: 'expert', label: 'Expert', hint: 'Costlier upkeep, less income, more events' },
];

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
      <div className="mx-auto max-w-[1440px] px-5 md:px-12">
        {manifest.status === 'error' ? (
          <p role="alert" className="mt-6 text-sm text-pink">
            The map data could not be loaded: {presentErrors(manifest.errors).headline}
          </p>
        ) : null}

        <ul className="mt-8 grid gap-x-5 gap-y-14 md:mt-12 lg:grid-cols-3">
          {scenarios.map((s) => (
            <li key={s.id} id={`scenario-${s.id}`}>
              <ScenarioCard
                scenario={s}
                region={regionOf(s.regionId)}
                starting={starting?.key === s.id}
                disabled={starting !== null}
                onStart={(difficulty) => begin(s.id, () => startGame(engine, { mode: 'scenario', scenarioId: s.id, difficulty }))}
              />
            </li>
          ))}
        </ul>

        <Sandbox
          regions={regions}
          starting={starting?.key === 'sandbox'}
          disabled={starting !== null || regions.length === 0}
          onStart={(regionId, unlimited) => begin('sandbox', () => startGame(engine, unlimited ? { mode: 'sandbox', regionId, unlimitedBudget: true } : { mode: 'sandbox', regionId, startingBudget: 20000 }))}
        />

        <footer className="mt-14 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <SimulationDisclosure className="max-w-lg" />
          <MapAttribution className="-ml-1.5 self-start md:self-auto" />
        </footer>
      </div>
    </main>
  );
}

function Fact({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div title={hint}>
      <dt className="text-[12px] text-faint">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  );
}

function ScenarioCard({ scenario: s, region, starting, disabled, onStart }: { scenario: ScenarioSummary; region: ManifestRegion | undefined; starting: boolean; disabled: boolean; onStart: (d: Difficulty) => void }) {
  const [difficulty, setDifficulty] = useState<Difficulty>('standard');
  const meta = scenarioMeta(s.id);
  const picture = regionPicture(s.regionId);
  const objectives = [...s.objectives].sort((a, b) => Number(b.required) - Number(a.required));
  const record = useRecords((r) => r.records[recordKey(s.id, difficulty)]);
  const difficultyLabel = DIFFICULTY_OPTIONS.find((d) => d.value === difficulty)?.label;

  return (
    <article aria-labelledby={`title-${s.id}`}>
      <figure className="group relative aspect-[4/5] overflow-hidden rounded-3xl bg-surface-1 max-lg:aspect-[4/4.2]">
        {picture ? (
          <img src={picture} alt={`3D model of the mapped streets and buildings of ${region?.name ?? s.name}, Lahore`} width={880} height={1100} className="absolute inset-0 size-full object-cover transition-transform duration-[1400ms] ease-civis group-hover:scale-[1.045]" />
        ) : (
          <RegionPlan regionId={s.regionId} className="absolute inset-0" />
        )}
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(19_17_16/0.95),rgb(19_17_16/0.55)_32%,transparent_60%)]" />
        <figcaption className="absolute inset-x-6 bottom-6 md:inset-x-7 md:bottom-7">
          <h2 id={`title-${s.id}`} className="flex items-center gap-2 text-sm font-medium tracking-normal">
            <meta.icon aria-hidden className="size-4" style={{ color: meta.accent }} />
            {s.name}
          </h2>
          <p className="statement mt-3 text-[clamp(2rem,2.9vw,2.75rem)] text-balance">{meta.headline}</p>
          <p className="mt-3 text-sm text-muted">{region?.name ?? 'Lahore'}</p>
        </figcaption>
      </figure>

      <div className="mt-4 flex items-center gap-2">
        <SegmentedControl label={`${s.name} difficulty`} options={DIFFICULTY_OPTIONS} value={difficulty} onChange={setDifficulty} className="min-w-0 flex-1 [&>button]:px-2" />
        <Button variant="primary" className="h-12" loading={starting} disabled={disabled} aria-label={`Start ${s.name} · ${difficultyLabel}`} onClick={() => onStart(difficulty)}>
          Start
        </Button>
      </div>
      {record ? (
        <p className="num mt-3 flex items-center gap-1.5 text-[13px] text-muted">
          {record.completed ? <CheckCircle2 aria-hidden className="size-4 text-mint" /> : null}
          {record.completed ? 'Completed. ' : ''}Best score {Math.round(record.bestScore)}
        </p>
      ) : null}

      <details className="disclosure mt-2 text-sm">
        <summary className="text-muted hover:text-ink">Goals and details</summary>
        <div className="pb-2">
          <ul className="space-y-2">
            {objectives.map((o) => (
              <li key={o.id} className={cx('flex items-baseline justify-between gap-3', !o.required && 'text-muted')}>
                <span>
                  {o.byDifficulty[difficulty].label}
                  {o.byDifficulty[difficulty].children.length === 0 && o.byDifficulty[difficulty].unit !== 'items' ? (
                    <span className="sr-only"> (target {formatConditionValue(o.byDifficulty[difficulty].target, o.byDifficulty[difficulty].unit)})</span>
                  ) : null}
                </span>
                {o.required ? <span className="sr-only">(required)</span> : <span className="shrink-0 text-[12px] text-faint">Bonus</span>}
              </li>
            ))}
          </ul>
          <dl className="num mt-5 grid grid-cols-3 gap-x-3 gap-y-4">
            <Fact label="Budget" value={formatPC(s.startingBudget[difficulty])} />
            <Fact label="Income" value={`~${formatPC(s.incomePerTurn)}/turn`} hint="Before the satisfaction and difficulty adjustments" />
            <Fact label="Turns" value={`${s.maxTurns[difficulty]} months`} />
            {region ? (
              <>
                <Fact label="Buildings" value={region.stats.buildings} hint="Mapped in OpenStreetMap" />
                <Fact label="Roads" value={formatDistance(region.stats.roadLengthM)} hint="Mapped in OpenStreetMap" />
                <Fact label="Ground coverage" value={`${Math.round(region.stats.buildingFootprintCoverage * 100)}% mapped`} hint="Share of the ground covered by mapped building footprints. Many real buildings may be unmapped." />
              </>
            ) : null}
          </dl>
          <h3 className="mt-6 text-[13px] text-muted">Assumptions</h3>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-faint">
            {s.assumptionNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      </details>
    </article>
  );
}

/** Free play, kept quiet below the challenges. */
function Sandbox({ regions, starting, disabled, onStart }: { regions: readonly ManifestRegion[]; starting: boolean; disabled: boolean; onStart: (regionId: string, unlimited: boolean) => void }) {
  const [regionId, setRegionId] = useState<string>('gulberg-liberty');
  const [budget, setBudget] = useState<'unlimited' | 'fixed'>('unlimited');
  const options: SegmentOption<string>[] = regions.map((r) => ({ value: r.regionId, label: r.name.split(' – ')[0] as string }));
  return (
    <section aria-labelledby="sandbox-title" className="mt-20 flex flex-col gap-5 border-t border-line pt-8 lg:flex-row lg:items-center">
      <div className="lg:mr-auto">
        <h2 id="sandbox-title" className="text-xl">
          Sandbox
        </h2>
        <p className="mt-1 text-sm text-muted">No goals. No limits.</p>
      </div>
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        {options.length > 0 ? <SegmentedControl label="Sandbox region" options={options} value={regionId} onChange={setRegionId} className="[&>button]:px-3" /> : null}
        <SegmentedControl
          label="Sandbox budget"
          options={[
            { value: 'unlimited', label: 'Unlimited' },
            { value: 'fixed', label: formatPC(20000) },
          ]}
          value={budget}
          onChange={setBudget}
        />
        <Button className="h-12" loading={starting} disabled={disabled} onClick={() => onStart(regionId, budget === 'unlimited')}>
          Open sandbox
        </Button>
      </div>
    </section>
  );
}
