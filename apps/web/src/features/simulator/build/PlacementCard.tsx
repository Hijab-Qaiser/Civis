import { useMemo } from 'react';
import type { GameState, MetricId, RegionRenderData } from '@civis/engine';
import { DEFAULT_ECONOMY_RULES } from '@civis/engine';
import { AlertTriangle, Check, MapPin, RotateCcw, RotateCw, X } from 'lucide-react';
import { useEngine, useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { placementRequest, toolTarget, useBuild } from '../../../stores/build.ts';
import { camera } from '../../../stores/camera.ts';
import { Button, IconButton } from '../../../design-system/Button.tsx';
import { METRIC_BY_ID } from '../../../design-system/metrics.ts';
import { formatDelta, formatNumber, formatPC } from '../../../utilities/format.ts';
import { cx } from '../../../utilities/cx.ts';
import { commitBuild, feeFor } from './build-actions.ts';
import { placementHint } from './categories.ts';
import { findSitePoint } from './site-search.ts';

export function MetricChanges({ change }: { change: Readonly<Partial<Record<MetricId, number>>> }) {
  const entries = (Object.entries(change) as [MetricId, number][]).filter(([, v]) => v !== 0);
  if (entries.length === 0) return <p className="text-[12px] text-muted">No measurable change predicted.</p>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Predicted change (simulated)">
      {entries.map(([m, v]) => {
        const meta = METRIC_BY_ID[m];
        return (
          <li key={m} className={cx('num inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px]', v > 0 ? 'border-mint/40 text-mint' : 'border-pink/40 text-pink')}>
            <meta.icon aria-hidden className="size-3.5" />
            <span className="sr-only">{meta.label}</span>
            <span aria-hidden>{meta.short}</span> {formatDelta(v)}
          </li>
        );
      })}
    </ul>
  );
}

