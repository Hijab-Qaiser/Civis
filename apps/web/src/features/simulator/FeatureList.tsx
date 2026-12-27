import { useMemo, useState } from 'react';
import type { RegionFile } from '@civis/engine';
import { Building2, MapPin, Route as RouteIcon, Search, Trees } from 'lucide-react';
import { featureLabel, humanize, type FeatureIndex } from '../../scene/feature-index.ts';
import { useMapUi, type FeatureKind } from '../../stores/map-ui.ts';
import { camera } from '../../stores/camera.ts';
import { toolAcceptsKind, useBuild } from '../../stores/build.ts';
import { formatDistance } from '../../utilities/format.ts';

interface Entry {
  readonly id: string;
  readonly kind: FeatureKind;
  readonly label: string;
  readonly detail: string;
}

/** Named and notable features as plain text: the accessible alternative to picking in 3D. */
export function buildFeatureEntries(region: RegionFile): { group: string; icon: typeof Building2; entries: Entry[] }[] {
  const landmarks = region.buildings
    .filter((b) => b.name || b.lod === 'landmark')
    .map((b) => ({ id: b.id, kind: 'building' as const, label: featureLabel(b), detail: `${humanize(b.buildingType === 'yes' ? 'building' : b.buildingType)} · ${Math.round(b.height)} m${b.heightSource === 'estimated' ? ' (estimated)' : ''}` }));
  // One entry per street name (the longest segment), plus every bridge and tunnel.
  const byName = new Map<string, Entry & { len: number }>();
  for (const r of region.roads) {
    if (!r.name) continue;
    const prev = byName.get(r.name);
    const total = (prev?.len ?? 0) + r.lengthM;
    if (!prev || r.lengthM > (region.roads.find((x) => x.id === prev.id)?.lengthM ?? 0)) byName.set(r.name, { id: r.id, kind: 'road', label: r.name, detail: '', len: total });
    else byName.set(r.name, { ...prev, len: total });
  }
  const streets = [...byName.values()].map((e) => ({ ...e, detail: `${formatDistance(e.len)} mapped here` }));
  const structures = region.roads
    .filter((r) => r.bridge || r.tunnel)
    .map((r) => ({ id: r.id, kind: 'road' as const, label: featureLabel(r), detail: r.bridge ? 'Bridge / flyover' : 'Tunnel / underpass' }));
  const places = region.pois.filter((p) => p.name).map((p) => ({ id: p.id, kind: 'poi' as const, label: featureLabel(p), detail: humanize(p.category) }));
  const greens = region.greenAreas.map((g) => ({ id: g.id, kind: 'green' as const, label: featureLabel(g), detail: `${humanize(g.category)} · ${Math.round(g.areaM2).toLocaleString('en-GB')} m²` }));
  const sort = (a: Entry, b: Entry) => a.label.localeCompare(b.label);
  return [
    { group: 'Landmarks', icon: Building2, entries: landmarks.sort(sort) },
    { group: 'Streets', icon: RouteIcon, entries: streets.sort(sort) },
    { group: 'Bridges and underpasses', icon: RouteIcon, entries: structures.sort(sort) },
    { group: 'Places', icon: MapPin, entries: places.sort(sort) },
    { group: 'Green areas', icon: Trees, entries: greens.sort(sort) },
  ].filter((g) => g.entries.length > 0);
}

export function FeatureList({ region, index, className }: { region: RegionFile; index: FeatureIndex; className?: string }) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => buildFeatureEntries(region), [region]);
  const selected = useMapUi((s) => s.selected);
  const q = query.trim().toLowerCase();
  const visible = groups.map((g) => ({ ...g, entries: q ? g.entries.filter((e) => e.label.toLowerCase().includes(q) || e.detail.toLowerCase().includes(q)) : g.entries })).filter((g) => g.entries.length > 0);

  const choose = (e: Entry) => {
    const build = useBuild.getState();
    if (build.tool && toolAcceptsKind(build.tool, e.kind)) {
      // With a retrofit tool active, the list picks the target (keyboard and screen-reader path).
      useBuild.setState({ target: e.id, pinned: true });
    } else useMapUi.getState().select({ id: e.id, kind: e.kind });
    const c = index.centre(e.id);
    if (c) camera()?.focus(c.x, c.z, c.radius);
  };

  return (
    <section aria-label="Map features" className={className}>
      <h2 className="text-sm font-semibold">Map features</h2>
      <p className="mt-0.5 text-[12px] text-muted">Everything here is mapped in OpenStreetMap. Choose one to inspect it and move the camera.</p>
      <label className="mt-3 flex h-11 items-center gap-2 rounded-[10px] border border-line bg-surface-2 px-3 focus-within:border-line-strong">
        <Search aria-hidden className="size-4 text-muted" />
        <span className="sr-only">Search map features</span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search streets, landmarks, places" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-faint" />
      </label>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
        {visible.length === 0 ? <p className="py-6 text-center text-sm text-faint">No mapped feature matches “{query}”.</p> : null}
        {visible.map((g) => (
          <div key={g.group} className="mt-3">
            <h3 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">
              <g.icon aria-hidden className="size-3.5" /> {g.group} <span className="num">({g.entries.length})</span>
            </h3>
            <ul className="mt-1">
              {g.entries.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => choose(e)}
                    aria-current={selected?.id === e.id ? 'true' : undefined}
                    className="flex min-h-11 w-full flex-col items-start justify-center rounded-lg px-2 py-1.5 text-left hover:bg-white/5 aria-[current=true]:bg-lavender/10"
                  >
                    <span className="truncate text-sm">{e.label}</span>
                    <span className="num truncate text-[12px] text-muted">{e.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
