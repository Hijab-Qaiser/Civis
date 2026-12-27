/**
 * Display metadata for the engine's six metrics. Names and order only; values always come from
 * `calculateMetrics()`. Colours follow the palette meanings and are never the only signal: every
 * metric also has an icon and a text label.
 */
import { Accessibility, Car, Droplets, Leaf, Smile, Wind, type LucideIcon } from 'lucide-react';
import type { MetricId } from '@civis/engine';

export interface MetricMeta {
  readonly id: MetricId;
  readonly label: string;
  readonly short: string;
  readonly icon: LucideIcon;
  /** CSS colour variable. */
  readonly color: string;
  readonly description: string;
}

export const METRICS: readonly MetricMeta[] = [
  { id: 'airQuality', label: 'Air quality', short: 'Air', icon: Wind, color: 'var(--color-mint)', description: 'A simulated 0–100 gameplay score, not a measured AQI.' },
  { id: 'mobility', label: 'Mobility', short: 'Mobility', icon: Car, color: 'var(--color-blue)', description: 'How easily people move around, from simulated traffic, transit and walking.' },
  { id: 'sustainability', label: 'Sustainability', short: 'Sustain.', icon: Leaf, color: 'var(--color-mint)', description: 'Renewable energy, green cover and materials, simulated.' },
  { id: 'floodResilience', label: 'Flood resilience', short: 'Flood', icon: Droplets, color: 'var(--color-blue)', description: 'How well simulated hotspots cope with a hypothetical design storm. Not a flood forecast.' },
  { id: 'accessibility', label: 'Accessibility', short: 'Access', icon: Accessibility, color: 'var(--color-lavender)', description: 'Step-free transit, accessible crossings and nearby amenities, simulated.' },
  { id: 'satisfaction', label: 'Satisfaction', short: 'Mood', icon: Smile, color: 'var(--color-lavender)', description: "Simulated residents' satisfaction, from the other metrics and events." },
];

export const METRIC_BY_ID: Readonly<Record<MetricId, MetricMeta>> = Object.fromEntries(METRICS.map((m) => [m.id, m])) as Record<MetricId, MetricMeta>;
