/**
 * Number formatting for engine values. Formatting only: no rounding that would change what a
 * value means (metrics keep the engine's one decimal, money keeps whole PC).
 */

const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const upToTwo = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

/** Planning credits (fictional currency), e.g. "1,250 PC". */
export function formatPC(value: number, { unlimited = false } = {}): string {
  if (unlimited) return 'Unlimited';
  return `${integer.format(Math.round(value))} PC`;
}

/** A 0–100 metric with the engine's one-decimal precision. */
export function formatMetric(value: number): string {
  return oneDecimal.format(value);
}

/** Signed change, e.g. "+1.4" or "−0.6" (true minus sign). Zero is "±0.0". */
export function formatDelta(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return `±${(0).toFixed(digits)}`;
  const abs = Math.abs(rounded).toFixed(digits);
  return rounded > 0 ? `+${abs}` : `−${abs}`;
}

/** A 0–1 share as a whole percentage. */
export function formatShare(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function formatNumber(value: number): string {
  return upToTwo.format(value);
}

/** Metres or kilometres. */
export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${oneDecimal.format(metres / 1000)} km` : `${integer.format(Math.round(metres))} m`;
}

/** Converts an objective/condition value to display text using its unit from the engine. */
export function formatConditionValue(value: number, unit: string): string {
  switch (unit) {
    case 'PC':
      return formatPC(value);
    case 'share':
      return formatShare(value);
    case 'points':
      return formatMetric(value);
    default:
      return formatNumber(value);
  }
}
