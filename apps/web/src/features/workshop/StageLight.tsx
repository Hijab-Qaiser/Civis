import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';

/** Shared light for Workshop models: a low warm key, a cool rim, and a pool of light that fades into the page. */
export function StageLight({ size, shadowRadius = 2.2 }: { size: number; shadowRadius?: number }) {
  const pool = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.7)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => pool.dispose(), [pool]);
  const s = size * 1.6;
  return (
    <>
      <hemisphereLight args={['#e6e8ee', '#5a4c3e', 1]} />
      <directionalLight position={[-size * 1.3, size * 1.7, size]} intensity={3} color="#ffe3bf" castShadow shadow-mapSize={[2048, 2048]} shadow-radius={shadowRadius} shadow-normalBias={0.05} shadow-camera-left={-s} shadow-camera-right={s} shadow-camera-top={s} shadow-camera-bottom={-s} shadow-camera-far={size * 8} />
      <directionalLight position={[size, size * 0.7, -size * 1.2]} intensity={0.7} color="#aecbe8" />
      {/* Translucent, so tanks below ground stay visible. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[size * 1.7, 72]} />
        <meshStandardMaterial color="#57514a" map={pool} transparent opacity={0.85} depthWrite={false} roughness={1} />
      </mesh>
    </>
  );
}
