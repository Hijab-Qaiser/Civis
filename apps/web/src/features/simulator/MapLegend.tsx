import type { CSSProperties, ReactNode } from 'react';
import type { RegionFile } from '@civis/engine';
import { useMapUi } from '../../stores/map-ui.ts';
import { useSettings } from '../../stores/settings.ts';
import { Toggle } from '../../design-system/controls.tsx';
import { SWATCHES } from '../../scene/materials.ts';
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
      <h2 className="text-lg">Layers</h2>
      <div className="mt-3">
        <Toggle label="Build sites" checked={overlays.buildSites} onChange={(on) => toggleOverlay('buildSites', on)} />
        <Toggle label="Places of interest" checked={overlays.pois} onChange={(on) => toggleOverlay('pois', on)} />
        <Toggle label="Tunnels and underpasses" checked={overlays.tunnels} onChange={(on) => toggleOverlay('tunnels', on)} />
        <Toggle label="Mark estimated heights" checked={distinguish} onChange={(on) => setSettings({ distinguishEstimatedHeights: on })} />
        <Toggle label="Illustrative massing" description="Grey blocks. Not real buildings." checked={massing} onChange={(on) => setSettings({ illustrativeMassing: on })} />
        <Toggle label="Vehicles and weather" description="Decorative, not live." checked={ambient} onChange={(on) => setSettings({ ambientAnimation: on })} />
      </div>
      <h3 className="mt-5 text-[12px] text-faint">Legend</h3>
      <ul className="mt-1">
        <Item swatch={<Swatch style={{ background: SWATCHES.mapped }} />} title="Building, mapped height" note={`${f.mapped} of ${f.buildings}`} />
        <Item swatch={<Swatch className="border border-dashed border-faint" style={{ background: distinguish ? SWATCHES.estimated : SWATCHES.mapped }} />} title="Building, estimated height" note={`${f.estimated} of ${f.buildings}: height assumed from the building type, not measured`} />
        <Item swatch={<Swatch style={{ background: SWATCHES.road }} />} title="Mapped roads" note={`${f.bridges} bridge and ${f.tunnels} tunnel segments`} />
        <Item swatch={<Swatch style={{ background: SWATCHES.green }} />} title="Mapped green areas" />
        <Item swatch={<Swatch className="border border-dashed border-lavender bg-lavender/15" />} title="Build sites (fictional)" />
        <Item swatch={<Swatch className="h-0 border-t-2 border-dashed border-blue" style={{ marginTop: 9 }} />} title="Proposed links (fictional)" />
        {massing ? <Item swatch={<Swatch style={{ background: 'rgb(157 163 174 / 0.45)' }} />} title="Illustrative, not mapped" /> : null}
      </ul>
      <details className="disclosure mt-3 border-t border-line text-[13px] text-muted">
        <summary className="hover:text-ink">About this map</summary>
        <p className="num pb-2 leading-relaxed text-faint">
          Mapped buildings cover {formatShare(f.coverage)} of the ground in this square. OpenStreetMap does not include every building here, so empty ground is not necessarily empty in reality.
          {f.water === 0 ? ' No water is mapped in this area.' : ''} Trees are decorative.
        </p>
      </details>
    </section>
  );
}
