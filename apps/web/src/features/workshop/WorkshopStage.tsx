import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { ACESFilmicToneMapping, Group, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { BlueprintComponentRef } from '@civis/engine';
import type { Footprint } from '../../scene/models/parts.ts';
import { partsGeometry } from '../../scene/models/geometry.ts';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import { stageGroups, type StageGroup } from './stage-groups.ts';
import { useWorkshop } from '../../stores/workshop.ts';
import { webglAvailable } from '../../scene/quality.ts';

function PartGroup({ group, label, exploded, reduced, labelLayer }: { group: StageGroup; label: string; exploded: boolean; reduced: boolean; labelLayer: RefObject<HTMLDivElement | null> }) {
  const ref = useRef<Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const focus = useWorkshop((s) => s.focus);
  const geometry = useMemo(() => partsGeometry(group.parts), [group.parts]);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.03 }), []);
  useEffect(
    () => () => {
      geometry?.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  // New components drop into place (assembly); the base appears in place.
  const spawn = useRef(group.id === 'base' || reduced ? 0 : 7);

  const focused = focus === group.id;
  useEffect(() => {
    material.emissive.set(focused ? '#c9b8f5' : '#000000');
    material.emissiveIntensity = focused ? 0.35 : 0;
    invalidate();
  }, [focused, material, invalidate]);
  useEffect(() => invalidate(), [exploded, invalidate]);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = exploded ? 1 : 0;
    const target = [group.offset[0] * t, group.offset[1] * t + spawn.current, group.offset[2] * t] as const;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 9);
    let moving = false;
    (['x', 'y', 'z'] as const).forEach((axis, i) => {
      const next = g.position[axis] + ((target[i] as number) - g.position[axis]) * k;
      if (Math.abs(next - (target[i] as number)) > 0.01) moving = true;
      g.position[axis] = Math.abs(next - (target[i] as number)) > 0.01 ? next : (target[i] as number);
    });
    if (spawn.current > 0) {
      spawn.current = reduced ? 0 : Math.max(0, spawn.current - dt * 18);
      moving = true;
    }
    if (moving) invalidate();
  });

  if (!geometry) return null;
  return (
    <group ref={ref}>
      <mesh
        geometry={geometry}
        material={material}
        castShadow
        receiveShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          useWorkshop.getState().setFocus(group.id);
        }}
        onPointerOut={() => {
          if (useWorkshop.getState().focus === group.id) useWorkshop.getState().setFocus(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          useWorkshop.getState().setFocus(group.id);
        }}
      />
      {exploded || focused ? (
        <Html portal={labelLayer as RefObject<HTMLElement>} position={[group.centre[0], group.top + 1.2, group.centre[1]]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <span aria-hidden className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] backdrop-blur ${focused ? 'border-lavender bg-lavender/25 text-ink' : 'border-line bg-midnight/80 text-muted'}`}>
            {label}
          </span>
        </Html>
      ) : null}
    </group>
  );
}

export function WorkshopStage({ baseId, footprint, components, labels, className }: { baseId: string; footprint: Footprint; components: readonly BlueprintComponentRef[]; labels: ReadonlyMap<string, string>; className?: string }) {
  const exploded = useWorkshop((s) => s.exploded);
  const reduced = useReducedMotion();
  const groups = useMemo(() => stageGroups(baseId, footprint, components), [baseId, footprint, components]);
  const size = Math.max(footprint.width, footprint.depth);
  const supported = useMemo(() => webglAvailable(), []);
  // Labels go into a layer this component owns. Left to itself drei's <Html> appends them to the
  // canvas's event target, which changes as events connect and disconnect; a label mounted with the
  // canvas could then be removed from the wrong parent on unmount (a React removeChild error).
  const labelLayer = useRef<HTMLDivElement>(null);
  if (!supported) {
    return <div className={`grid place-items-center text-sm text-muted ${className ?? ''}`}>3D preview unavailable on this device. The parts list and stats still work.</div>;
  }
  const summary = components.map((c) => labels.get(c.componentId) ?? c.componentId).join(', ');
  return (
    <div className={className} role="img" aria-label={`3D model of ${labels.get('base') ?? 'the design'}${summary ? ` with ${summary}` : ''}. Drop components here to add them.`}>
      <Canvas
        frameloop="demand"
        shadows
        dpr={[1, 2]}
        camera={{ fov: 32, position: [size * 1.7, size * 1.25, size * 1.9], near: 0.5, far: 2000 }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.outputColorSpace = SRGBColorSpace;
        }}
        onPointerMissed={() => useWorkshop.getState().setFocus(null)}
      >
        <color attach="background" args={['#14171f']} />
        <hemisphereLight args={['#e4ecf7', '#5d5a55', 1.2]} />
        <directionalLight position={[size, size * 2, size * 0.8]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-size} shadow-camera-right={size} shadow-camera-top={size} shadow-camera-bottom={-size} />
        {/* Ground, translucent so underground tanks stay visible. */}
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
          <circleGeometry args={[size * 1.3, 48]} />
          <meshStandardMaterial color="#2a2f3b" transparent opacity={0.82} depthWrite={false} />
        </mesh>
        <gridHelper args={[size * 2.4, 24, '#3a4152', '#262b37']} position={[0, 0.01, 0]} />
        {groups.map((g) => (
          <PartGroup key={g.id} group={g} label={labels.get(g.id) ?? g.id} exploded={exploded} reduced={reduced} labelLayer={labelLayer} />
        ))}
        <OrbitControls makeDefault enableDamping target={[0, 3, 0]} minDistance={size * 0.8} maxDistance={size * 5} maxPolarAngle={Math.PI * 0.49} />
      </Canvas>
      <div ref={labelLayer} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
