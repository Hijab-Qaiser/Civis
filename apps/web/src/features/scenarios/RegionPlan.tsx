import { useEffect, useState } from 'react';
import type { CivisEngine, RegionFile, RegionRenderData } from '@civis/engine';
import { useEngine } from '../../engine-adapter/engine-context.tsx';
import { loadManifestOnce } from '../../engine-adapter/session.ts';
import { cx } from '../../utilities/cx.ts';

const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link']);
const MINOR = new Set(['tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'busway']);

export interface PlanPaths {
  readonly viewBox: string;
  readonly size: number;
  readonly buildings: string;
  readonly greens: string;
  readonly water: string;
  readonly waterways: string;
  readonly major: string;
  readonly minor: string;
  readonly hotspots: readonly { x: number; z: number; r: number }[];
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

function ringPath(ring: readonly number[]): string {
  if (ring.length < 6) return '';
  let d = `M${f(ring[0] as number)} ${f(ring[1] as number)}`;
  for (let i = 2; i < ring.length; i += 2) d += `L${f(ring[i] as number)} ${f(ring[i + 1] as number)}`;
  return `${d}Z`;
}

function linePath(line: readonly number[]): string {
  let d = `M${f(line[0] as number)} ${f(line[1] as number)}`;
  for (let i = 2; i < line.length; i += 2) d += `L${f(line[i] as number)} ${f(line[i + 1] as number)}`;
  return d;
}

const polys = (features: readonly { polygons: readonly (readonly (readonly number[])[])[] }[]) => features.map((ft) => ft.polygons.map((p) => p.map(ringPath).join('')).join('')).join('');

/**
 * A plan of the real mapped region (buildings, roads, parks, water) as SVG paths: a genuine
 * preview drawn from the dataset, north up (local x east, z south = SVG y down).
 */
export function planPaths(region: RegionFile, hotspots: RegionRenderData['floodHotspots'] = []): PlanPaths {
  const b = region.bounds.local;
  const roads = region.roads.filter((r) => !r.tunnel);
  return {
    viewBox: `${f(b.minX)} ${f(b.minZ)} ${f(b.maxX - b.minX)} ${f(b.maxZ - b.minZ)}`,
    size: Math.max(b.maxX - b.minX, b.maxZ - b.minZ),
    buildings: polys(region.buildings),
    greens: polys(region.greenAreas),
    water: polys(region.waterAreas),
    waterways: region.waterways.filter((w) => !w.tunnel).map((w) => linePath(w.polyline)).join(''),
    major: roads.filter((r) => MAJOR.has(r.roadClass)).map((r) => linePath(r.polyline)).join(''),
    minor: roads.filter((r) => MINOR.has(r.roadClass)).map((r) => linePath(r.polyline)).join(''),
    hotspots: hotspots.map((h) => ({ x: h.x, z: h.z, r: h.radiusM })),
  };
}

const cache = new WeakMap<CivisEngine, Map<string, Promise<PlanPaths | null>>>();

/** Loads the region (cached by the engine; never replaces the active game) and builds its plan. */
export function loadPlan(engine: CivisEngine, regionId: string): Promise<PlanPaths | null> {
  let m = cache.get(engine);
  if (!m) cache.set(engine, (m = new Map()));
  let p = m.get(regionId);
  if (!p) {
    p = (async () => {
      const man = await loadManifestOnce(engine);
      if (!man.ok) return null;
      const loaded = await engine.loadRegion(regionId);
      if (!loaded.ok) return null;
      const g = engine.getRegionGeometry(regionId);
      return g.ok ? planPaths(g.value.region, g.value.floodHotspots) : null;
    })();
    m.set(regionId, p);
    void p.then((v) => {
      if (!v) m.delete(regionId);
    });
  }
  return p;
}

export function usePlan(regionId: string | null): PlanPaths | null {
  const engine = useEngine();
  const [plan, setPlan] = useState<PlanPaths | null>(null);
  useEffect(() => {
    if (!regionId) return;
    let live = true;
    void loadPlan(engine, regionId).then((p) => live && setPlan(p));
    return () => {
      live = false;
    };
  }, [engine, regionId]);
  return plan;
}

export type PlanEmphasis = 'green' | 'water' | 'roads' | 'none';

/** What each scenario's preview highlights. */
export const EMPHASIS: Record<string, PlanEmphasis> = { 'clean-air': 'green', floodproof: 'water', gridlock: 'roads' };

/** The region plan. Decorative where a text description is given next to it. */
export function RegionPlan({ regionId, emphasis = 'none', accent = 'var(--color-mint)', label, className }: { regionId: string | null; emphasis?: PlanEmphasis; accent?: string; label?: string; className?: string }) {
  const plan = usePlan(regionId);
  const w = plan ? plan.size / 900 : 1; // stroke scale: ~1 px per 900 m-wide preview pixel budget
  return (
    <div className={cx('relative overflow-hidden bg-[#161924]', className)}>
      {plan ? (
        <svg viewBox={plan.viewBox} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
          <rect x="-1e5" y="-1e5" width="2e5" height="2e5" fill="#171a25" />
          <path d={plan.greens} fill={emphasis === 'green' ? accent : '#5f7a57'} opacity={emphasis === 'green' ? 0.55 : 0.35} />
          <path d={plan.water} fill={emphasis === 'water' ? accent : '#4f6f91'} opacity={0.6} />
          <path d={plan.waterways} fill="none" stroke={emphasis === 'water' ? accent : '#4f6f91'} strokeWidth={4 * w} opacity={0.7} />
          <path d={plan.minor} fill="none" stroke="#3b4050" strokeWidth={2.6 * w} strokeLinecap="round" strokeLinejoin="round" />
          <path d={plan.major} fill="none" stroke={emphasis === 'roads' ? accent : '#5b6173'} strokeWidth={(emphasis === 'roads' ? 6 : 5) * w} strokeLinecap="round" strokeLinejoin="round" opacity={emphasis === 'roads' ? 0.9 : 1} />
          <path d={plan.buildings} fill="#d9cfbd" opacity={0.82} />
          {emphasis === 'water'
            ? plan.hotspots.map((h, i) => (
                <g key={i}>
                  <circle cx={h.x} cy={h.z} r={h.r} fill={accent} opacity={0.18} />
                  <circle cx={h.x} cy={h.z} r={h.r} fill="none" stroke={accent} strokeWidth={2.5 * w} opacity={0.8} />
                </g>
              ))
            : null}
        </svg>
      ) : (
        <div aria-hidden className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_50%_45%,rgb(255_255_255/0.05),transparent_65%)]" />
      )}
    </div>
  );
}
