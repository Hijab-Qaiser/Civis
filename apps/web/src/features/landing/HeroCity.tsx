import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { CivisEngine, RegionRenderData } from '@civis/engine';
import { Pause, Play } from 'lucide-react';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { loadManifestOnce, useManifest } from '../../engine-adapter/session.ts';
import { PROFILES, resolveTier, SCENE_BACKGROUND, webglAvailable } from '../../scene/quality.ts';
import { useInView } from '../../hooks/use-in-view.ts';
import { useSettings } from '../../stores/settings.ts';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import { RegionPlan } from '../scenarios/RegionPlan.tsx';
import { cx } from '../../utilities/cx.ts';

/**
 * Three.js loads after the page is readable; until then (or if it fails to load) the plan of the
 * same area stays visible.
 */
const loadHeroCanvas = () => import('./HeroCanvas.tsx');
const HeroCanvas = lazy(() => loadHeroCanvas().catch(() => ({ default: () => <></> })));

const regionCache = new WeakMap<CivisEngine, Map<string, Promise<RegionRenderData | null>>>();

/** Loads a region's render data without starting a game (the engine caches regions). */
function loadRenderData(engine: CivisEngine, regionId: string): Promise<RegionRenderData | null> {
  let m = regionCache.get(engine);
  if (!m) regionCache.set(engine, (m = new Map()));
  let p = m.get(regionId);
  if (!p) {
    p = (async () => {
      if (!(await loadManifestOnce(engine)).ok) return null;
      if (!(await engine.loadRegion(regionId)).ok) return null;
      const g = engine.getRegionGeometry(regionId);
      return g.ok ? g.value : null;
    })();
    m.set(regionId, p);
    void p.then((v) => !v && m.delete(regionId));
  }
  return p;
}

/**
 * The landing hero: a real OpenStreetMap-mapped corner of Lahore as a slowly turning 3D
 * miniature. Before the model loads (or without WebGL) the same area shows as a plan.
 */
export function HeroCity({ className }: { className?: string }) {
  const engine = useEngine();
  const manifest = useManifest();
  const regions = manifest.status === 'ready' ? manifest.value.regions : [];
  const [regionId, setRegionId] = useState('gulberg-liberty');
  const [data, setData] = useState<RegionRenderData | null>(null);
  const [ready, setReady] = useState(false);
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const supported = useMemo(() => webglAvailable(), []);
  const setting = useSettings((s) => s.graphicsQuality);
  const quality = PROFILES[setting === 'auto' ? resolveTier('auto') : setting];

  // Fetch the 3D code alongside the map data, once the page itself has been shown.
  useEffect(() => {
    if (supported) void loadHeroCanvas().catch(() => undefined);
  }, [supported]);

  useEffect(() => {
    let live = true;
    setReady(false);
    void loadRenderData(engine, regionId).then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [engine, regionId]);

  const name = regions.find((r) => r.regionId === regionId)?.name ?? data?.region.name ?? 'Lahore';
  const spinning = inView && !paused && !reduced;
  const showCanvas = supported && data && data.region.regionId === regionId && inView;

  return (
    <div ref={box} className={cx('relative', className)}>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[22px] border border-line shadow-[0_40px_120px_-40px_rgb(0_0_0/0.8)]" style={{ background: SCENE_BACKGROUND }}>
        <RegionPlan regionId={regionId} className={cx('absolute inset-0 transition-opacity duration-700', ready && showCanvas ? 'opacity-0' : 'opacity-100')} />
        {showCanvas ? (
          <div className={cx('absolute inset-0 transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0')}>
            <Suspense fallback={null}>
              <HeroCanvas data={data} quality={quality} spinning={spinning} onReady={() => setReady(true)} />
            </Suspense>
          </div>
        ) : null}
        {/* Tilt-shift: soft focus at the top and bottom edges, like a photographed model. */}
        <div aria-hidden className="tilt-shift pointer-events-none absolute inset-0" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_40%,transparent_55%,rgb(16_18_25/0.65)_100%)]" />
        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <p className="rounded-lg bg-midnight/70 px-2.5 py-1.5 text-[11px] leading-snug text-muted backdrop-blur">
            <span className="text-ink">{name}, Lahore</span> · real streets and buildings from OpenStreetMap
            <span className="block text-faint">Moving vehicles are decorative.</span>
          </p>
          {supported && !reduced ? (
            <button
              type="button"
              aria-pressed={paused}
              onClick={() => setPaused((p) => !p)}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-midnight/70 text-muted backdrop-blur hover:text-ink"
              aria-label={paused ? 'Resume the rotating view' : 'Pause the rotating view'}
            >
              {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
            </button>
          ) : null}
        </div>
      </div>
      {regions.length > 1 ? (
        <div role="radiogroup" aria-label="Region shown in the preview" className="mt-3 flex flex-wrap justify-center gap-1.5">
          {regions.map((r) => (
            <button
              key={r.regionId}
              type="button"
              role="radio"
              aria-checked={r.regionId === regionId}
              onClick={() => setRegionId(r.regionId)}
              className="min-h-11 rounded-full border border-line px-3.5 text-[12px] text-muted transition-colors hover:text-ink aria-checked:border-mint/50 aria-checked:bg-mint/10 aria-checked:text-ink"
            >
              {r.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
