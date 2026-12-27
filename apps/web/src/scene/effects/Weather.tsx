import { useEffect, useMemo } from 'react';
import { BufferGeometry, Color, Float32BufferAttribute, ShaderMaterial } from 'three';
import type { Bounds2 } from '@civis/engine';
import { seededRandom } from '../geometry/random.ts';
import { useAmbientFrame } from './use-ambient-frame.ts';

/**
 * Simulated rainfall, shown while one of the engine's scenario events raises the design storm
 * (for example the hypothetical monsoon downpour in Floodproof). A visual simulation element, not
 * a weather observation. Animated on the GPU; frozen under reduced motion.
 */
export function Rain({ bounds, intensity, animate, maxFps }: { bounds: Bounds2; intensity: number; animate: boolean; maxFps: number | null }) {
  const height = 220;
  const geometry = useMemo(() => {
    const rand = seededRandom(7);
    const n = Math.round(2200 * Math.min(1.6, intensity));
    const pos = new Float32Array(n * 6);
    const tip = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = bounds.minX + rand() * (bounds.maxX - bounds.minX);
      const z = bounds.minZ + rand() * (bounds.maxZ - bounds.minZ);
      const y = rand() * height;
      pos.set([x, y, z, x, y, z], i * 6);
      tip[i * 2 + 1] = 1;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('tip', new Float32BufferAttribute(tip, 1));
    return g;
  }, [bounds, intensity]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: 0 }, height: { value: height }, color: { value: new Color('#aecbe8') } },
        vertexShader:
          'attribute float tip; uniform float time; uniform float height; varying float vTip; void main(){ vec3 p = position; p.y = mod(p.y - time * 95.0, height) + tip * 7.0; p.x += tip * 1.2; vTip = tip; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
        fragmentShader: 'uniform vec3 color; varying float vTip; void main(){ gl_FragColor = vec4(color, 0.08 + 0.3 * vTip); }',
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  useAmbientFrame(animate, maxFps, (dt) => {
    (material.uniforms.time as { value: number }).value += dt;
  });

  return <lineSegments geometry={geometry} material={material} raycast={() => {}} renderOrder={9} frustumCulled={false} />;
}
