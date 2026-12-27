import { Accessibility, Bus, Droplets, Landmark, Sun, Trees, type LucideIcon } from 'lucide-react';
import type { InfrastructureCategory, InfrastructureDefinition } from '@civis/engine';
import { formatNumber } from '../../../utilities/format.ts';

export const CATEGORIES: readonly { id: InfrastructureCategory; label: string; icon: LucideIcon }[] = [
  { id: 'transportation', label: 'Transport', icon: Bus },
  { id: 'environment', label: 'Green', icon: Trees },
  { id: 'renewable-energy', label: 'Energy', icon: Sun },
  { id: 'water-management', label: 'Water', icon: Droplets },
  { id: 'accessibility', label: 'Access', icon: Accessibility },
  { id: 'public-facilities', label: 'Public', icon: Landmark },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<InfrastructureCategory, (typeof CATEGORIES)[number]>;

/** The catalog price as the engine charges it: per item, per metre of road or per m² of roof. */
export function priceLabel(d: InfrastructureDefinition): string {
  const n = formatNumber(d.cost.construction);
  switch (d.cost.unit) {
    case 'perMetre':
      return `${n} PC per metre`;
    case 'perSquareMetre':
      return `${n} PC per m² of roof${d.cost.maxConstruction !== null ? `, max ${formatNumber(d.cost.maxConstruction)} PC` : ''}`;
    default:
      return `${n} PC`;
  }
}

/** The same price in the space of a list row. */
export function shortPrice(d: InfrastructureDefinition): string {
  const unit = d.cost.unit === 'perMetre' ? '/m' : d.cost.unit === 'perSquareMetre' ? '/m²' : '';
  return `${formatNumber(d.cost.construction)} PC${unit}`;
}

/** Plain instruction for where an item goes. */
export function placementHint(mode: string): string {
  switch (mode) {
    case 'site':
      return 'Point at a build site, or choose one above.';
    case 'roadside':
      return 'Point at the side of a road.';
    case 'road-retrofit':
      return 'Point at a road. You pay by its length.';
    case 'building-retrofit':
      return 'Point at a roof. You pay by its area.';
    case 'facility-retrofit':
      return 'Point at a bus stop or station.';
    case 'proposed-road':
      return 'Point at a dashed blue link.';
    default:
      return 'Point at the map.';
  }
}
