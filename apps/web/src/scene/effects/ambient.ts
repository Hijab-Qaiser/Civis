/**
 * What the decorative effects show, derived from engine state only: rain while an engine event
 * raises the design storm, haze from the simulated air-quality score in Clean Air (and smog
 * events), and vehicle density from the simulated volume/capacity ratio. Visual cues, never data.
 */
import { activeModifiers, type GameState, type SimulationResult } from '@civis/engine';

export interface Ambient {
  /** 0 = dry; > 0 while a storm event is active (stormMultiplier − 1, scaled). */
  readonly rain: number;
  /** 0–1 visual haze. */
  readonly haze: number;
  /** Simulated volume/capacity ratio (1 ≈ at capacity). */
  readonly congestion: number;
  /** Names of the active simulated events, for the legend and banner. */
  readonly events: readonly string[];
}

export const CALM: Ambient = { rain: 0, haze: 0, congestion: 0.8, events: [] };

export function ambientFor(state: GameState, sim: SimulationResult | null): Ambient {
  const mods = activeModifiers(state);
  const storm = Math.max(1, ...mods.map((m) => m.stormMultiplier));
  const pollution = mods.reduce((s, m) => s + Math.max(0, m.backgroundPollutionDelta), 0);
  const air = sim?.metrics.airQuality ?? 60;
  const scenarioHaze = state.scenarioId === 'clean-air' ? Math.min(0.55, Math.max(0, (58 - air) / 58)) : 0;
  const events = state.events.filter((e) => mods.some((m) => m.id === `${e.eventId}@${e.turn}`)).map((e) => e.label);
  return {
    rain: storm > 1 ? Math.min(1.6, (storm - 1) * 4) : 0,
    haze: Math.min(0.8, scenarioHaze + pollution / 12),
    congestion: sim?.traffic.volumeCapacityRatio ?? 0.8,
    events,
  };
}
