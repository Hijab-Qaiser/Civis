import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

/**
 * Runs a decorative animation and keeps frames coming while it is on. `maxFps` limits only the
 * frames this animation asks for (low quality uses 30 to save battery and heat on phones);
 * camera moves still render at the full rate.
 */
export function useAmbientFrame(animate: boolean, maxFps: number | null, step: (dt: number) => void): void {
  const invalidate = useThree((s) => s.invalidate);
  const timer = useRef(0);
  useEffect(() => {
    if (animate) invalidate();
    return () => {
      window.clearTimeout(timer.current);
      timer.current = 0;
    };
  }, [animate, maxFps, invalidate]);
  useFrame((_, dt) => {
    if (!animate) return;
    step(Math.min(dt, 0.1));
    if (maxFps === null) return invalidate();
    // One pending timer at a time, however many frames the camera causes meanwhile. The timer
    // fires slightly early because the frame itself waits for the next display refresh.
    if (timer.current) return;
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      invalidate();
    }, Math.max(0, 1000 / maxFps - 12));
  });
}
