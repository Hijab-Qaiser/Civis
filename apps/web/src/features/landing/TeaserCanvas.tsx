import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, Group, MeshStandardMaterial, SRGBColorSpace, type PerspectiveCamera } from 'three';
import type { BlueprintComponentRef } from '@civis/engine';
import { partsGeometry } from '../../scene/models/geometry.ts';
import type { Footprint } from '../../scene/models/parts.ts';
import { cx } from '../../utilities/cx.ts';
import { StageLight } from '../workshop/StageLight.tsx';
import { stageGroups, type StageGroup } from '../workshop/stage-groups.ts';

function Piece({ group, explode }: { group: StageGroup; explode: { current: number } }) {
  const ref = useRef<Group>(null);
  const geometry = useMemo(() => partsGeometry(group.parts), [group.parts]);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.04 }), []);
  useEffect(
    () => () => {
      geometry?.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const t = explode.current;
    g.position.set(group.offset[0] * t, group.offset[1] * t, group.offset[2] * t);
  });
  if (!geometry) return null;
  return (
    <group ref={ref}>
      <mesh geometry={geometry} material={material} castShadow receiveShadow />
    </group>
  );
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Comes together and turns as the page scrolls past. With reduced motion it stays half open. */
function Motion({ still, size, explode, box }: { still: boolean; size: number; explode: { current: number }; box: RefObject<HTMLElement | null> }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const now = useRef<number | null>(null);
  const wide = width / height > 1.1;
  useEffect(() => {
    if (wide) camera.setViewOffset(width, height, -width * 0.17, 0, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    invalidate();
    const wake = () => invalidate();
    window.addEventListener('scroll', wake, { passive: true });
    return () => window.removeEventListener('scroll', wake);
  }, [camera, wide, width, height, invalidate]);
  useFrame((_, dt) => {
    const r = box.current?.getBoundingClientRect();
    // 0 while the section enters, 1 once it fills the screen.
    const goal = still || !r ? 0.45 : clamp(1 - r.top / (window.innerHeight * 0.85));
    now.current = now.current === null || still ? goal : now.current + (goal - now.current) * (1 - Math.exp(-Math.min(dt, 0.05) * 5));
    const t = now.current;
    explode.current = 1.15 * (1 - t * t * (3 - 2 * t));
    const a = 0.35 + t * 0.55;
    const d = size * (wide ? 2.5 : 2.9);
    camera.position.set(Math.sin(a) * d, size * 1.15, Math.cos(a) * d);
    camera.lookAt(0, size * 0.18, 0);
    if (Math.abs(goal - t) > 0.0005) invalidate();
  });
  return null;
}

/** The 3D part of the Workshop preview, in its own chunk (see WorkshopTeaser). */
export default function TeaserCanvas({ baseId, footprint, components, box, still }: { baseId: string; footprint: Footprint; components: readonly BlueprintComponentRef[]; box: RefObject<HTMLElement | null>; still: boolean }) {
  const groups = useMemo(() => stageGroups(baseId, footprint, components), [baseId, footprint, components]);
  const explode = useRef(1);
  const [ready, setReady] = useState(false);
  const size = Math.max(footprint.width, footprint.depth);
  return (
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 1.5]}
      camera={{ fov: 28, near: 0.5, far: 2000 }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping;
        gl.outputColorSpace = SRGBColorSpace;
        requestAnimationFrame(() => setReady(true));
      }}
      aria-hidden
      className={cx('transition-opacity duration-1000', ready ? 'opacity-100' : 'opacity-0')}
    >
      <Motion still={still} size={size} explode={explode} box={box} />
      <StageLight size={size} />
      {groups.map((g) => (
        <Piece key={g.id} group={g} explode={explode} />
      ))}
    </Canvas>
  );
}
