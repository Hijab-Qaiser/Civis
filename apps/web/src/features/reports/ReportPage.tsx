import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CityReport, GameState } from '@civis/engine';
import { Copy, Download, RotateCcw, Share2 } from 'lucide-react';
import { RequireGame } from '../../components/RequireGame.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { CreatorCredit, MapAttribution, SimulationDisclosure } from '../../components/Attribution.tsx';
import { Button, LinkButton } from '../../design-system/Button.tsx';
import { useEngine, useEngineRead } from '../../engine-adapter/engine-context.tsx';
import { startGame } from '../../engine-adapter/session.ts';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { humanize } from '../../scene/feature-index.ts';
import { gameKey, useRecords } from '../../stores/records.ts';
import { toast } from '../../stores/toasts.ts';
import { href, navigate } from '../../routes/router.ts';
import { ChangeTable } from '../analytics/ChangeTable.tsx';
import { DecisionsFold, DesignsFold, FinancesFold, GoalsFold, InfrastructureFold } from '../analytics/details.tsx';
import { regionPicture } from '../scenarios/region-pictures.ts';
import { CityPicture, useCityPictures } from './CityPicture.tsx';
import { CARD_HEIGHT, CARD_WIDTH, cardFileName, renderShareCard, shareSummary, statusText } from './share-card.ts';

/** Final city report: the city before and after, its score, and a card to share. */
export default function ReportPage() {
  return <RequireGame what="its report">{(state) => <Report state={state} />}</RequireGame>;
}

