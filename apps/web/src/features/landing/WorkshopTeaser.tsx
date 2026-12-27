import { lazy, Suspense, useMemo, useRef } from 'react';
import type { BlueprintComponentRef } from '@civis/engine';
import { ArrowRight } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { webglAvailable } from '../../scene/quality.ts';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import { useInView } from '../../hooks/use-in-view.ts';
import { href } from '../../routes/router.ts';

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

/** A design from the Workshop that comes together as it scrolls into place. */
export function WorkshopTeaser() {
  const engine = useEngine();
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, '100px');
  const reduced = useReducedMotion();
  const supported = useMemo(() => webglAvailable(), []);
  const stats = useMemo(() => engine.calculateBlueprintStats({ baseId: BASE, components: PARTS }), [engine]);
  const footprint = useMemo(() => ({ width: stats.footprint.width, depth: stats.footprint.depth }), [stats.footprint.width, stats.footprint.depth]);

  return (
    <section aria-labelledby="workshop-heading" className="relative mx-auto flex max-w-[1440px] flex-col-reverse md:block md:h-svh">
      <div ref={box} role="img" aria-label="A bus station from the Workshop, shown part by part" className="relative h-[62svh] md:absolute md:inset-0 md:h-auto">
        {supported && inView ? (
          <Suspense fallback={null}>
            <TeaserCanvas baseId={BASE} footprint={footprint} components={PARTS} box={box} still={reduced} />
          </Suspense>
        ) : null}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(var(--color-midnight),transparent_22%,transparent_78%,var(--color-midnight))]" />
      </div>
      <div className="relative flex flex-col justify-center px-5 pt-24 md:pointer-events-none md:h-full md:px-12 md:pt-0">
        <h2 id="workshop-heading" className="statement text-[clamp(2.75rem,5.6vw,5.25rem)]">
          <span className="block text-muted">Design it</span> your way.
        </h2>
        <p className="mt-4 max-w-xs text-muted">Build your own infrastructure, part by part.</p>
        <a href={href('/scenarios')} className="group pointer-events-auto mt-6 inline-flex min-h-11 items-center gap-2 self-start font-medium">
          Start a city <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
        </a>
      </div>
    </section>
  );
}
