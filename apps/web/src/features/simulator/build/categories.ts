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

/** Plain instruction for where an item goes. */
export function placementHint(mode: string): string {
  switch (mode) {
    case 'site':
      return 'Place it inside a build site (dashed lavender area).';
    case 'roadside':
      return 'Point at the side of a road. It snaps beside the road and turns to face it.';
    case 'road-retrofit':
      return 'Choose a mapped road. The whole road segment is upgraded and charged by its length.';
    case 'building-retrofit':
      return 'Choose a mapped roof. The cost depends on the roof area.';
    case 'facility-retrofit':
      return 'Choose a mapped bus stop or station marker.';
    case 'proposed-road':
      return 'Choose one of the proposed links (dashed blue lines).';
    default:
      return 'Choose where to build.';
  }
}
