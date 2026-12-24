/**
 * Network efficiency on the mapped road topology: mean circuity (network distance ÷ straight
 * distance, capped at 4) over a fixed set of origin–destination pairs — the region's gateway
 * nodes plus the end nodes of every curated proposed link. Built links are added to the real
 * drive graph as extra edges, so their benefit comes from actual shortest paths.
 */
import { buildDriveGraph, shortestDistances, type ExtraEdge } from '../world/road-graph.ts';
import type { RegionContext } from '../world/region-context.ts';
import type { ProposedRoad, RegionSites } from '../world/sites.ts';

export const MAX_PAIR_CIRCUITY = 4;
const MIN_PAIR_DISTANCE_M = 100;

interface PairSet {
  readonly nodes: readonly number[];
  /** [i, j, straight] for node indices into `nodes`, reachable in the base graph. */
  readonly pairs: readonly (readonly [number, number, number])[];
}

const pairCache = new WeakMap<RegionContext, PairSet>();
const circuityCache = new WeakMap<RegionContext, Map<string, number>>();

function pairSet(ctx: RegionContext, sites: RegionSites): PairSet {
  const cached = pairCache.get(ctx);
  if (cached) return cached;
  const set = new Set<number>(ctx.gateways);
  for (const l of sites.proposedRoads) {
    set.add(l.fromNode);
    set.add(l.toNode);
  }
  const nodes = [...set].sort((a, b) => a - b);
  const dist = nodes.map((n) => shortestDistances(ctx.baseGraph, n));
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = ctx.region.roadNodes[nodes[i] as number];
      const b = ctx.region.roadNodes[nodes[j] as number];
      if (!a || !b) continue;
      const straight = Math.hypot(a.x - b.x, a.z - b.z);
      if (straight < MIN_PAIR_DISTANCE_M) continue;
      const d = Math.min((dist[i] as Float64Array)[nodes[j] as number] as number, (dist[j] as Float64Array)[nodes[i] as number] as number);
      if (Number.isFinite(d)) pairs.push([i, j, straight]);
    }
  }
  const out = { nodes, pairs };
  pairCache.set(ctx, out);
  return out;
}

export function linkEdges(links: readonly ProposedRoad[]): ExtraEdge[] {
  return links.map((l) => ({ from: l.fromNode, to: l.toNode, lengthM: l.lengthM, id: l.id, roadClass: l.roadClass }));
}

/** Mean capped circuity with the given proposed links built (cached by link set). */
export function networkCircuity(ctx: RegionContext, sites: RegionSites, builtLinks: readonly ProposedRoad[]): number {
  const key = builtLinks.map((l) => l.id).sort().join('|');
  let byKey = circuityCache.get(ctx);
  if (!byKey) {
    byKey = new Map();
    circuityCache.set(ctx, byKey);
  }
  const cached = byKey.get(key);
  if (cached !== undefined) return cached;
  const { nodes, pairs } = pairSet(ctx, sites);
  const graph = builtLinks.length === 0 ? ctx.baseGraph : buildDriveGraph(ctx.region, linkEdges(builtLinks));
  const dist = nodes.map((n) => shortestDistances(graph, n));
  let sum = 0;
  for (const [i, j, straight] of pairs) {
    const d = Math.min((dist[i] as Float64Array)[nodes[j] as number] as number, (dist[j] as Float64Array)[nodes[i] as number] as number);
    sum += Math.min(MAX_PAIR_CIRCUITY, d / straight);
  }
  const value = pairs.length === 0 ? 1 : sum / pairs.length;
  byKey.set(key, value);
  return value;
}
