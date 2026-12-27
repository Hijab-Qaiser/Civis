import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useSnapshot } from '../stores/snapshot.ts';
import { PLAYER_INFRASTRUCTURE } from './layers/InfrastructureLayer.tsx';

/**
 * Lets the report take pictures of the city: the view as it is, and the same view without anything
 * the player built. Each renders one frame and copies it, scaled down, to a JPEG data URL.
 * Rendering and reading in the same task works without preserveDrawingBuffer.
 */
export function SnapshotRegistrar() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const picture = () => {
      gl.render(scene, camera);
      const src = gl.domElement;
      const scale = Math.min(1, 1600 / Math.max(src.width, src.height));
      const c = document.createElement('canvas');
      c.width = Math.round(src.width * scale);
      c.height = Math.round(src.height * scale);
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(src, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86);
    };
    const capture = () => {
      const built = scene.getObjectByName(PLAYER_INFRASTRUCTURE);
      try {
        const after = picture();
        if (!after) return null;
        if (!built) return { after, before: null };
        // The shadow map is static, so it has to be redrawn without the buildings' shadows, and back.
        built.visible = false;
        gl.shadowMap.needsUpdate = true;
        return { after, before: picture() };
      } catch {
        return null;
      } finally {
        if (built) {
          built.visible = true;
          gl.shadowMap.needsUpdate = true;
          invalidate();
        }
      }
    };
    useSnapshot.setState({ capture });
    return () => {
      if (useSnapshot.getState().capture === capture) useSnapshot.setState({ capture: null });
    };
  }, [gl, scene, camera, invalidate]);
  return null;
}
