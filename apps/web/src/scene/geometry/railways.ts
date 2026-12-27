/**
 * Mapped railways (the Orange Line at Lakshmi Chowk). Segments tagged as bridges are raised on a
 * deck with pillars and ramp down only where they meet a segment that is not raised; other
 * segments lie at grade. Tunnels are ghosted at ground level like road tunnels.
 */
import type { BufferGeometry } from 'three';
import type { RailwayFeature } from '@civis/engine';
import { FeatureRanges } from './feature-ranges.ts';
import { appendDeckSides, appendPillars, appendRibbon, densify, toGeometry } from './roads.ts';

/** Deck height of an elevated railway (illustrative; the data gives a level, not a height). */
export const RAIL_DECK_M = 9;
const TRACK_WIDTH_M = 9;
const MAX_RAMP_M = 120;

export interface RailwayMeshes {
  readonly deck: { geometry: BufferGeometry; ranges: FeatureRanges } | null;
  readonly sides: BufferGeometry | null;
  readonly pillars: Float32Array;
}

function endsMeet(a: readonly number[], ax: number, az: number): boolean {
  const n = a.length / 2;
  for (const i of [0, n - 1]) if (Math.hypot((a[i * 2] as number) - ax, (a[i * 2 + 1] as number) - az) < 2) return true;
  return false;
}

/** One Y per vertex: raised segments ramp down at ends that do not continue on another raised one. */
export function railProfile(r: RailwayFeature, all: readonly RailwayFeature[], line: readonly number[]): number[] {
  const n = line.length / 2;
  if (!r.bridge) return new Array<number>(n).fill(r.tunnel ? 0.03 : 0.09);
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push((cum[i - 1] as number) + Math.hypot((line[i * 2] as number) - (line[i * 2 - 2] as number), (line[i * 2 + 1] as number) - (line[i * 2 - 1] as number)));
  const total = cum[n - 1] as number;
  const raisedAt = (x: number, z: number) => all.some((o) => o !== r && o.bridge && endsMeet(o.polyline, x, z));
  const startUp = raisedAt(line[0] as number, line[1] as number);
  const endUp = raisedAt(line[(n - 1) * 2] as number, line[(n - 1) * 2 + 1] as number);
  const rampS = startUp ? 0 : Math.min(MAX_RAMP_M, total * 0.4);
  const rampE = endUp ? 0 : Math.min(MAX_RAMP_M, total * 0.4);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return cum.map((s) => RAIL_DECK_M * Math.min(rampS > 0 ? smooth(Math.min(1, s / rampS)) : 1, rampE > 0 ? smooth(Math.min(1, (total - s) / rampE)) : 1) + 0.09);
}

export function buildRailwayMeshes(railways: readonly RailwayFeature[]): RailwayMeshes {
  const pos: number[] = [];
  const side: number[] = [];
  const pillars: number[] = [];
  const ranges = new FeatureRanges();
  for (const r of railways) {
    const line = r.bridge ? densify(r.polyline, 8) : r.polyline;
    const ys = railProfile(r, railways, line);
    ranges.push(r.id, appendRibbon(pos, line, TRACK_WIDTH_M, ys));
    if (r.bridge) {
      appendDeckSides(side, line, TRACK_WIDTH_M, ys);
      appendPillars(pillars, line, ys);
    }
  }
  return {
    deck: pos.length ? { geometry: toGeometry(pos), ranges } : null,
    sides: side.length ? toGeometry(side) : null,
    pillars: new Float32Array(pillars),
  };
}
