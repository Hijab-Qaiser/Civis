import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import { create } from 'zustand';
import { registerSceneTestHandle } from '../engine-adapter/test-handle.ts';

export interface RenderStats {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  /** Smoothed milliseconds per rendered frame (only meaningful while the view is moving). */
  frameMs: number;
  framesRendered: number;
}

export const useRenderStats = create<RenderStats>()(() => ({ calls: 0, triangles: 0, geometries: 0, textures: 0, frameMs: 0, framesRendered: 0 }));

/**
 * Reads the renderer's own statistics after each rendered frame (for the performance overlay and
 * end-to-end measurements) and registers the read-only scene test handle.
 */
export function PerfProbe() {
  const gl = useThree((s) => s.gl);
  const cameraRef = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const last = useRef(0);
  const frames = useRef(0);
  const lastPublish = useRef(0);

  // Default priority (0): R3F keeps rendering; `gl.info` then holds the previous frame's numbers.
  useFrame(() => {
    const now = performance.now();
    const dt = last.current ? now - last.current : 0;
    last.current = now;
    frames.current += 1;
    if (now - lastPublish.current < 400) return;
    lastPublish.current = now;
    const info = gl.info;
    const prev = useRenderStats.getState();
    useRenderStats.setState({
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      frameMs: dt > 0 && dt < 1000 ? prev.frameMs * 0.6 + dt * 0.4 : prev.frameMs,
      framesRendered: frames.current,
    });
  });

  useEffect(() => {
    const v = new Vector3();
    registerSceneTestHandle({
      worldToScreen: (x, z, y = 0) => {
        v.set(x, y, z).project(cameraRef);
        if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return null;
        return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
      },
      // Read straight from the renderer: `gl.info` holds the totals of the last rendered frame.
      renderInfo: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures }),
    });
    return () => registerSceneTestHandle(null);
  }, [gl, cameraRef, size]);

  return null;
}
