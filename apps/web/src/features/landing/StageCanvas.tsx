import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, Fog, PCFSoftShadowMap, PerspectiveCamera, SRGBColorSpace } from 'three';
import type { RegionRenderData } from '@civis/engine';
import { CityScene, setHaze } from '../../scene/CityScene.tsx';
import type { Ambient } from '../../scene/effects/ambient.ts';
import type { QualityProfile } from '../../scene/quality.ts';
import { poseAt, type Pose, type Shot } from './shots.ts';

export interface StageInput {
  /** Scroll position in chapters (0 = hero). */
  position: number;
  /** Extra turn from dragging, radians. */
  yaw: number;
}

/** Moves the camera between shots as the page scrolls, and sways gently while `moving`. */
function Director({ data, shots, input, moving, instant, slow, onShown }: { data: RegionRenderData; shots: readonly Shot[]; input: RefObject<StageInput>; moving: boolean; instant: boolean; slow: boolean; onShown: (regionId: string) => void }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const scene = useThree((s) => s.scene);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const pose = useRef<Pose | null>(null);
  const clock = useRef(0);
  const regionId = data.region.regionId;
  const frame = useMemo(() => {
    const b = data.region.bounds.local;
    return { size: Math.max(b.maxX - b.minX, b.maxZ - b.minZ), cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2 };
  }, [data]);

  // Wide screens leave room for the text on the left; tall ones below the model.
  const tall = width / height < 0.9;
  useEffect(() => {
    camera.fov = tall ? 38 : 28;
    if (tall) camera.setViewOffset(width, height, 0, height * 0.17, width, height);
    else camera.setViewOffset(width, height, -width * Math.min(0.19, Math.max(0, (width - 700) / 3600)), height * 0.02, width, height);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, tall, width, height, invalidate]);

  useEffect(() => {
    pose.current = null;
    invalidate();
    // Two frames: the first uploads the new region, the second is on screen.
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => onShown(regionId));
    });
    return () => cancelAnimationFrame(id);
  }, [regionId, invalidate, onShown]);

  useEffect(() => {
    const wake = () => invalidate();
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('pointermove', wake, { passive: true });
    return () => {
      window.removeEventListener('scroll', wake);
      window.removeEventListener('pointermove', wake);
    };
  }, [invalidate]);
  useEffect(() => invalidate(), [moving, invalidate]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const at = instant ? Math.round(input.current.position) : input.current.position;
    const target = poseAt(shots, at, regionId) ?? pose.current;
    if (!target) return;
    if (moving) clock.current += dt;
    const goal = { ...target, azimuth: target.azimuth + input.current.yaw + Math.sin(clock.current * 0.11) * 0.3 };
    const now = pose.current ?? { ...goal };
    const k = instant || !pose.current ? 1 : 1 - Math.exp(-dt * 3.6);
    let travelling = false;
    for (const key of Object.keys(goal) as (keyof Pose)[]) {
      const d = goal[key] - now[key];
      if (Math.abs(d) > 0.0004) travelling = true;
      now[key] += d * k;
    }
    pose.current = now;
    const { size, cx, cz } = frame;
    const tx = cx + now.x * size;
    const tz = cz + now.z * size;
    const r = now.radius * size * (tall ? 1.05 : 1);
    camera.position.set(tx + Math.sin(now.azimuth) * r, now.height * size * (tall ? 1.15 : 1), tz + Math.cos(now.azimuth) * r);
    camera.lookAt(tx, 0, tz);
    if (scene.fog instanceof Fog) setHaze(scene.fog, size, now.haze);
    if (moving || travelling) {
      if (slow) window.setTimeout(invalidate, 24);
      else invalidate();
    }
  });
  return null;
}

/** The 3D part of the landing page, in its own chunk so the page's text never waits for it. */
export default function StageCanvas({ data, shots, input, ambient, quality, moving, reduced, onShown }: { data: RegionRenderData; shots: readonly Shot[]; input: RefObject<StageInput>; ambient: Ambient; quality: QualityProfile; moving: boolean; reduced: boolean; onShown: (regionId: string) => void }) {
  return (
    <Canvas
      frameloop="demand"
      shadows={quality.shadows ? { type: PCFSoftShadowMap } : false}
      dpr={[1, 1.5]}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ fov: 28, near: 2, far: 12000 }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping;
        gl.outputColorSpace = SRGBColorSpace;
      }}
      aria-hidden
    >
      <CityScene data={data} index={null} quality={quality} showcase still={!moving} ambient={ambient} />
      <Director data={data} shots={shots} input={input} moving={moving} instant={reduced} slow={quality.tier === 'low'} onShown={onShown} />
    </Canvas>
  );
}
