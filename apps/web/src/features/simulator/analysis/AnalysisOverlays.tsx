import type { ReactNode } from 'react';
import type { GameState, RegionRenderData } from '@civis/engine';
import { Building2, Bus, Droplets, Radar, X, type LucideIcon } from 'lucide-react';
import { useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { IconButton } from '../../../design-system/Button.tsx';
import { useMapUi, type AnalysisMode } from '../../../stores/map-ui.ts';
import { CATEGORY_COLORS, coverageOf, exposureColor, exposureLabel, transportData } from '../../../scene/geometry/analysis.ts';
import { formatDistance, formatShare } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';
import { useMemo } from 'react';

export const ANALYSIS_MODES: readonly { id: AnalysisMode; label: string; short: string; icon: LucideIcon; provenance: 'Simulated' | 'Mapped' | 'Game data' }[] = [
  { id: 'flood', label: 'Flood hotspots', short: 'Flood', icon: Droplets, provenance: 'Simulated' },
  { id: 'coverage', label: 'Intervention coverage', short: 'Coverage', icon: Radar, provenance: 'Simulated' },
  { id: 'eligibility', label: 'Where you can build', short: 'Build areas', icon: Building2, provenance: 'Game data' },
  { id: 'transport', label: 'Transport network', short: 'Transport', icon: Bus, provenance: 'Mapped' },
];

/** Chip bar for choosing one analysis overlay (or none). */
export function AnalysisBar({ className }: { className?: string }) {
  const mode = useMapUi((s) => s.analysis);
  const set = useMapUi((s) => s.setAnalysis);
  return (
    <div role="radiogroup" aria-label="Analysis overlay" className={cx('panel flex overflow-x-auto rounded-full! p-1 [scrollbar-width:none]', className)}>
      {ANALYSIS_MODES.map((m) => {
        const on = mode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => set(on ? null : m.id)}
            className={cx('flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] md:px-4 transition-colors', on ? 'bg-ink/[0.13] text-ink' : 'text-muted hover:bg-ink/[0.07] hover:text-ink')}
          >
            <m.icon aria-hidden className="size-4 max-md:hidden" strokeWidth={1.7} />
            {m.short}
          </button>
        );
      })}
    </div>
  );
}

function Key({ color, children, ring = false }: { color: string; children: ReactNode; ring?: boolean }) {
  return (
    <li className="flex items-start gap-2 text-[12px] leading-snug text-ink">
      <span aria-hidden className="mt-0.5 inline-block size-3 shrink-0 rounded-full" style={ring ? { border: `2px solid ${color}` } : { background: color }} />
      <span>{children}</span>
    </li>
  );
}

function FloodLegend() {
  const hotspots = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value.floodHotspots : [];
  });
  return (
    <>
      <p className="text-[12px] text-muted">A hypothetical storm. Not a flood forecast.</p>
      <ul className="mt-2 space-y-1">
        <Key color={exposureColor(0)}>Copes (under 20% floods)</Key>
        <Key color={exposureColor(0.3)}>Partly flooded (20–50%)</Key>
        <Key color={exposureColor(0.7)}>Floods (50% or more)</Key>
      </ul>
      <ol aria-label="Simulated hotspots" className="num mt-2 divide-y divide-line border-t border-line text-[12px]">
        {hotspots.map((h, i) => (
          <li key={h.id} className="flex items-baseline justify-between gap-2 py-1">
            <span className="whitespace-nowrap text-muted">Hotspot {i + 1}</span>
            <span className="text-right">
              {formatShare(h.exposure)} of runoff <span className="text-faint">· {exposureLabel(h.exposure).toLowerCase()}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function CoverageLegend({ state, data }: { state: GameState; data: RegionRenderData }) {
  const coverage = useEngineRead((e, s) => {
    const cs = e.getChangeSet();
    if (!s || !cs.ok) return null;
    return coverageOf(s, data.region, cs.value, new Map(e.getInfrastructureCatalog().map((c) => [c.definition.id, c.definition])));
  }, [data]);
  if (!coverage) return null;
  return (
    <>
      <p className="text-[12px] text-muted">How far each item reaches.</p>
      <ul className="mt-2 space-y-1">
        <Key color={CATEGORY_COLORS.environment} ring>
          Environment and energy
        </Key>
        <Key color={CATEGORY_COLORS.transportation} ring>
          Transport and water
        </Key>
        <Key color={CATEGORY_COLORS.accessibility} ring>
          Accessibility and public facilities
        </Key>
      </ul>
      {state.infrastructure.length === 0 ? (
        <p className="mt-2 text-[12px] text-faint">Nothing built yet.</p>
      ) : (
        <ul tabIndex={0} aria-label="Reach of your infrastructure" className="num mt-2 max-h-36 divide-y divide-line overflow-y-auto border-t border-line text-[12px]">
          {coverage.circles.map((c) => (
            <li key={c.id} className="flex justify-between gap-2 py-1">
              <span className="truncate text-muted">{c.name}</span>
              <span>{formatDistance(c.radiusM)}</span>
            </li>
          ))}
          {coverage.regionWide.map((c) => (
            <li key={c.id} className="flex justify-between gap-2 py-1">
              <span className="truncate text-muted">{c.name}</span>
              <span>whole area</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function EligibilityLegend() {
  return (
    <>
      <p className="text-[12px] text-muted">Upgrades go on mapped roads, roofs and stops.</p>
      <ul className="mt-2 space-y-1">
        <Key color="#b5dfca">Build sites (fictional)</Key>
        <Key color="#f0bcc8">Protected land</Key>
        <Key color="#aecbe8" ring>
          Proposed links (fictional)
        </Key>
      </ul>
    </>
  );
}

function TransportLegend({ data }: { data: RegionRenderData }) {
  const t = useMemo(() => transportData(data.region), [data]);
  return (
    <>
      <p className="text-[12px] text-muted">Vehicles are decorative, not live traffic.</p>
      <ul className="mt-2 space-y-1">
        <Key color="#aecbe8">
          Roads on mapped transit routes ({t.routeCount} route{t.routeCount === 1 ? '' : 's'})
        </Key>
        <Key color="#cbbdec">Other main roads</Key>
        <Key color="#aecbe8" ring>
          Mapped stops and stations ({t.stops.length})
        </Key>
      </ul>
    </>
  );
}

/** Legend and text alternative for the active overlay. */
export function AnalysisLegend({ state, data, className }: { state: GameState; data: RegionRenderData; className?: string }) {
  const mode = useMapUi((s) => s.analysis);
  const meta = ANALYSIS_MODES.find((m) => m.id === mode);
  if (!meta) return null;
  return (
    <section tabIndex={0} aria-label={`${meta.label} legend`} className={cx('panel panel-in w-[300px] p-5', className)}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg">
            {meta.label}
          </h2>
          <p className="mt-0.5 text-[12px] font-normal text-faint">{meta.provenance}</p>
        </div>
        <IconButton icon={X} label="Hide the overlay" onClick={() => useMapUi.getState().setAnalysis(null)} className="-mr-2 -mt-2" />
      </div>
      <div className="mt-2">
        {mode === 'flood' ? <FloodLegend /> : null}
        {mode === 'coverage' ? <CoverageLegend state={state} data={data} /> : null}
        {mode === 'eligibility' ? <EligibilityLegend /> : null}
        {mode === 'transport' ? <TransportLegend data={data} /> : null}
      </div>
    </section>
  );
}
