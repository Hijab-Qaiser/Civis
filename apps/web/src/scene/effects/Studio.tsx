import { useEffect, useMemo } from 'react';
import { BackSide, CanvasTexture, Color, ShaderMaterial, SRGBColorSpace } from 'three';

/**
 * The "architectural model" studio around the mapped plinth: a soft gradient sky dome and a pool
 * of light on the dark table, so the model reads as a lit miniature rather than floating in
 * black. Purely decorative; nothing here is geography.
 */
export function Studio({ cx, cz, size, tableY }: { cx: number; cz: number; size: number; tableY: number }) {
  const sky = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new Color('#0f0d0c') }, horizon: { value: new Color('#1f1b18') }, glow: { value: new Color('#332d28') } },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'uniform vec3 top; uniform vec3 horizon; uniform vec3 glow; varying vec3 vDir; void main(){ float h = clamp(vDir.y, -0.2, 1.0); vec3 c = mix(horizon, top, smoothstep(0.0, 0.55, h)); c = mix(c, glow, 0.35 * (1.0 - smoothstep(0.0, 0.18, abs(h)))); gl_FragColor = vec4(c, 1.0); }',
      }),
    [],
  );
  useEffect(() => () => sky.dispose(), [sky]);

  const pool = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, 'rgba(74, 68, 61, 0.95)');
      grad.addColorStop(0.45, 'rgba(43, 39, 35, 0.6)');
      grad.addColorStop(1, 'rgba(19, 17, 16, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => pool.dispose(), [pool]);

  return (
    <group name="studio" raycast={() => {}}>
      <mesh material={sky} position={[cx, 0, cz]} raycast={() => {}} renderOrder={-10}>
        <sphereGeometry args={[size * 5.5, 32, 16]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[cx, tableY + 0.05, cz]} raycast={() => {}}>
        <planeGeometry args={[size * 3.2, size * 3.2]} />
        <meshBasicMaterial map={pool} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}
