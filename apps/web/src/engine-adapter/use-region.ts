import { useMemo } from 'react';
import type { RegionRenderData } from '@civis/engine';
import { useEngine } from './engine-context.tsx';

/**
 * The active game's render data from `getRegionGeometry()`. The basemap never changes during a
 * game, so it is read once per region (not on every state change).
 */
export function useRegionRenderData(regionId: string | null): RegionRenderData | null {
  const engine = useEngine();
  return useMemo(() => {
    if (!regionId) return null;
    const r = engine.getRegionGeometry(regionId);
    return r.ok ? r.value : null;
  }, [engine, regionId]);
}