function Report({ state }: { state: GameState }) {
  const report = useEngineRead((e) => {
    const r = e.generateCityReport();
    return r.ok ? r.value : null;
  });
  const objectives = useEngineRead((e) => {
    const r = e.getObjectiveProgress();
    return r.ok ? r.value : [];
  });
  const sim = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value : null;
  });
  const key = gameKey(state);
  const pictures = useCityPictures(state);
  useEffect(() => {
    if (report && report.status !== 'active') useRecords.getState().recordReport(report, key);
  }, [report, key]);
  if (!report) return null;

  return (
    <main id="main" tabIndex={-1} className="min-h-full pb-16 outline-none">
      <PageHeader
        title={report.scenario?.name ?? 'Sandbox'}
        note={
          <p className="num">
            <span className={report.status === 'failed' ? 'text-pink' : report.status === 'completed' ? 'text-mint' : undefined}>{statusText(report)}</span> · {report.region.name}
            {report.mode === 'scenario' ? ` · ${humanize(report.difficulty)}` : ''} · Turn {report.turn}
          </p>
        }
        back="/play"
        backLabel="Back to the city"
        actions={
          <LinkButton href={href('/impact')} size="sm" variant="ghost">
            Impact
          </LinkButton>
        }
      />
      <div className="mx-auto mt-8 max-w-[1440px] px-5 md:mt-12 md:px-12">
        <CityPicture state={state} regionName={report.region.name} className="aspect-[4/5] sm:aspect-[16/9] lg:aspect-[21/9]" />

        <div className="mt-14 grid gap-x-20 gap-y-16 md:mt-20 lg:grid-cols-2">
          <Score report={report} />
          <ShareCard report={report} picture={pictures?.after ?? regionPicture(report.region.id)} />
        </div>

        <section aria-label="Before and after" className="mt-20 md:mt-28">
          <h2 className="text-2xl md:text-3xl">Before and after</h2>
          <div className="mt-6 md:mt-8">
            <ChangeTable report={report} />
          </div>
        </section>

        {report.achievements.length > 0 ? (
          <section aria-label="Achievements" className="mt-20 md:mt-28">
            <h2 className="text-2xl md:text-3xl">Achievements</h2>
            <ul className="mt-6 grid gap-x-12 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
              {report.achievements.map((a) => (
                <li key={a.id}>
                  <p className="font-medium text-lavender">{a.name}</p>
                  <p className="mt-1 text-sm leading-snug text-muted">{a.description}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-20 grid items-start gap-x-12 md:mt-28 lg:grid-cols-2">
          <div>
            <GoalsFold objectives={objectives} />
            <FinancesFold report={report} />
          </div>
          <div>
            <InfrastructureFold report={report} sim={sim} />
            <DecisionsFold report={report} />
            <DesignsFold report={report} />
          </div>
        </div>

        <NextSteps report={report} />

        <footer className="mt-16 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="max-w-lg space-y-2">
            <SimulationDisclosure />
            <CreatorCredit />
          </div>
          <MapAttribution className="-ml-1.5 self-start md:self-auto" />
        </footer>
      </div>
    </main>
  );
}

function Score({ report }: { report: CityReport }) {
  const total = Math.round(report.score.total);
  return (
    <section aria-label="Result">
      <div role="img" aria-label={`City score ${total} out of 100`}>
        <p aria-hidden className="num statement -ml-1.5 text-[clamp(8rem,17vw,15rem)] leading-[0.8]!">
          {total}
          <span className="ml-3 text-2xl tracking-normal text-faint">/ 100</span>
        </p>
      </div>
      {report.status === 'active' ? <p className="mt-6 text-sm text-muted">Provisional until the challenge ends.</p> : null}
      <ul className="num mt-10 space-y-3.5">
        {report.score.components.map((c) => (
          <li key={c.id} title={c.detail}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted">{c.label}</span>
              <span>
                {Math.round(c.points)}
                <span className="text-faint"> / {c.maxPoints}</span>
              </span>
            </div>
            <div aria-hidden className="mt-1.5 h-0.5 bg-ink/10">
              <div className="h-0.5 bg-mint" style={{ width: `${(c.points / Math.max(1, c.maxPoints)) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShareCard({ report, picture }: { report: CityReport; picture: string | null }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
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

  const card = useCallback(() => renderShareCard(report, { picture }), [report, picture]);
  // The card itself is the preview: what is shown here is exactly the file that is saved.
  useEffect(() => {
    let url: string | null = null;
    let live = true;
    card().then(
      (blob) => {
        if (live) setPreview((url = URL.createObjectURL(blob)));
      },
      () => undefined, // Downloading reports the problem; the page works without the preview.
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card]);

  const download = async () => {
    setBusy(true);
    try {
      const url = URL.createObjectURL(await card());
      const a = document.createElement('a');
      a.href = url;
      a.download = cardFileName(report);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast({ tone: 'success', title: 'Report card created' }, 4000);
    } catch (e) {
      toast({ tone: 'error', title: 'The report card could not be created', ...(e instanceof Error ? { body: e.message } : {}) });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      toast({ tone: 'success', title: 'Summary copied' }, 3000);
    } catch {
      toast({ tone: 'warning', title: 'Copying is blocked in this browser', body: 'Select the summary text and copy it by hand.' });
      setShowText(true);
    }
  };
  const share = async () => {
    try {
      const file = new File([await card()], cardFileName(report), { type: 'image/png' });
      await navigator.share({ files: [file], title: 'My Civis city', text: summary });
      // The share sheet does not say whether anything was actually sent, so claim nothing more.
      toast({ tone: 'info', title: 'Share sheet closed' }, 2500);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast({ tone: 'error', title: 'Sharing did not work here', body: 'Download the card and share the file yourself.' });
    }
  };

  return (
    <section aria-label="Report card" className="self-end">
      <div className="overflow-hidden rounded-2xl bg-surface-1 shadow-panel" style={{ aspectRatio: `${CARD_WIDTH} / ${CARD_HEIGHT}` }}>
        {preview ? <img src={preview} alt="Your report card, with the city, its score and its three largest changes" width={CARD_WIDTH} height={CARD_HEIGHT} className="size-full" /> : null}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" icon={Download} loading={busy} onClick={download}>
          Download card
        </Button>
        {canShareFiles ? (
          <Button icon={Share2} onClick={share}>
            Share
          </Button>
        ) : null}
        <Button icon={Copy} onClick={copy}>
          Copy summary
        </Button>
      </div>
      <p className="mt-3 text-[12px] text-faint">Made in your browser. Nothing is uploaded.</p>
      <details open={showText} onToggle={(e) => setShowText(e.currentTarget.open)} className="disclosure mt-1 text-[13px] text-muted">
        <summary className="hover:text-ink">Summary text</summary>
        <pre className="whitespace-pre-wrap pb-2 font-sans leading-relaxed text-ink">{summary}</pre>
      </details>
    </section>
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
    <section aria-label="What next" className="mt-20 flex flex-wrap gap-2 md:mt-28">
      <Button variant="primary" icon={RotateCcw} loading={busy} onClick={again}>
        Play again
      </Button>
      <LinkButton href={href('/scenarios')}>Challenges</LinkButton>
      <LinkButton href={href('/play')} variant="ghost">
        Back to city
      </LinkButton>
    </section>
  );
}
