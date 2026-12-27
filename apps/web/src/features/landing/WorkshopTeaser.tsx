import { lazy, Suspense, useMemo, useRef } from 'react';
import type { BlueprintComponentRef } from '@civis/engine';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { webglAvailable } from '../../scene/quality.ts';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import { formatPC } from '../../utilities/format.ts';
import { cx } from '../../utilities/cx.ts';
import { useInView } from '../../hooks/use-in-view.ts';

/** The 3D model loads when it scrolls into view; the text beside it never waits for it. */
const TeaserCanvas = lazy(() => import('./TeaserCanvas.tsx').catch(() => ({ default: () => <></> })));

/** A real Workshop design, built from the engine's own catalogue. */
const BASE = 'base-bus-station';
const PARTS: readonly BlueprintComponentRef[] = [
  { componentId: 'mat-recycled', count: 1 },
  { componentId: 'roof-solar-ready', count: 1 },
  { componentId: 'energy-solar', count: 1 },
  { componentId: 'energy-battery', count: 1 },
  { componentId: 'access-ramp', count: 1 },
  { componentId: 'amenity-shade-trees', count: 1 },
];

export function WorkshopTeaser({ className }: { className?: string }) {
  const engine = useEngine();
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, '0px');
  const reduced = useReducedMotion();
  const supported = useMemo(() => webglAvailable(), []);
  const stats = useMemo(() => engine.calculateBlueprintStats({ baseId: BASE, components: PARTS }), [engine]);
  const catalog = useMemo(() => engine.getWorkshopCatalog(), [engine]);
  const footprint = useMemo(() => ({ width: stats.footprint.width, depth: stats.footprint.depth }), [stats.footprint.width, stats.footprint.depth]);
  const name = (id: string) => catalog.components.find((c) => c.id === id)?.name ?? id;
  const base = catalog.bases.find((b) => b.id === BASE);

  return (
    <div className={cx('grid gap-5 md:grid-cols-[1.1fr_1fr] md:items-center', className)}>
      <div ref={box} className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-line bg-[radial-gradient(90%_80%_at_50%_40%,#20263a_0%,#14171f_70%)]">
        {supported && inView ? (
          <Suspense fallback={null}>
            <TeaserCanvas baseId={BASE} footprint={footprint} components={PARTS} animate={!reduced} />
          </Suspense>
        ) : null}
        <p className="absolute bottom-3 left-3 rounded-lg bg-midnight/70 px-2.5 py-1 text-[11px] text-muted backdrop-blur">Exploded view · a design made in the Workshop</p>
      </div>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-lavender">Infrastructure Workshop</p>
        <h3 className="mt-2 font-display text-2xl font-semibold">Design it part by part</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Start from a {base?.name.toLowerCase() ?? 'base'}, then add materials, a solar roof, storage, step-free access and shade. Every part changes the cost and the simulated effect before you place it in the city.
        </p>
        <ul aria-label="Parts in this design" className="mt-4 flex flex-wrap gap-1.5">
          {[base?.name ?? 'Base', ...PARTS.map((p) => name(p.componentId))].map((n) => (
            <li key={n} className="rounded-full border border-line bg-white/[0.03] px-2.5 py-1 text-[12px] text-ink">
              {n}
            </li>
          ))}
        </ul>
        <dl className="num mt-4 grid grid-cols-3 gap-2 text-[12px]">
          <div className="rounded-xl border border-line p-2.5">
            <dt className="text-faint">Cost</dt>
            <dd className="mt-0.5 text-sm text-ink">{formatPC(stats.constructionCost)}</dd>
          </div>
          <div className="rounded-xl border border-line p-2.5">
            <dt className="text-faint">Sustainability</dt>
            <dd className="mt-0.5 text-sm text-mint">{Math.round(stats.sustainabilityScore)}/100</dd>
          </div>
          <div className="rounded-xl border border-line p-2.5">
            <dt className="text-faint">Accessibility</dt>
            <dd className="mt-0.5 text-sm text-lavender">{Math.round(stats.accessibilityScore)}/100</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
