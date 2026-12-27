import type { CSSProperties, ReactNode } from 'react';
import type { RegionFile } from '@civis/engine';
import { useMapUi } from '../../stores/map-ui.ts';
import { useSettings } from '../../stores/settings.ts';
import { Toggle } from '../../design-system/controls.tsx';
import { formatShare } from '../../utilities/format.ts';

/** Counts the legend states as facts about the loaded region (never hard-coded). */
export function legendFacts(region: RegionFile) {
  const buildings = region.buildings.length;
  const estimated = region.buildings.filter((b) => b.heightSource === 'estimated').length;
  return {
    buildings,
    estimated,
    mapped: buildings - estimated,
    coverage: region.stats.buildingFootprintCoverage,
    bridges: region.roads.filter((r) => r.bridge).length,
    tunnels: region.roads.filter((r) => r.tunnel).length,
    water: region.waterAreas.length + region.waterways.length,
  };
}

function Swatch({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={`mt-0.5 inline-block size-3.5 shrink-0 rounded-[3px] ${className ?? ''}`} style={style} />;
}

function Item({ swatch, title, note }: { swatch: ReactNode; title: string; note?: string }) {
  return (
    <li className="flex gap-2.5 py-1.5">
      {swatch}
      <div className="min-w-0">
        <p className="text-[13px] text-ink">{title}</p>
        {note ? <p className="num text-[12px] leading-snug text-muted">{note}</p> : null}
      </div>
    </li>
  );
}

export function MapLegend({ region, className }: { region: RegionFile; className?: string }) {
  const f = legendFacts(region);
  const distinguish = useSettings((s) => s.distinguishEstimatedHeights);
  const massing = useSettings((s) => s.illustrativeMassing);
  const ambient = useSettings((s) => s.ambientAnimation);
  const setSettings = useSettings((s) => s.update);
  const overlays = useMapUi((s) => s.overlays);
  const toggleOverlay = useMapUi((s) => s.toggleOverlay);

  return (
    <section aria-label="Map legend and layers" className={className}>
      <h2 className="text-sm font-semibold">What you are looking at</h2>
      <ul className="mt-2">
        <Item swatch={<Swatch style={{ background: '#ddd2c0' }} />} title="Mapped building, mapped height" note={`${f.mapped} of ${f.buildings} buildings`} />
        <Item
          swatch={<Swatch className="border border-dashed border-[#7f879a]" style={{ background: distinguish ? '#eef0f3' : '#ddd2c0' }} />}
          title="Mapped building, estimated height"
          note={`${f.estimated} of ${f.buildings}: height assumed from the building type, not measured`}
        />
        <Item swatch={<Swatch style={{ background: '#666b76' }} />} title="Mapped roads" note={`${f.bridges} bridge and ${f.tunnels} tunnel segments, drawn at their own level`} />
        <Item swatch={<Swatch style={{ background: '#a6c98f' }} />} title="Mapped parks and green areas" note="Tree positions inside them are decorative" />
        <Item swatch={<Swatch className="border border-dashed border-lavender" style={{ background: 'rgb(201 184 245 / 0.16)' }} />} title="Build sites (fictional)" note="Game zones for new infrastructure, not real plans" />
        <Item swatch={<Swatch className="h-0 border-t-2 border-dashed border-blue" style={{ marginTop: 9 }} />} title="Proposed links (fictional)" note="Possible new connections for gameplay" />
        {massing ? <Item swatch={<Swatch style={{ background: 'rgb(157 163 174 / 0.45)' }} />} title="Illustrative, not mapped" note="Grey blocks suggest density where nothing is mapped" /> : null}
      </ul>
      <p className="num mt-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-[12px] leading-snug text-muted">
        Mapped buildings cover {formatShare(f.coverage)} of the ground in this square. OpenStreetMap does not include every building here, so empty ground is not necessarily empty in reality.
        {f.water === 0 ? ' No water is mapped in this area.' : ''}
      </p>

      <p className="mt-2 text-[12px] leading-snug text-muted">For flood hotspots, coverage, build areas and the transport network, use the analysis bar at the bottom of the map.</p>

      <h3 className="mt-4 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Layers</h3>
      <div className="mt-1 divide-y divide-line">
        <Toggle label="Build sites and proposed links" checked={overlays.buildSites} onChange={(on) => toggleOverlay('buildSites', on)} />
        <Toggle label="Places of interest" checked={overlays.pois} onChange={(on) => toggleOverlay('pois', on)} />
        <Toggle label="Tunnels and underpasses" checked={overlays.tunnels} onChange={(on) => toggleOverlay('tunnels', on)} />
        <Toggle label="Distinguish estimated heights" checked={distinguish} onChange={(on) => setSettings({ distinguishEstimatedHeights: on })} />
        <Toggle label="Illustrative massing" description="Fills unmapped ground with grey blocks. Not real buildings." checked={massing} onChange={(on) => setSettings({ illustrativeMassing: on })} />
        <Toggle label="Vehicles and weather" description="Decorative: cars follow mapped roads at the simulated congestion; rain and haze appear only during simulated events. Not live traffic or weather." checked={ambient} onChange={(on) => setSettings({ ambientAnimation: on })} />
      </div>
    </section>
  );
}
