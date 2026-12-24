/**
 * Builds the road network topology from OSM ways.
 *
 * Rules (see docs/geographic-data.md, "Road topology and grade separation"):
 *  1. Ways connect ONLY through shared OSM node ids. Geometric crossings never create
 *     junctions, so a mapped underpass or flyover stays separate from the road it crosses.
 *  2. A shared node that sits in the middle of two ways on different vertical levels is
 *     treated as a mapping error: it is flagged `suspectLevelConnection` and split per level,
 *     so the ways do not connect there. Ramps that END on a node of another level still connect.
 *  3. Where a way leaves the region square it is cut, and a `boundary` node is created.
 */
import {
  clipPolylineToBounds,
  pickVertices,
  roundFlat,
  simplifyPolylineIndices,
  type Bounds2,
  type QualityFlag,
  type RoadNode,
} from '../../packages/engine/src/index.ts';

export interface RawWay {
  readonly osmId: number;
  /** Projected, unrounded flat coordinates. */
  readonly coords: readonly number[];
  readonly nodeIds: readonly number[];
  /** Effective vertical level used for grade separation. */
  readonly level: number;
}

export interface NetworkPiece {
  readonly way: RawWay;
  readonly pieceIndex: number;
  readonly pieceCount: number;
  readonly polyline: number[];
  readonly vertexNodes: number[];
  readonly clipped: boolean;
  readonly simplified: boolean;
}

export interface RoadNetwork {
  readonly pieces: NetworkPiece[];
  readonly nodes: RoadNode[];
  readonly suspectNodeIds: number[];
}

/** Effective level: the layer tag if present, else bridges +1, tunnels -1, else 0. */
export function effectiveLevel(layer: number | null, bridge: boolean, tunnel: boolean): number {
  if (layer !== null) return layer;
  if (bridge) return 1;
  if (tunnel) return -1;
  return 0;
}

interface Usage {
  readonly way: number;
  readonly vertex: number;
  readonly interior: boolean;
  readonly level: number;
}

export function buildRoadNetwork(ways: readonly RawWay[], square: Bounds2, toleranceM: number): RoadNetwork {
  const sorted = [...ways].sort((a, b) => a.osmId - b.osmId);

  // 1. Node usage across all network ways.
  const usage = new Map<number, Usage[]>();
  sorted.forEach((w, wi) => {
    const last = w.nodeIds.length - 1;
    w.nodeIds.forEach((nid, vi) => {
      const list = usage.get(nid) ?? [];
      list.push({ way: wi, vertex: vi, interior: vi !== 0 && vi !== last, level: w.level });
      usage.set(nid, list);
    });
  });

  // 2. Detect suspect level connections.
  const suspect = new Set<number>();
  for (const [nid, list] of usage) {
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i] as Usage;
        const b = list[j] as Usage;
        if (a.way !== b.way && a.level !== b.level && a.interior && b.interior) {
          suspect.add(nid);
          break outer;
        }
      }
    }
  }

  const keyFor = (wayIdx: number, vertex: number): string => {
    const w = sorted[wayIdx] as RawWay;
    const nid = w.nodeIds[vertex] as number;
    return suspect.has(nid) ? `n${nid}@${w.level}` : `n${nid}`;
  };
  const isJunction = (wayIdx: number, vertex: number): boolean => {
    const w = sorted[wayIdx] as RawWay;
    if (vertex === 0 || vertex === w.nodeIds.length - 1) return true;
    const nid = w.nodeIds[vertex] as number;
    // Suspect nodes are kept as (separate, per-level, flagged) network nodes so the data
    // shows where the source mapping was ambiguous.
    if (suspect.has(nid)) return true;
    return (usage.get(nid) ?? []).length >= 2;
  };

  // 3. Node registry (deterministic: order of first appearance in osm-id-sorted ways).
  const nodes: RoadNode[] = [];
  const index = new Map<string, number>();
  const onEdge = (x: number, z: number) =>
    Math.abs(x - square.minX) < 1e-6 || Math.abs(x - square.maxX) < 1e-6 || Math.abs(z - square.minZ) < 1e-6 || Math.abs(z - square.maxZ) < 1e-6;
  const register = (key: string, x: number, z: number, osmNodeId: number | null): number => {
    const existing = index.get(key);
    if (existing !== undefined) return existing;
    const flags: QualityFlag[] = osmNodeId !== null && suspect.has(osmNodeId) ? ['suspectLevelConnection'] : [];
    const node: RoadNode = { x, z, osmNodeId, boundary: osmNodeId === null || onEdge(x, z), flags };
    nodes.push(node);
    index.set(key, nodes.length - 1);
    return nodes.length - 1;
  };

  // 4. Clip, mark network vertices, simplify between them.
  const pieces: NetworkPiece[] = [];
  sorted.forEach((w, wi) => {
    const clippedPieces = clipPolylineToBounds(w.coords, square);
    const wasClipped =
      clippedPieces.length !== 1 || clippedPieces[0]?.some((v) => v.source === null) === true;
    clippedPieces.forEach((piece, pieceIndex) => {
      const flat = roundFlat(piece.flatMap((v) => [v.x, v.z]));
      const marks: (string | null)[] = piece.map((v, k) => {
        const endpoint = k === 0 || k === piece.length - 1;
        if (v.source === null) return `b:w${w.osmId}:${pieceIndex}:${k}`;
        return endpoint || isJunction(wi, v.source) ? keyFor(wi, v.source) : null;
      });
      const keep = simplifyPolylineIndices(flat, toleranceM, (i) => marks[i] !== null);
      const polyline = pickVertices(flat, keep);
      const vertexNodes = keep.map((i) => {
        const key = marks[i];
        if (key === null || key === undefined) return -1;
        const v = piece[i];
        const osmNodeId = v?.source === null || v === undefined ? null : (w.nodeIds[v.source] as number);
        return register(key, flat[2 * i] as number, flat[2 * i + 1] as number, osmNodeId);
      });
      pieces.push({
        way: w,
        pieceIndex,
        pieceCount: clippedPieces.length,
        polyline,
        vertexNodes,
        clipped: wasClipped,
        simplified: keep.length < piece.length,
      });
    });
  });

  return { pieces, nodes, suspectNodeIds: [...suspect].sort((a, b) => a - b) };
}
