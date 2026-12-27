import type { BlueprintComponentRef } from '@civis/engine';
import { blueprintModel, explodeOffset, type Footprint, type Part } from '../../scene/models/parts.ts';

export interface StageGroup {
  readonly id: string;
  readonly parts: readonly Part[];
  readonly offset: readonly [number, number, number];
  /** Top of the group's parts (for its label). */
  readonly top: number;
  readonly centre: readonly [number, number];
}

/** Splits a blueprint model into one group per component (plus the base). */
export function stageGroups(baseId: string, footprint: Footprint, components: readonly BlueprintComponentRef[]): StageGroup[] {
  const parts = blueprintModel({ baseId, footprint, components });
  const byGroup = new Map<string, Part[]>();
  for (const p of parts) byGroup.set(p.group, [...(byGroup.get(p.group) ?? []), p]);
  return [...byGroup].map(([id, ps]) => {
    let top = -Infinity;
    let cx = 0;
    let cz = 0;
    for (const p of ps) {
      top = Math.max(top, p.y + p.h / 2);
      cx += p.x;
      cz += p.z;
    }
    return { id, parts: ps, offset: explodeOffset(id, ps), top, centre: [cx / ps.length, cz / ps.length] as const };
  });
}
