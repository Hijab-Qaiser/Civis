import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fiber = vi.hoisted(() => ({ invalidate: vi.fn(), frame: (_s: unknown, _dt: number) => {} }));
vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (s: unknown) => unknown) => pick({ invalidate: fiber.invalidate }),
  useFrame: (f: typeof fiber.frame) => void (fiber.frame = f),
}));
import { useAmbientFrame } from './use-ambient-frame.ts';

/** Draws a frame at each 60 Hz refresh for which one was requested, for one second. */
function framesInOneSecond(extraFrames = false): number {
  let requested = false;
  let frames = 0;
  fiber.invalidate.mockImplementation(() => void (requested = true));
  fiber.frame(null, 1 / 60);
  for (let i = 0; i < 60; i++) {
    vi.advanceTimersByTime(1000 / 60);
    if (!requested && !(extraFrames && i < 30)) continue;
    requested = false;
    frames++;
    fiber.frame(null, 1 / 60);
  }
  return frames;
}

describe('decorative animation frames', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('asks for every frame without a cap, about 30 a second with one, and none when still', () => {
    const { rerender, unmount } = renderHook(({ on, cap }: { on: boolean; cap: number | null }) => useAmbientFrame(on, cap, () => {}), { initialProps: { on: true, cap: null as number | null } });
    expect(framesInOneSecond()).toBe(60);
    rerender({ on: true, cap: 30 });
    const capped = framesInOneSecond();
    expect(capped).toBeGreaterThanOrEqual(25);
    expect(capped).toBeLessThanOrEqual(31);
    rerender({ on: false, cap: 30 });
    expect(framesInOneSecond()).toBe(0);
    unmount();
  });

  it('does not pile up requests while the camera is also drawing', () => {
    renderHook(() => useAmbientFrame(true, 30, () => {}));
    framesInOneSecond(true);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });
});
