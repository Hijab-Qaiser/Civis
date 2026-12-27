/**
 * Graphics quality tiers. "auto" starts from simple device hints and can step down at runtime
 * when the measured frame rate drops (PerformanceMonitor in CityCanvas).
 */
import type { GraphicsQuality } from '../stores/settings.ts';

/** The studio colour behind the city (also shown before the 3D view loads). */
export const SCENE_BACKGROUND = '#101219';

export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  readonly tier: QualityTier;
  readonly maxDpr: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly trees: boolean;
  readonly antialias: boolean;
}

export const PROFILES: Record<QualityTier, QualityProfile> = {
  low: { tier: 'low', maxDpr: 1, shadows: false, shadowMapSize: 0, trees: true, antialias: false },
  medium: { tier: 'medium', maxDpr: 1.5, shadows: true, shadowMapSize: 2048, trees: true, antialias: true },
  high: { tier: 'high', maxDpr: 2, shadows: true, shadowMapSize: 4096, trees: true, antialias: true },
};

/** Initial tier for "auto": conservative on small touch devices and low-memory hardware. */
export function autoTier(): QualityTier {
  if (typeof window === 'undefined') return 'medium';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  if ((nav.deviceMemory !== undefined && nav.deviceMemory <= 4) || (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 4)) return 'low';
  if (coarse && small) return 'low';
  return 'medium';
}

export function resolveTier(setting: GraphicsQuality): QualityTier {
  return setting === 'auto' ? autoTier() : setting;
}

/** True when the browser can create a WebGL context at all. */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}
