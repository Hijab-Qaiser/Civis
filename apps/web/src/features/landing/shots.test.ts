import { describe, expect, it } from 'vitest';
import { HERO, poseAt, SCENARIO_SHOTS } from './shots.ts';

const shots = [HERO, SCENARIO_SHOTS['clean-air']!, SCENARIO_SHOTS.floodproof!, SCENARIO_SHOTS.gridlock!];

describe('landing camera', () => {
  it('starts and ends exactly on the framed shots, however far the page is over-scrolled', () => {
    expect(poseAt(shots, -1, HERO.regionId)).toMatchObject({ azimuth: HERO.azimuth, radius: HERO.radius, height: HERO.height });
    expect(poseAt(shots, 9, 'kalma-chowk')).toMatchObject({ radius: SCENARIO_SHOTS.gridlock!.radius, height: SCENARIO_SHOTS.gridlock!.height });
  });

  it('glides between two shots of the same region', () => {
    const half = poseAt(shots, 0.5, 'gulberg-liberty')!;
    expect(half.radius).toBeCloseTo((HERO.radius + SCENARIO_SHOTS['clean-air']!.radius) / 2);
  });

  it('never uses a shot framed for another region', () => {
    expect(poseAt(shots, 1.5, 'lakshmi-chowk')!.height).toBe(SCENARIO_SHOTS.floodproof!.height);
    expect(poseAt(shots, 0.5, 'kalma-chowk')).toBeNull();
  });
});
