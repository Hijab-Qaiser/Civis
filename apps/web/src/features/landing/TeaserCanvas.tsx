import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, Group, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { BlueprintComponentRef } from '@civis/engine';
import { partsGeometry } from '../../scene/models/geometry.ts';
import type { Footprint } from '../../scene/models/parts.ts';
import { cx } from '../../utilities/cx.ts';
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

/** Breathes between assembled and exploded while turning; still and exploded with reduced motion. */
function Motion({ animate, size, explode }: { animate: boolean; size: number; explode: { current: number } }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const t = useRef(0);
  const place = () => {
    const a = 0.9 + t.current * 0.25;
    camera.position.set(Math.sin(a) * size * 2.1, size * 1.35, Math.cos(a) * size * 2.1);
    camera.lookAt(0, size * 0.28, 0);
  };
  useEffect(() => {
    explode.current = 1;
    place();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, size]);
  useFrame((_, dt) => {
    if (!animate) return;
    t.current += Math.min(dt, 0.05);
    explode.current = 0.5 - 0.5 * Math.cos(t.current * 0.9);
    place();
    invalidate();
  });
  return null;
}

/** The 3D part of the Workshop preview, in its own chunk (see WorkshopTeaser). */
export default function TeaserCanvas({ baseId, footprint, components, animate }: { baseId: string; footprint: Footprint; components: readonly BlueprintComponentRef[]; animate: boolean }) {
  const groups = useMemo(() => stageGroups(baseId, footprint, components), [baseId, footprint, components]);
  const explode = useRef(1);
  const [ready, setReady] = useState(false);
  const size = Math.max(footprint.width, footprint.depth);
  return (
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      camera={{ fov: 30, near: 0.5, far: 2000 }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping;
        gl.outputColorSpace = SRGBColorSpace;
        requestAnimationFrame(() => setReady(true));
      }}
      aria-hidden
      className={cx('transition-opacity duration-700', ready ? 'opacity-100' : 'opacity-0')}
    >
      <hemisphereLight args={['#e4ecf7', '#5d5a55', 1.25]} />
      <directionalLight position={[size, size * 2, size * 0.8]} intensity={2.3} color="#fff0da" castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-size} shadow-camera-right={size} shadow-camera-top={size} shadow-camera-bottom={-size} />
      <directionalLight position={[-size, size * 0.6, -size]} intensity={0.5} color="#c9b8f5" />
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[size * 1.4, 64]} />
        <meshStandardMaterial color="#262b38" />
      </mesh>
      {groups.map((g) => (
        <Piece key={g.id} group={g} explode={explode} />
      ))}
      <Motion animate={animate} size={size} explode={explode} />
    </Canvas>
  );
}
