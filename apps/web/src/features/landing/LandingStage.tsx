import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { CivisEngine, RegionRenderData } from '@civis/engine';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { loadManifestOnce } from '../../engine-adapter/session.ts';
import { PROFILES, resolveTier, webglAvailable } from '../../scene/quality.ts';
import { useInView } from '../../hooks/use-in-view.ts';
import { useSettings } from '../../stores/settings.ts';
import { cx } from '../../utilities/cx.ts';
import heroTall from '../../assets/renders/hero-tall.webp';
import heroWide from '../../assets/renders/hero-wide.webp';
import { RegionPlan } from '../scenarios/RegionPlan.tsx';
import type { Shot } from './shots.ts';
import type { StageInput } from './StageCanvas.tsx';

const loadCanvas = () => import('./StageCanvas.tsx');
const StageCanvas = lazy(() => loadCanvas().catch(() => ({ default: () => <></> })));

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

const FADE_MS = 380;

/**
 * The stage behind the landing page: a real mapped corner of Lahore as a lit 3D model. One canvas
 * serves every chapter; when a chapter needs another region the picture dips to black, the region
 * is swapped, and it returns. Without WebGL the same area is drawn as a plan.
 */
export function LandingStage({ shots, chapter, input, moving, reduced }: { shots: readonly Shot[]; chapter: number; input: RefObject<StageInput>; moving: boolean; reduced: boolean }) {
  const engine = useEngine();
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const supported = useMemo(() => webglAvailable(), []);
  const setting = useSettings((s) => s.graphicsQuality);
  const quality = PROFILES[setting === 'auto' ? resolveTier('auto') : setting];
  const shot = shots[chapter] as Shot;
  const wanted = shot.regionId;
  const [data, setData] = useState<RegionRenderData | null>(null);
  const [visible, setVisible] = useState(false);
  const wantedRef = useRef(wanted);
  wantedRef.current = wanted;

  useEffect(() => {
    if (supported) void loadCanvas().catch(() => undefined);
  }, [supported]);

  useEffect(() => {
    if (data?.region.regionId === wanted) {
      setVisible(true);
      return;
    }
    let live = true;
    setVisible(false);
    const faded = new Promise<void>((r) => window.setTimeout(r, data && !reduced ? FADE_MS : 0));
    void Promise.all([loadRenderData(engine, wanted), faded]).then(([d]) => live && d && setData(d));
    return () => {
      live = false;
    };
  }, [engine, wanted, data, reduced]);

  // Have the next chapter's map ready before it is needed.
  const next = shots[chapter + 1]?.regionId;
  useEffect(() => {
    if (visible && next && next !== wanted) void loadRenderData(engine, next);
  }, [engine, visible, next, wanted]);

  const onShown = useCallback((id: string) => {
    if (id === wantedRef.current) setVisible(true);
  }, []);

  const current = data?.region.regionId === wanted;
  return (
    <div ref={box} className="absolute inset-0" data-stage={visible && current ? wanted : 'loading'}>
      {supported && !data && chapter === 0 ? (
        /* A still of the same scene until the live one is ready, so the page never opens empty. */
        <picture aria-hidden>
          <source media="(max-aspect-ratio: 9/10)" srcSet={heroTall} />
          <img src={heroWide} alt="" className="absolute inset-0 size-full object-cover" />
        </picture>
      ) : null}
      {supported ? (
        data && inView ? (
          <div className={cx('absolute inset-0 transition-opacity ease-civis', visible && current ? 'opacity-100 duration-1000' : 'opacity-0 duration-300')}>
            <Suspense fallback={null}>
              <StageCanvas data={data} shots={shots} input={input} ambient={current ? shot.ambient : (shots.find((s) => s.regionId === data.region.regionId) ?? shot).ambient} quality={quality} moving={moving && inView && !reduced} reduced={reduced} onShown={onShown} />
            </Suspense>
          </div>
        ) : null
      ) : (
        <RegionPlan regionId={wanted} className="absolute inset-0 opacity-60" />
      )}
      {/* The text needs a quiet ground: left on wide screens, below on tall ones. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,var(--color-midnight)_22%,rgb(19_17_16/0.72)_44%,transparent_64%)] md:bg-[linear-gradient(to_right,rgb(19_17_16/0.92),rgb(19_17_16/0.62)_30%,transparent_56%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-midnight/80 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-midnight to-transparent" />
    </div>
  );
}
