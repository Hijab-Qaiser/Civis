/**
 * Automatically derived coverage notes for a built region. These describe what the OSM data
 * contains, not the real-world situation.
 */
import type { RegionFile } from '../../packages/engine/src/index.ts';

export function knownGapsFor(region: RegionFile): string[] {
  const s = region.stats;
  const gaps: string[] = [];
  const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 100));
  if (s.buildings > 0) {
    gaps.push(`${100 - pct(s.buildingsWithMappedHeight, s.buildings)}% of buildings have estimated heights (no valid height or building:levels tag).`);
  }
  if (s.buildingFootprintCoverage < 0.15) {
    gaps.push(`Mapped building footprints cover only ${(s.buildingFootprintCoverage * 100).toFixed(1)}% of the region; many buildings are likely unmapped.`);
  }
  const estimatedWidths = region.roads.filter((r) => r.widthSource === 'estimated').length;
  if (s.roads > 0) gaps.push(`${pct(estimatedWidths, s.roads)}% of road segments have estimated widths.`);
  if (s.waterAreas === 0 && s.waterways === 0) gaps.push('No water bodies or waterways (including drains) are mapped in this region.');
  if (s.transitRoutes === 0) gaps.push('No public transport route relations are mapped through this region.');
  if (s.greenAreas === 0) gaps.push('No parks or other green areas are mapped in this region.');
  const suspect = region.roadNodes.filter((n) => n.flags.includes('suspectLevelConnection')).length;
  if (suspect > 0) gaps.push(`${suspect} road node(s) join ways on different levels mid-way; treated as not connected.`);
  return gaps;
}