export function PlacementCard({ state, data, className }: { state: GameState; data: RegionRenderData; className?: string }) {
  const engine = useEngine();
  const tool = useBuild((s) => s.tool);
  const preview = useBuild((s) => s.preview);
  const rotation = useBuild((s) => s.rotationDeg);
  const cursor = useBuild((s) => s.cursor);
  const target = useBuild((s) => s.target);
  const catalog = useEngineRead((e) => e.getInfrastructureCatalog());
  const zones = useEngineRead((e) => {
    const z = e.getEditableZones();
    return z.ok ? [...z.value.zones, ...z.value.extensionZones.map((x) => ({ id: x.id, name: `Extension (${x.side})`, polygon: x.polygon }))] : [];
  });

  const def = tool?.kind === 'catalog' ? catalog.find((c) => c.definition.id === tool.definitionId)?.definition : undefined;
  const moving = tool?.kind === 'move' ? state.infrastructure.find((i) => i.id === tool.infrastructureId) : undefined;
  const rotatable = tool ? (tool.kind === 'catalog' ? (def?.placement.rotatable ?? false) && def?.placement.mode === 'site' : true) : false;
  const kind = tool ? toolTarget(tool) : null;
  const mode = tool?.kind === 'catalog' ? tool.mode : 'site';
  const unit = def?.cost.unit === 'perMetre' ? 'm' : def?.cost.unit === 'perSquareMetre' ? 'm²' : null;
  const targetName = useMemo(() => {
    if (!target) return null;
    const p = data.proposedRoads.find((r) => r.id === target);
    if (p) return p.name;
    const f = data.region.roads.find((r) => r.id === target) ?? data.region.buildings.find((b) => b.id === target) ?? data.region.pois.find((x) => x.id === target);
    return f ? (f.name ?? null) : null;
  }, [target, data]);

  if (!tool) return null;

  const valid = preview.status === 'valid';
  const affordable = valid && preview.preview.affordable;
  const canCommit = tool.kind === 'move' ? cursor !== null : valid && affordable;
  const fee = moving ? feeFor(moving, state.turn).relocation : 0;

  const goToZone = (id: string) => {
    const z = zones.find((x) => x.id === id);
    if (!z) return;
    // Land on the first point in the zone that the engine accepts at the current rotation
    // (for example within reach of the road a bus station needs), else on the zone's centre.
    const b = useBuild.getState();
    const accepts =
      b.tool && b.tool.kind !== 'move'
        ? (p: { x: number; z: number }) => {
            const req = placementRequest({ ...b, cursor: p });
            return req !== null && engine.validatePlacement(req).ok;
          }
        : null;
    const { point } = findSitePoint(z.polygon, accepts);
    useBuild.setState({ cursor: point, pinned: true });
    camera()?.focus(point.x, point.z, 90);
  };

  return (
    <section aria-label={`Placing ${tool.name}`} className={className}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-lavender">{tool.kind === 'move' ? 'Moving' : 'Placing'}</p>
          <h2 className="truncate text-base font-semibold">{tool.name}</h2>
        </div>
        <IconButton icon={X} label="Stop placing (Esc)" onClick={() => useBuild.getState().cancel()} />
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted">{tool.kind === 'move' ? `Choose the new spot inside a build site. ${fee > 0 ? `Moving costs ${formatPC(fee)} (${Math.round(DEFAULT_ECONOMY_RULES.relocationFeeRate * 100)}% of the ${formatPC(moving?.totalInvested ?? 0)} invested).` : 'Moving is free in the turn it was built.'}` : placementHint(mode)}</p>

      {kind === 'ground' ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 basis-full items-center gap-2">
            <MapPin aria-hidden className="size-4 shrink-0 text-muted" />
            <span className="sr-only">Go to a build site</span>
            <select
              className="h-11 min-w-0 flex-1 rounded-[10px] border border-line bg-surface-2 px-2 text-sm"
              value=""
              onChange={(e) => {
                goToZone(e.target.value);
                e.target.value = '';
              }}
            >
              <option value="">Go to a build site…</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </label>
          {rotatable ? (
            <div className="flex items-center gap-1" role="group" aria-label="Rotation">
              <span className="mr-1 text-[12px] text-muted">Rotation</span>
              <IconButton icon={RotateCcw} label="Rotate left 15° (Shift+R)" onClick={() => useBuild.getState().rotate(-15)} />
              <span className="num w-10 text-center text-sm" aria-live="polite">
                {Math.round(rotation)}°
              </span>
              <IconButton icon={RotateCw} label="Rotate right 15° (R)" onClick={() => useBuild.getState().rotate(15)} />
            </div>
          ) : null}
        </div>
      ) : targetName ? (
        <p className="mt-2 truncate text-sm">
          Target: <span className="font-medium">{targetName}</span>
        </p>
      ) : null}

      <div className="mt-3 min-h-[3.5rem] rounded-xl bg-white/[0.03] p-3" aria-live="polite">
        {tool.kind === 'move' ? (
          <p className="text-[13px] text-muted">{cursor ? 'The engine checks the new spot when you confirm.' : 'Point at the map to choose a spot.'}</p>
        ) : preview.status === 'idle' ? (
          <p className="text-[13px] text-muted">{kind === 'ground' ? 'Point at the map, or choose a build site above.' : 'Point at a highlighted target on the map.'}</p>
        ) : preview.status === 'invalid' ? (
          <ul className="space-y-1">
            {preview.errors.map((e, i) => (
              <li key={i} className="flex gap-1.5 text-[13px] leading-snug text-pink">
                <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                {e.message}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <dl className="num grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
              <dt className="text-muted">Cost</dt>
              <dd className={cx('text-right font-medium', affordable ? 'text-ink' : 'text-pink')}>{formatPC(preview.preview.constructionCost)}</dd>
              {unit ? (
                <>
                  <dt className="text-muted">Size</dt>
                  <dd className="text-right">
                    {formatNumber(Math.round(preview.preview.quantity))} {unit}
                  </dd>
                </>
              ) : null}
              <dt className="text-muted">Upkeep</dt>
              <dd className="text-right">{formatPC(preview.preview.maintenancePerTurn)} / turn</dd>
            </dl>
            {!affordable ? <p className="mt-1.5 text-[12px] text-pink">Not enough budget: {formatPC(state.budget.balance)} available.</p> : null}
            <div className="mt-2">
              <p className="mb-1 text-[11px] text-faint">Predicted change (simulated)</p>
              <MetricChanges change={preview.preview.predictedMetricChange} />
            </div>
          </>
        )}
      </div>

      <div className="mt-3 flex gap-2">
        <Button variant="ghost" onClick={() => useBuild.getState().cancel()}>
          Done
        </Button>
        <Button variant="primary" icon={Check} className="flex-1" disabled={!canCommit} onClick={() => commitBuild(engine)}>
          {tool.kind === 'move' ? 'Move here' : valid ? `Build · ${formatPC(preview.preview.constructionCost)}` : 'Build here'}
        </Button>
      </div>
      <p className="mt-2 hidden text-[11px] text-faint md:block">Click the map to build. R rotates, arrow keys nudge, Enter builds, Esc stops.</p>
    </section>
  );
}
