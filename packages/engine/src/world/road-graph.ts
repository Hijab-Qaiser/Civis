/**
 * Road network graph built from the mapped topology in the region file (shared OSM nodes only;
 * grade-separated crossings are never connected). Used for connectivity checks and for the
 * network-efficiency part of the mobility metric.
 */
import { polylineLength } from '../geography/geometry.ts';
import type { RegionFile, RoadClass } from '../types/region.ts';

export interface GraphEdge {
  readonly from: number;
  readonly to: number;
  readonly lengthM: number;
  /** Mapped road feature id, or the player-built infrastructure id for new links. */
  readonly roadId: string;
  readonly roadClass: RoadClass;
}

export interface RoadGraph {
  readonly nodeCount: number;
  readonly adjacency: readonly (readonly GraphEdge[])[];
}

export interface ExtraEdge {
  readonly from: number;
  readonly to: number;
  readonly lengthM: number;
  readonly id: string;
  readonly roadClass: RoadClass;
}

/** Classes open to general motor traffic. */
export const DRIVABLE_CLASSES: ReadonlySet<RoadClass> = new Set<RoadClass>([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'track',
  'other',
]);

/** Main (arterial) classes used for capacity and gateways. */
export const MAIN_CLASSES: ReadonlySet<RoadClass> = new Set<RoadClass>(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);

export function buildDriveGraph(region: RegionFile, extra: readonly ExtraEdge[] = []): RoadGraph {
  const adjacency: GraphEdge[][] = Array.from({ length: region.roadNodes.length }, () => []);
  for (const road of region.roads) {
    if (!DRIVABLE_CLASSES.has(road.roadClass) || road.tags['access'] === 'no' || road.tags['access'] === 'private') continue;
    let prevVertex = -1;
    for (let v = 0; v < road.vertexNodes.length; v++) {
      const node = road.vertexNodes[v] as number;
      if (node === -1) continue;
      if (prevVertex !== -1) {
        const from = road.vertexNodes[prevVertex] as number;
        const lengthM = polylineLength(road.polyline.slice(prevVertex * 2, v * 2 + 2));
        const edge = { from, to: node, lengthM, roadId: road.id, roadClass: road.roadClass };
        (adjacency[from] as GraphEdge[]).push(edge);
        if (!road.oneway) (adjacency[node] as GraphEdge[]).push({ ...edge, from: node, to: from });
      }
      prevVertex = v;
    }
  }
  for (const e of extra) {
    if (e.from < 0 || e.to < 0 || e.from >= adjacency.length || e.to >= adjacency.length) continue;
    (adjacency[e.from] as GraphEdge[]).push({ from: e.from, to: e.to, lengthM: e.lengthM, roadId: e.id, roadClass: e.roadClass });
    (adjacency[e.to] as GraphEdge[]).push({ from: e.to, to: e.from, lengthM: e.lengthM, roadId: e.id, roadClass: e.roadClass });
  }
  return { nodeCount: adjacency.length, adjacency };
}

/** Single-source shortest path lengths (Dijkstra with a binary heap). Unreachable = Infinity. */
export function shortestDistances(graph: RoadGraph, source: number): Float64Array {
  const dist = new Float64Array(graph.nodeCount).fill(Infinity);
  if (source < 0 || source >= graph.nodeCount) return dist;
  dist[source] = 0;
  const heap: [number, number][] = [[0, source]];
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((heap[p] as [number, number])[0] <= item[0]) break;
      heap[i] = heap[p] as [number, number];
      i = p;
    }
    heap[i] = item;
  };
  const pop = (): [number, number] => {
    const top = heap[0] as [number, number];
    const last = heap.pop() as [number, number];
    if (heap.length > 0) {
      // Sift `last` down from the root.
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        let best = last[0];
        if (l < heap.length && (heap[l] as [number, number])[0] < best) {
          m = l;
          best = (heap[l] as [number, number])[0];
        }
        if (r < heap.length && (heap[r] as [number, number])[0] < best) m = r;
        if (m === i) break;
        heap[i] = heap[m] as [number, number];
        i = m;
      }
      heap[i] = last;
    }
    return top;
  };
  while (heap.length > 0) {
    const [d, u] = pop();
    if (d > (dist[u] as number)) continue;
    for (const e of graph.adjacency[u] ?? []) {
      const nd = d + e.lengthM;
      if (nd < (dist[e.to] as number)) {
        dist[e.to] = nd;
        push([nd, e.to]);
      }
    }
  }
  return dist;
}

/** Nodes reachable from `source` ignoring direction (weak connectivity). */
export function connectedComponentOf(graph: RoadGraph, source: number): Set<number> {
  const undirected: number[][] = Array.from({ length: graph.nodeCount }, () => []);
  graph.adjacency.forEach((edges) => edges.forEach((e) => {
    (undirected[e.from] as number[]).push(e.to);
    (undirected[e.to] as number[]).push(e.from);
  }));
  const seen = new Set<number>([source]);
  const stack = [source];
  while (stack.length > 0) {
    const u = stack.pop() as number;
    for (const v of undirected[u] ?? []) if (!seen.has(v)) {
      seen.add(v);
      stack.push(v);
    }
  }
  return seen;
}

/**
 * Deterministic origin–destination node set for network efficiency: boundary nodes on main
 * roads (where traffic enters and leaves the region), evenly spread by angle, capped at `max`.
 */
export function gatewayNodes(region: RegionFile, max = 12): number[] {
  const onMain = new Set<number>();
  for (const r of region.roads) {
    if (!MAIN_CLASSES.has(r.roadClass)) continue;
    for (const n of r.vertexNodes) if (n !== -1 && region.roadNodes[n]?.boundary) onMain.add(n);
  }
  const nodes = [...onMain].map((i) => ({ i, a: Math.atan2(region.roadNodes[i]?.z ?? 0, region.roadNodes[i]?.x ?? 0) })).sort((p, q) => p.a - q.a || p.i - q.i);
  if (nodes.length <= max) return nodes.map((n) => n.i);
  const out: number[] = [];
  for (let k = 0; k < max; k++) out.push((nodes[Math.floor((k * nodes.length) / max)] as { i: number }).i);
  return out;
}
