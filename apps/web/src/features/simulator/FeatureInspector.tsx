import type { BuildingFeature, RoadFeature } from '@civis/engine';
import { ExternalLink, MapPin, X } from 'lucide-react';
import { featureLabel, humanize, osmUrl, type AnyFeature, type FeatureIndex } from '../../scene/feature-index.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { camera } from '../../stores/camera.ts';
import { IconButton } from '../../design-system/Button.tsx';
import { formatDistance, formatNumber } from '../../utilities/format.ts';

/** How a building's height was obtained, in plain words. */
export function heightProvenance(b: BuildingFeature): { value: string; source: string; estimated: boolean } {
  const value = `${formatNumber(Math.round(b.height * 10) / 10)} m`;
  switch (b.heightSource) {
    case 'tag:height':
      return { value, source: 'Mapped height (OpenStreetMap height tag)', estimated: false };
    case 'tag:building:levels':
      return { value, source: `Mapped levels: ${b.levels} × 3.2 m`, estimated: false };
    default:
      return { value, source: `Estimated: ${b.levels} level${b.levels === 1 ? '' : 's'} assumed for this building type, not measured`, estimated: true };
  }
}

export function widthProvenance(r: RoadFeature): { value: string; source: string; estimated: boolean } {
  const value = `${formatNumber(Math.round(r.width * 10) / 10)} m`;
  switch (r.widthSource) {
    case 'tag:width':
      return { value, source: 'Mapped width tag', estimated: false };
    case 'tag:lanes':
      return { value, source: `From mapped lanes: ${r.lanes} × 3.25 m`, estimated: false };
    default:
      return { value, source: 'Estimated from the road class, not measured', estimated: true };
  }
}

function Row({ label, value, note, estimated }: { label: string; value: string; note?: string | undefined; estimated?: boolean }) {
  return (
    <div className="py-2">
      <dt className="text-[12px] text-faint">{label}</dt>
      <dd className="num mt-0.5 flex items-baseline gap-2 text-sm text-ink">
        {value}
        {estimated ? <span className="rounded border border-dashed border-muted/60 px-1.5 text-[11px] text-muted">estimated</span> : null}
      </dd>
      {note ? <p className="mt-0.5 text-[12px] leading-snug text-muted">{note}</p> : null}
    </div>
  );
}

function details(f: AnyFeature) {
  switch (f.kind) {
    case 'building': {
      const h = heightProvenance(f);
      const courtyards = f.polygons.reduce((n, p) => n + p.length - 1, 0);
      return (
        <>
          <Row label="Type" value={humanize(f.buildingType === 'yes' ? 'Building (type not mapped)' : f.buildingType)} />
          <Row label="Height" value={h.value} note={h.source} estimated={h.estimated} />
          <Row label="Footprint" value={`${formatNumber(Math.round(f.areaM2))} m²`} note={courtyards > 0 ? `${courtyards} courtyard${courtyards === 1 ? '' : 's'} mapped` : undefined} />
          {f.flags.includes('crossesRegionBoundary') ? <Row label="Extent" value="Crosses the map edge" note="Kept whole; part of it lies outside the playable square." /> : null}
        </>
      );
    }
    case 'road': {
      const w = widthProvenance(f);
      const level = f.bridge ? 'Bridge / flyover' : f.tunnel ? 'Tunnel / underpass' : 'At grade';
      return (
        <>
          <Row label="Class" value={`${humanize(f.roadClass)}${f.isLink ? ' (link ramp)' : ''}`} />
          <Row label="Width" value={w.value} note={w.source} estimated={w.estimated} />
          {f.lanes !== null ? <Row label="Lanes" value={String(f.lanes)} /> : null}
          <Row label="Direction" value={f.oneway ? 'One-way' : 'Two-way'} />
          <Row label="Level" value={level} note={f.bridge || f.tunnel ? 'Grade-separated: it does not connect to the roads it passes over or under.' : undefined} />
          <Row label="Length in this map" value={formatDistance(f.lengthM)} />
        </>
      );
    }
    case 'poi':
      return <Row label="Category" value={humanize(f.category)} />;
    case 'green':
      return (
        <>
          <Row label="Category" value={humanize(f.category)} />
          <Row label="Area" value={`${formatNumber(Math.round(f.areaM2))} m²`} note="Tree positions drawn here are decorative." />
        </>
      );
    case 'landuse':
      return (
        <>
          <Row label="Land use" value={humanize(f.value)} />
          <Row label="Area in this map" value={`${formatNumber(Math.round(f.areaM2))} m²`} />
        </>
      );
    case 'railway':
      return <Row label="Railway" value={`${humanize(f.railwayType)}${f.bridge ? ', elevated' : ''}`} />;
  }
}

export function FeatureInspector({ index, className }: { index: FeatureIndex; className?: string }) {
  const selected = useMapUi((s) => s.selected);
  const select = useMapUi((s) => s.select);
  const f = selected ? index.get(selected.id) : undefined;
  if (!selected || !f) return null;
  const centre = index.centre(f.id);
  return (
    <section aria-label="Selected map feature" className={className}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-mint">Mapped · OpenStreetMap</p>
          <h2 className="mt-1 truncate text-lg font-semibold" title={featureLabel(f)}>
            {featureLabel(f)}
          </h2>
        </div>
        <div className="-mr-2 -mt-1 flex">
          {centre ? <IconButton icon={MapPin} label="Centre the camera here" onClick={() => camera()?.focus(centre.x, centre.z, centre.radius)} /> : null}
          <IconButton icon={X} label="Close the inspector" onClick={() => select(null)} />
        </div>
      </div>
      <dl className="mt-1 divide-y divide-line">{details(f)}</dl>
      <a href={osmUrl(f)} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-[13px] text-blue hover:underline">
        View on OpenStreetMap <ExternalLink aria-hidden className="size-3.5" />
      </a>
    </section>
  );
}
