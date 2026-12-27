import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { ACESFilmicToneMapping, Group, MeshStandardMaterial, SRGBColorSpace, type PerspectiveCamera } from 'three';
import type { BlueprintComponentRef } from '@civis/engine';
import type { Footprint } from '../../scene/models/parts.ts';
import { partsGeometry } from '../../scene/models/geometry.ts';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import { StageLight } from './StageLight.tsx';
import { stageGroups, type StageGroup } from './stage-groups.ts';
import { useWorkshop } from '../../stores/workshop.ts';
import { SCENE_BACKGROUND, webglAvailable } from '../../scene/quality.ts';

function PartGroup({ group, order, label, exploded, reduced, labelLayer }: { group: StageGroup; order: number; label: string; exploded: boolean; reduced: boolean; labelLayer: RefObject<HTMLDivElement | null> }) {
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
    material.emissive.set(focused ? '#cbbdec' : '#000000');
    material.emissiveIntensity = focused ? 0.35 : 0;
    invalidate();
  }, [focused, material, invalidate]);
  useEffect(() => invalidate(), [exploded, invalidate]);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = exploded ? 1 : 0;
    const target = [group.offset[0] * t, group.offset[1] * t + spawn.current, group.offset[2] * t] as const;
    // Parts part ways in turn rather than all at once.
    const k = reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * Math.max(2.6, 6.5 - order * 0.7));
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
  // Taken apart, neighbouring labels step up in turn and the base's sits at its front edge, so they stay readable.
  const labelAt: [number, number, number] = exploded && group.id === 'base' ? [0, 0, group.centre[1] + 9] : [group.centre[0], group.top + 1.2 + (exploded ? (order % 3) * 1.6 : 0), group.centre[1]];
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
        <Html portal={labelLayer as RefObject<HTMLElement>} position={labelAt} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <span aria-hidden className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] ${focused ? 'bg-ink text-midnight' : 'bg-midnight/80 text-muted'}`}>
            {label}
          </span>
        </Html>
      ) : null}
    </group>
  );
}

/**
 * Keeps the model centred in the space the floating library leaves free on wide screens, and steps
 * back while it is taken apart so every piece stays in view.
 */
function Framing({ exploded, reduced }: { exploded: boolean; reduced: boolean }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const step = useRef(0);
  const place = useCallback(
    (t: number) => {
      const wide = width >= 1024;
      camera.setViewOffset(width, height, wide ? -170 : 0, (wide ? 30 : 0) - t * height * (wide ? 0.09 : 0.12), width, height);
      camera.zoom = 1 - t * (wide ? 0.26 : 0.16);
      camera.updateProjectionMatrix();
      invalidate();
    },
    [camera, width, height, invalidate],
  );
  useEffect(() => place(step.current), [place, exploded]);
  useFrame((_, dt) => {
    const target = exploded ? 1 : 0;
    if (step.current === target) return;
    const next = step.current + (target - step.current) * (reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 5));
    step.current = Math.abs(next - target) < 0.002 ? target : next;
    place(step.current);
  });
  return null;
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
    return <div className={`grid place-items-center text-sm text-muted ${className ?? ''}`}>3D preview unavailable here. Everything else works.</div>;
  }
  const summary = components.map((c) => labels.get(c.componentId) ?? c.componentId).join(', ');
  return (
    <div className={className} role="img" aria-label={`3D model of ${labels.get('base') ?? 'the design'}${summary ? ` with ${summary}` : ''}. Drop components here to add them.`}>
      <Canvas
        frameloop="demand"
        shadows
        dpr={[1, 2]}
        camera={{ fov: 30, position: [size * 1.35, size * 1.15, size * 2], near: 0.5, far: 2000 }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.outputColorSpace = SRGBColorSpace;
        }}
        onPointerMissed={() => useWorkshop.getState().setFocus(null)}
      >
        <color attach="background" args={[SCENE_BACKGROUND]} />
        <fog attach="fog" args={[SCENE_BACKGROUND, size * 3.4, size * 7]} />
        <Framing exploded={exploded} reduced={reduced} />
        <StageLight size={size} />
        {groups.map((g, i) => (
          <PartGroup key={g.id} group={g} order={i} label={labels.get(g.id) ?? g.id} exploded={exploded} reduced={reduced} labelLayer={labelLayer} />
        ))}
        <OrbitControls makeDefault enableDamping target={[0, 3, 0]} enablePan={false} minDistance={size * 0.8} maxDistance={size * 4.5} maxPolarAngle={Math.PI * 0.49} />
      </Canvas>
      <div ref={labelLayer} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
