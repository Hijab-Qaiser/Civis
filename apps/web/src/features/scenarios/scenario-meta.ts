/** How each challenge presents itself. Budgets, turns and objectives always come from the engine. */
import { Droplets, TrafficCone, Wind, type LucideIcon } from 'lucide-react';

export interface ScenarioMeta {
  readonly headline: string;
  readonly icon: LucideIcon;
  readonly accent: string;
}

const FALLBACK: ScenarioMeta = { headline: 'Plan this neighbourhood.', icon: Wind, accent: 'var(--color-mint)' };

const META: Readonly<Record<string, ScenarioMeta>> = {
  'clean-air': { headline: 'Make Lahore breathe.', icon: Wind, accent: 'var(--color-mint)' },
  floodproof: { headline: 'Prepare for the monsoon.', icon: Droplets, accent: 'var(--color-blue)' },
  gridlock: { headline: 'Keep Lahore moving.', icon: TrafficCone, accent: 'var(--color-lavender)' },
};

export const scenarioMeta = (id: string): ScenarioMeta => META[id] ?? FALLBACK;
