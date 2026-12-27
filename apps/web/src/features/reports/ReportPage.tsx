import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CityReport, GameState, InfrastructureCategory, MetricId } from '@civis/engine';
import { Award, BarChart3, CheckCircle2, Circle, ClipboardCopy, Download, Map as MapIcon, RotateCcw, Share2, XCircle } from 'lucide-react';
import { RequireGame } from '../../components/RequireGame.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { CreatorCredit, MapAttribution, SimulationDisclosure } from '../../components/Attribution.tsx';
import { Button, LinkButton } from '../../design-system/Button.tsx';
import { METRICS } from '../../design-system/metrics.ts';
import { useEngine, useEngineRead } from '../../engine-adapter/engine-context.tsx';
import { startGame } from '../../engine-adapter/session.ts';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { humanize } from '../../scene/feature-index.ts';
import { gameKey, useRecords } from '../../stores/records.ts';
import { useSnapshot } from '../../stores/snapshot.ts';
import { toast } from '../../stores/toasts.ts';
import { href, navigate } from '../../routes/router.ts';
import { formatDelta, formatMetric, formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { CATEGORY_LABEL, Decisions } from '../analytics/ImpactPage.tsx';
import { EMPHASIS, RegionPlan, usePlan } from '../scenarios/RegionPlan.tsx';
import { cardFileName, renderShareCard, shareSummary, statusText } from './share-card.ts';

/** Final city report: score, achievements, before/after, money, decisions, and sharing. */
export default function ReportPage() {
  return <RequireGame what="the city report">{(state) => <Report state={state} />}</RequireGame>;
}

function Report({ state }: { state: GameState }) {
  const report = useEngineRead((e) => {
    const r = e.generateCityReport();
    return r.ok ? r.value : null;
  });
  const key = gameKey(state);
  const snapshot = useSnapshot((s) => (s.image && s.image.gameKey === key ? s.image : null));
  useEffect(() => {
    if (report && report.status !== 'active') useRecords.getState().recordReport(report, key);
  }, [report, key]);
  if (!report) return null;

  const ended = report.status !== 'active';
  const totalSpent = report.finances.constructionSpending + report.finances.maintenanceSpending + report.finances.eventCosts;
  const StatusIcon = report.status === 'completed' ? CheckCircle2 : report.status === 'failed' ? XCircle : Circle;

  return (
    <main id="main" tabIndex={-1} className="min-h-full pb-16 outline-none">
      <PageHeader title="City report" back="/play" backLabel="Back to the city" actions={<LinkButton href={href('/impact')} size="sm" icon={BarChart3}>Impact</LinkButton>} />
      <div className="mx-auto mt-6 max-w-6xl space-y-4 px-5 md:px-8">
        {/* Hero */}
        <section aria-label="Result" className="panel grid overflow-hidden md:grid-cols-[1.15fr_1fr]">
          <figure className="relative min-h-[240px] bg-surface-2">
            {snapshot ? (
              <img src={snapshot.dataUrl} alt={`Your city in ${report.region.name}, Lahore, at turn ${snapshot.turn}: a simulated 3D view built from OpenStreetMap data.`} className="absolute inset-0 size-full object-cover" />
            ) : (
              <RegionPlan regionId={report.region.id} emphasis={EMPHASIS[report.scenario?.id ?? ''] ?? 'none'} label={`Plan of the mapped area of ${report.region.name}, Lahore, from OpenStreetMap data`} className="absolute inset-0" />
            )}
            <figcaption className="absolute bottom-3 left-3 rounded-lg bg-midnight/75 px-2.5 py-1 text-[11px] text-muted backdrop-blur">
              {snapshot ? `City view at turn ${snapshot.turn} · simulated` : 'Mapped plan · open the city and return here for a 3D snapshot'}
            </figcaption>
          </figure>
          <div className="p-5 md:p-7">
            <p className={cx('flex items-center gap-1.5 text-[12px] font-medium uppercase tracking-[0.12em]', report.status === 'failed' ? 'text-pink' : 'text-lavender')}>
              <StatusIcon aria-hidden className="size-4" /> {statusText(report)}
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold md:text-4xl">{report.scenario?.name ?? 'Sandbox'}</h2>
            <p className="mt-1 text-sm text-muted">
              {report.region.name}, Lahore · {report.mode === 'scenario' ? `${humanize(report.difficulty)} difficulty · ` : ''}turn {report.turn}
            </p>
            <div className="mt-5 flex items-end gap-3">
              <ScoreRing score={report.score.total} />
              <ul className="num min-w-0 flex-1 space-y-1.5 text-[12px]">
                {report.score.components.map((c) => (
                  <li key={c.id} title={c.detail}>
                    <div className="flex justify-between gap-2">
                      <span className="text-muted">{c.label}</span>
                      <span>
                        {Math.round(c.points)}
                        <span className="text-faint">/{c.maxPoints}</span>
                      </span>
                    </div>
                    <div aria-hidden className="mt-0.5 h-1 rounded-full bg-white/[0.07]">
                      <div className="h-1 rounded-full bg-mint" style={{ width: `${(c.points / Math.max(1, c.maxPoints)) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            {!ended ? <p className="mt-4 rounded-lg bg-white/[0.04] px-3 py-2 text-[12px] text-muted">This challenge is still in progress: the score and achievements are provisional.</p> : null}
            <ShareActions report={report} snapshot={snapshot?.dataUrl ?? null} />
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Block title="Before and after" kicker="Simulated scores, 0–100, from the start of this game to now.">
            <BeforeAfter report={report} />
          </Block>
          <Block title="Achievements" kicker={report.achievements.length ? `${report.achievements.length} earned` : 'None earned yet'}>
            {report.achievements.length === 0 ? (
              <p className="text-sm text-muted">Achievements reward balanced, efficient cities. Try finishing a challenge with budget to spare.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {report.achievements.map((a) => (
                  <li key={a.id} className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-2/60 p-3">
                    <Award aria-hidden className="mt-0.5 size-5 shrink-0 text-lavender" />
                    <div>
                      <p className="text-sm font-medium">{a.name}</p>
                      <p className="text-[12px] leading-snug text-muted">{a.description}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Block title="Money" kicker="Planning Credits (PC), a game currency.">
            <dl className="num grid grid-cols-2 gap-y-1.5 text-[13px]">
              <dt className="text-muted">Total spent</dt>
              <dd className="text-right font-medium">{formatPC(totalSpent)}</dd>
              <dt className="text-faint">· Construction</dt>
              <dd className="text-right text-muted">{formatPC(report.finances.constructionSpending)}</dd>
              <dt className="text-faint">· Upkeep</dt>
              <dd className="text-right text-muted">{formatPC(report.finances.maintenanceSpending)}</dd>
              <dt className="text-faint">· Simulated events</dt>
              <dd className="text-right text-muted">{formatPC(report.finances.eventCosts)}</dd>
              <dt className="text-muted">Income</dt>
              <dd className="text-right text-mint">+{formatPC(report.finances.income)}</dd>
              <dt className="text-muted">Refunds</dt>
              <dd className="text-right">{formatPC(report.finances.refunds)}</dd>
              <dt className="border-t border-line pt-1.5 text-muted">Remaining</dt>
              <dd className="border-t border-line pt-1.5 text-right font-medium">{report.finances.remainingBudget === null ? 'Unlimited' : formatPC(report.finances.remainingBudget)}</dd>
            </dl>
          </Block>
          <Block title="Infrastructure" kicker={`${report.infrastructure.total} improvement${report.infrastructure.total === 1 ? '' : 's'} built`}>
            {report.infrastructure.total === 0 ? (
              <p className="text-sm text-muted">Nothing built.</p>
            ) : (
              <>
                <ul className="num flex flex-wrap gap-1.5 text-[12px]">
                  {(Object.entries(report.infrastructure.byCategory) as [InfrastructureCategory, number][]).map(([c, n]) => (
                    <li key={c} className="rounded-md bg-white/5 px-2 py-1">
                      {CATEGORY_LABEL[c]} <span className="text-muted">×{n}</span>
                    </li>
                  ))}
                </ul>
                <ul tabIndex={0} aria-label="Everything built" className="mt-3 max-h-44 divide-y divide-line overflow-y-auto pr-1 text-[12px]">
                  {report.infrastructure.items.map((i) => (
                    <li key={i.id} className="num flex justify-between gap-2 py-1">
                      <span className="truncate">
                        {i.name}
                        {i.origin === 'blueprint' ? <span className="text-lavender"> · your design</span> : null}
                      </span>
                      <span className="shrink-0 text-faint">turn {i.builtTurn}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Block>
          <Block title="Objectives" kicker={report.mode === 'sandbox' ? 'The sandbox has none.' : `${report.completedObjectives.length} of ${report.objectives.length} met`}>
            <ul className="space-y-1.5 text-[13px]">
              {report.objectives.map((o) => {
                const Icon = o.met ? CheckCircle2 : o.failed ? XCircle : Circle;
                return (
                  <li key={o.id} className="flex items-start gap-2">
                    <Icon aria-hidden className={cx('mt-0.5 size-4 shrink-0', o.met ? 'text-mint' : o.failed ? 'text-pink' : 'text-faint')} />
                    <span>
                      {o.title} <span className="text-[11px] text-faint">{o.required ? 'required' : 'bonus'}</span>
                      <span className="sr-only">{o.met ? ', met' : o.failed ? ', failed' : ', not met'}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Block>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Block title="Key decisions" kicker="The choices that moved the simulated scores most.">
            <Decisions report={report} />
          </Block>
          <Block title="Your Workshop designs">
            {report.customDesigns.length === 0 ? (
              <p className="text-sm text-muted">No custom designs in this game.</p>
            ) : (
              <ul className="divide-y divide-line text-[13px]">
                {report.customDesigns.map((d) => (
                  <li key={`${d.blueprintId}@${d.version}`} className="num flex justify-between gap-2 py-2">
                    <span className="truncate">
                      {d.name} <span className="text-faint">v{d.version}</span>
                    </span>
                    <span className="shrink-0 text-muted">{d.built ? `${d.built} built · ${formatPC(d.constructionCost)} each` : 'not built'}</span>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </div>

        <NextSteps report={report} />

        <footer className="flex flex-col gap-3 border-t border-line pt-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl space-y-2">
            <SimulationDisclosure />
            <CreatorCredit />
          </div>
          <MapAttribution />
        </footer>
      </div>
    </main>
  );
}

function Block({ title, kicker, children }: { title: string; kicker?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="panel p-4 md:p-5">
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {kicker ? <p className="mt-0.5 text-[12px] text-muted">{kicker}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, score));
  return (
    <div role="img" aria-label={`City score ${Math.round(v)} out of 100`} className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="7" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-mint)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} className="score-ring" />
      </svg>
      <div aria-hidden className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="num font-display text-3xl font-semibold leading-none">{Math.round(v)}</p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-faint">score</p>
        </div>
      </div>
    </div>
  );
}

function BeforeAfter({ report }: { report: CityReport }) {
  return (
    <table className="num w-full text-[13px]">
      <caption className="sr-only">Simulated scores at the start and now</caption>
      <thead>
        <tr className="text-left text-[11px] text-faint">
          <th scope="col" className="pb-2 font-medium">
            Measure
          </th>
          <th scope="col" className="pb-2 text-right font-medium">
            Start
          </th>
          <th scope="col" className="hidden w-[38%] pb-2 sm:table-cell">
            <span className="sr-only">Chart</span>
          </th>
          <th scope="col" className="pb-2 text-right font-medium">
            Now
          </th>
          <th scope="col" className="pb-2 text-right font-medium">
            Change
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {METRICS.map((m) => {
          const from = report.initialMetrics[m.id as MetricId];
          const to = report.finalMetrics[m.id as MetricId];
          const d = report.metricChange[m.id as MetricId];
          return (
            <tr key={m.id}>
              <th scope="row" className="py-2 pr-2 text-left font-normal">
                <span className="flex items-center gap-1.5">
                  <m.icon aria-hidden className="size-4 shrink-0" style={{ color: m.color }} /> {m.label}
                </span>
              </th>
              <td className="py-2 text-right text-muted">{formatMetric(from)}</td>
              <td aria-hidden className="hidden px-3 py-2 sm:table-cell">
                <div className="relative h-3">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
                  <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full" style={{ left: `${Math.min(from, to)}%`, width: `${Math.max(0.5, Math.abs(to - from))}%`, background: m.color, opacity: 0.4 }} />
                  <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-muted bg-surface-1" style={{ left: `${from}%` }} />
                  <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${to}%`, background: m.color }} />
                </div>
              </td>
              <td className="py-2 text-right font-medium">{formatMetric(to)}</td>
              <td className={cx('py-2 text-right', d > 0 ? 'text-mint' : d < 0 ? 'text-pink' : 'text-muted')}>
                {d > 0 ? '▲ ' : d < 0 ? '▼ ' : ''}
                {formatDelta(d)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ShareActions({ report, snapshot }: { report: CityReport; snapshot: string | null }) {
  const plan = usePlan(report.region.id);
  const [busy, setBusy] = useState(false);
  const summary = useMemo(() => shareSummary(report), [report]);
  const [canShareFiles, setCanShareFiles] = useState(false);
  useEffect(() => {
    try {
      const probe = new File([new Blob()], 'probe.png', { type: 'image/png' });
      setCanShareFiles(typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  const card = () => renderShareCard(report, { snapshot, plan });
  const download = async () => {
    setBusy(true);
    try {
      const blob = await card();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = cardFileName(report);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast({ tone: 'success', title: 'Report card created', body: `Your browser is saving ${a.download}.` }, 4000);
    } catch (e) {
      toast({ tone: 'error', title: 'The report card could not be created', ...(e instanceof Error ? { body: e.message } : {}) });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      toast({ tone: 'success', title: 'Summary copied to the clipboard' }, 3000);
    } catch {
      toast({ tone: 'warning', title: 'Copying is blocked in this browser', body: 'Select the summary text below and copy it by hand.' });
      setShowText(true);
    }
  };
  const share = async () => {
    try {
      const blob = await card();
      const file = new File([blob], cardFileName(report), { type: 'image/png' });
      await navigator.share({ files: [file], title: 'My Civis city', text: summary });
      // The share sheet does not say whether anything was actually sent, so claim nothing more.
      toast({ tone: 'info', title: 'Share sheet closed' }, 2500);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast({ tone: 'error', title: 'Sharing did not work here', body: 'Download the card instead and share the file yourself.' });
    }
  };
  const [showText, setShowText] = useState(false);

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={Download} loading={busy} onClick={download}>
          Download report card
        </Button>
        <Button icon={ClipboardCopy} onClick={copy}>
          Copy summary
        </Button>
        {canShareFiles ? (
          <Button icon={Share2} onClick={share}>
            Share…
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-faint">The card is a PNG made in your browser. Nothing is uploaded and there is no public link.</p>
      <details open={showText} onToggle={(e) => setShowText(e.currentTarget.open)} className="mt-2 text-[12px]">
        <summary className="min-h-9 cursor-pointer py-2 text-muted hover:text-ink">Summary text</summary>
        <pre className="whitespace-pre-wrap rounded-lg bg-white/[0.04] p-3 font-sans text-[12px] leading-relaxed text-ink">{summary}</pre>
      </details>
    </div>
  );
}

function NextSteps({ report }: { report: CityReport }) {
  const engine = useEngine();
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    const r = await startGame(engine, report.mode === 'scenario' && report.scenario ? { mode: 'scenario', scenarioId: report.scenario.id, difficulty: report.difficulty } : { mode: 'sandbox', regionId: report.region.id, unlimitedBudget: true });
    setBusy(false);
    if (r.ok) navigate('/play');
    else toast({ tone: 'error', title: 'The game could not start', body: presentErrors(r.errors).headline });
  };
  return (
    <section aria-label="What next" className="panel flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-5">
      <p className="text-sm text-muted">{report.status === 'active' ? 'Keep building, or start over with what you learned.' : 'Try again with what you learned, or take on another district.'}</p>
      <div className="flex flex-wrap gap-2">
        <LinkButton href={href('/play')} icon={MapIcon}>
          Back to the city
        </LinkButton>
        <LinkButton href={href('/scenarios')}>Back to scenarios</LinkButton>
        <Button variant="build" icon={RotateCcw} loading={busy} onClick={again}>
          Play again
        </Button>
      </div>
    </section>
  );
}
