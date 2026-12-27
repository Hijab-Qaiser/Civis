import { describe, expect, it } from 'vitest';
import { formatConditionValue, formatDelta, formatDistance, formatMetric, formatPC, formatShare } from './format.ts';

describe('format', () => {
  it('formats planning credits without changing their value', () => {
    expect(formatPC(1250)).toBe('1,250 PC');
    expect(formatPC(1249.6)).toBe('1,250 PC');
    expect(formatPC(0)).toBe('0 PC');
    expect(formatPC(5000, { unlimited: true })).toBe('Unlimited');
  });

  it('keeps the engine one-decimal metric precision', () => {
    expect(formatMetric(45.8)).toBe('45.8');
    expect(formatMetric(40)).toBe('40.0');
  });

  it('signs deltas with a true minus and a neutral zero', () => {
    expect(formatDelta(1.44)).toBe('+1.4');
    expect(formatDelta(-0.6)).toBe('−0.6');
    expect(formatDelta(0.04)).toBe('±0.0');
  });

  it('formats shares, distances and condition units', () => {
    expect(formatShare(0.354)).toBe('35%');
    expect(formatDistance(54153.76)).toBe('54.2 km');
    expect(formatDistance(294)).toBe('294 m');
    expect(formatConditionValue(10000, 'PC')).toBe('10,000 PC');
    expect(formatConditionValue(0.3, 'share')).toBe('30%');
    expect(formatConditionValue(65, 'points')).toBe('65.0');
    expect(formatConditionValue(2, 'items')).toBe('2');
  });
});
