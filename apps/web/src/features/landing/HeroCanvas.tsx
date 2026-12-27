import { useEffect, useLayoutEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace } from 'three';
import type { RegionRenderData } from '@civis/engine';
import { CityScene } from '../../scene/CityScene.tsx';
import type { QualityProfile } from '../../scene/quality.ts';

/** A slow turntable orbit around the model, like a miniature on a display stand. */
function Turntable({ data, spinning }: { data: RegionRenderData; spinning: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const angle = useRef(0.75);
  const b = data.region.bounds.local;
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const place = () => {
    const r = size * 1.02;
    camera.position.set(cx + Math.sin(angle.current) * r, size * 0.58, cz + Math.cos(angle.current) * r);
    camera.lookAt(cx, -size * 0.04, cz);
  };
  useLayoutEffect(() => {
    place();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  useEffect(() => {
    if (spinning) invalidate();
  }, [spinning, invalidate]);
  useFrame((_, dt) => {
    if (!spinning) return;
    angle.current += Math.min(dt, 0.05) * 0.07;
    place();
    invalidate();
  });
  return null;
}

/** The 3D part of the landing hero, in its own chunk (see HeroCity). */
export default function HeroCanvas({ data, quality, spinning, onReady }: { data: RegionRenderData; quality: QualityProfile; spinning: boolean; onReady: () => void }) {
  return (
    <Canvas
      frameloop="demand"
      shadows={quality.shadows ? { type: PCFSoftShadowMap } : false}
      dpr={[1, Math.min(2, quality.maxDpr)]}
      gl={{ antialias: quality.antialias, powerPreference: 'high-performance' }}
      camera={{ fov: 30, near: 2, far: 12000 }}
      onCreated={(s) => {
        s.gl.toneMapping = ACESFilmicToneMapping;
        s.gl.outputColorSpace = SRGBColorSpace;
        requestAnimationFrame(onReady);
      }}
      aria-hidden
    >
      <CityScene data={data} index={null} quality={quality} showcase />
      <Turntable data={data} spinning={spinning} />
    </Canvas>
  );
}
