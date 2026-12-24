/**
 * Structured errors. Engine operations never throw for invalid player input; they return a
 * failed ActionResult carrying one or more EngineErrors. Programming errors (bugs) may throw.
 */

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'UNKNOWN_REGION'
  | 'REGION_NOT_LOADED'
  | 'REGION_DATA_INVALID'
  | 'NO_ACTIVE_GAME'
  | 'GAME_OVER'
  | 'UNKNOWN_SCENARIO'
  | 'SCENARIO_REGION_MISMATCH'
  | 'UNKNOWN_DEFINITION'
  | 'NOT_AVAILABLE_IN_SCENARIO'
  | 'NOT_FOUND'
  | 'OUT_OF_BOUNDS'
  | 'OUTSIDE_EDITABLE_ZONE'
  | 'RESTRICTED_AREA'
  | 'COLLISION_BUILDING'
  | 'COLLISION_ROAD'
  | 'COLLISION_WATER'
  | 'COLLISION_INFRASTRUCTURE'
  | 'NO_ROAD_ACCESS'
  | 'NOT_ELIGIBLE_TARGET'
  | 'ALREADY_APPLIED'
  | 'MAX_QUANTITY_REACHED'
  | 'INVALID_OPERATION'
  | 'UPGRADE_UNAVAILABLE'
  | 'INSUFFICIENT_FUNDS'
  | 'BLUEPRINT_INVALID'
  | 'MISSING_REQUIRED_COMPONENT'
  | 'INCOMPATIBLE_COMPONENTS'
  | 'UNKNOWN_COMPONENT'
  | 'NOTHING_TO_UNDO'
  | 'NOTHING_TO_REDO'
  | 'SAVE_INVALID'
  | 'SAVE_UNSUPPORTED_VERSION'
  | 'INCOMPATIBLE_MAP_VERSION'
  | 'SAVE_TOO_LARGE'
  | 'STORAGE_ERROR';

export interface EngineError {
  readonly code: ErrorCode;
  readonly message: string;
  /** Request field the error relates to, e.g. "position" or "components[2]". */
  readonly field?: string;
  /** Machine-readable extra information (ids, amounts, limits). */
  readonly details?: Readonly<Record<string, string | number | boolean | null>>;
}

export function engineError(
  code: ErrorCode,
  message: string,
  extra: { field?: string; details?: Record<string, string | number | boolean | null> } = {},
): EngineError {
  return { code, message, ...(extra.field !== undefined ? { field: extra.field } : {}), ...(extra.details !== undefined ? { details: extra.details } : {}) };
}

export type Result<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly errors: readonly EngineError[] };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T = never>(...errors: EngineError[]): Result<T> {
  return { ok: false, errors };
}
