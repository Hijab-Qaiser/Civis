/**
 * Presentation of engine errors. The text always comes from the engine (`message` is written for
 * players); the UI only adds a tone for the icon and colour, and never invents a reason.
 */
import type { EngineError } from '@civis/engine';

export type ErrorTone = 'location' | 'collision' | 'money' | 'limit' | 'game' | 'data' | 'input';

const TONES: Record<string, ErrorTone> = {
  OUTSIDE_EDITABLE_ZONE: 'location',
  OUT_OF_BOUNDS: 'location',
  RESTRICTED_AREA: 'location',
  NO_ROAD_ACCESS: 'location',
  NOT_ELIGIBLE_TARGET: 'location',
  COLLISION_BUILDING: 'collision',
  COLLISION_ROAD: 'collision',
  COLLISION_WATER: 'collision',
  COLLISION_INFRASTRUCTURE: 'collision',
  INSUFFICIENT_FUNDS: 'money',
  MAX_QUANTITY_REACHED: 'limit',
  ALREADY_APPLIED: 'limit',
  UPGRADE_UNAVAILABLE: 'limit',
  NOT_AVAILABLE_IN_SCENARIO: 'limit',
  GAME_OVER: 'game',
  NO_ACTIVE_GAME: 'game',
  NOTHING_TO_UNDO: 'game',
  NOTHING_TO_REDO: 'game',
  REGION_NOT_LOADED: 'data',
  REGION_DATA_INVALID: 'data',
  UNKNOWN_REGION: 'data',
  SAVE_INVALID: 'data',
  SAVE_UNSUPPORTED_VERSION: 'data',
  INCOMPATIBLE_MAP_VERSION: 'data',
  SAVE_TOO_LARGE: 'data',
  STORAGE_ERROR: 'data',
};

export function errorTone(code: string): ErrorTone {
  return TONES[code] ?? 'input';
}

export interface PresentedErrors {
  readonly headline: string;
  readonly items: readonly { readonly code: string; readonly message: string; readonly tone: ErrorTone }[];
}

/** Every problem the engine reported, in its order, with the first one as the headline. */
export function presentErrors(errors: readonly EngineError[]): PresentedErrors {
  const items = errors.map((e) => ({ code: e.code, message: e.message, tone: errorTone(e.code) }));
  const first = items[0];
  const headline = !first ? 'Something went wrong.' : items.length === 1 ? first.message : `${items.length} problems: ${first.message}`;
  return { headline, items };
}
