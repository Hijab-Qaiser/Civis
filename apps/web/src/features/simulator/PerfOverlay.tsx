import { useRenderStats } from '../../scene/PerfProbe.tsx';
import { useSettings } from '../../stores/settings.ts';
import { formatNumber } from '../../utilities/format.ts';

export function perfOverlayRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const fromSearch = new URLSearchParams(window.location.search).get('perf');
  const hashQuery = window.location.hash.split('?')[1] ?? '';
  const fromHash = new URLSearchParams(hashQuery).get('perf');
  return fromSearch === '1' || fromHash === '1';
}

/** Measured renderer numbers for the last frame (shown from Settings or with ?perf=1). */
export function PerfOverlay() {
  const enabled = useSettings((s) => s.showPerformanceOverlay);
  const s = useRenderStats();
  if (!enabled && !perfOverlayRequested()) return null;
  const fps = s.frameMs > 0 ? Math.round(1000 / s.frameMs) : null;
  return (
    <div aria-label="Performance" role="status" className="num pointer-events-none rounded-lg border border-line bg-surface-1/90 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-muted backdrop-blur">
      <div>draw calls {s.calls}</div>
      <div>triangles {formatNumber(s.triangles)}</div>
      <div>geometries {s.geometries}</div>
      <div>{fps === null ? 'idle (renders on demand)' : `~${fps} fps while moving`}</div>
    </div>
  );
}
