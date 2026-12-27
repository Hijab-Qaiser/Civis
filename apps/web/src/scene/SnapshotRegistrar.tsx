import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useSnapshot } from '../stores/snapshot.ts';

/**
 * Lets the report take a picture of the city: renders one frame and copies it, scaled down, to a
 * JPEG data URL. Rendering and reading in the same task works without preserveDrawingBuffer.
 */
export function SnapshotRegistrar() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const capture = () => {
      try {
        gl.render(scene, camera);
        const src = gl.domElement;
        const scale = Math.min(1, 1280 / src.width);
        const c = document.createElement('canvas');
        c.width = Math.round(src.width * scale);
        c.height = Math.round(src.height * scale);
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(src, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.86);
      } catch {
        return null;
      }
    };
    useSnapshot.setState({ capture });
    return () => {
      if (useSnapshot.getState().capture === capture) useSnapshot.setState({ capture: null });
    };
  }, [gl, scene, camera]);
  return null;
}
