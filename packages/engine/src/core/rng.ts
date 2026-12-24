/**
 * Deterministic pseudo-random numbers (mulberry32). The generator state is a single 32-bit
 * integer stored in the game state, so saves, undo and replays reproduce the same events.
 */

export interface RngStep {
  /** Uniform value in [0, 1). */
  readonly value: number;
  /** Next generator state, always an unsigned 32-bit integer. */
  readonly nextState: number;
}

export function rngNext(state: number): RngStep {
  const s = (state + 0x6d2b79f5) | 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: s >>> 0 };
}

/** Normalise any integer seed into a valid generator state. */
export function seedState(seed: number): number {
  if (!Number.isFinite(seed)) return 0x9e3779b9;
  return Math.trunc(seed) >>> 0;
}
