import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { BufferGeometry, Float32BufferAttribute, Group, MeshStandardMaterial } from 'three';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';
import type { RegionFile } from '@civis/engine';
import { useEngine, useGameState } from '../../engine-adapter/engine-context.tsx';
import { buildInfrastructureMesh } from '../geometry/infrastructure.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { useBuild } from '../../stores/build.ts';

/** Scene name of everything the player built, so the report can hide it for the "before" picture. */
export const PLAYER_INFRASTRUCTURE = 'player-infrastructure';

/**
 * Everything the player has built, drawn from the engine's state and change set as one merged
 * mesh. Rebuilt only when the game state changes (build, move, upgrade, undo, load).
 */
export function InfrastructureLayer({ region, shadows }: { region: RegionFile; shadows: boolean }) {
  const engine = useEngine();
  const state = useGameState();
  const definitions = useMemo(() => new Map(engine.getInfrastructureCatalog().map((c) => [c.definition.id, c.definition])), [engine]);
  const reduced = useReducedMotion();

  // Newly built site and roadside items rise out of the ground (left out of the merged mesh
  // until they settle). Items present when the city loads appear without animation.
  const [rising, setRising] = useState<readonly string[]>([]);
  const known = useRef<Set<string> | null>(null);
  // Layout effect: the new item is removed from the merged mesh before the next frame is drawn.
  useLayoutEffect(() => {
    if (!state) return;
    const ids = new Set(state.infrastructure.map((i) => i.id));
    if (known.current && !reduced) {
      const fresh = state.infrastructure.filter((i) => !known.current!.has(i.id) && (i.placement.mode === 'site' || i.placement.mode === 'roadside')).map((i) => i.id);
      if (fresh.length) setRising((r) => [...r, ...fresh]);
    }
    known.current = ids;
    setRising((r) => r.filter((id) => ids.has(id)));
  }, [state, reduced]);

  const mesh = useMemo(() => {
    if (!state) return null;
    const cs = engine.getChangeSet();
    if (!cs.ok) return null;
    const settled = rising.length ? { ...state, infrastructure: state.infrastructure.filter((i) => !rising.includes(i.id)) } : state;
    return buildInfrastructureMesh({ state: settled, changeSet: cs.value, region, definitions });
  }, [engine, state, region, definitions, rising]);
  useEffect(() => () => mesh?.geometry?.dispose(), [mesh]);
  const risingMeshes = useMemo(() => {
    if (!state || rising.length === 0) return [];
    const cs = engine.getChangeSet();
    if (!cs.ok) return [];
    return rising.flatMap((id) => {
      const item = state.infrastructure.find((i) => i.id === id);
      if (!item) return [];
      const m = buildInfrastructureMesh({ state: { infrastructure: [item] }, changeSet: cs.value, region, definitions });
      return m.geometry ? [{ id, geometry: m.geometry }] : [];
    });
  }, [engine, state, region, definitions, rising]);
  useEffect(() => () => risingMeshes.forEach((r) => r.geometry.dispose()), [risingMeshes]);
  // The shadow map is static (see CityScene); redraw it when the player's buildings change.
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, mesh, risingMeshes]);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 }), []);
  useEffect(() => () => material.dispose(), [material]);

  const selected = useMapUi((s) => s.selected);
  const hovered = useMapUi((s) => s.hovered);
  const moving = useBuild((s) => (s.tool?.kind === 'move' ? s.tool.infrastructureId : null));

  const rise = risingMeshes.map((r) => <Rising key={r.id} geometry={r.geometry} material={material} shadows={shadows} onDone={() => setRising((list) => list.filter((x) => x !== r.id))} />);
  if (!mesh?.geometry) return <group name={PLAYER_INFRASTRUCTURE}>{rise}</group>;
  const idAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.faceIndex == null ? null : mesh.ranges.featureAt(e.faceIndex));

  return (
    <group name={PLAYER_INFRASTRUCTURE}>
      <mesh
        geometry={mesh.geometry}
        material={material}
        castShadow={shadows}
        receiveShadow={shadows}
        onClick={(e) => {
          if (e.delta > 6 || useBuild.getState().tool) return;
          const id = idAt(e);
          if (!id) return;
          e.stopPropagation();
          useMapUi.getState().select({ id, kind: 'infrastructure' });
        }}
        onPointerMove={(e) => {
          if (useBuild.getState().tool) return;
          const id = idAt(e);
          if (!id) return;
          e.stopPropagation();
          useMapUi.getState().hover({ id, kind: 'infrastructure' });
        }}
        onPointerOut={() => {
          if (useMapUi.getState().hovered?.kind === 'infrastructure') useMapUi.getState().hover(null);
        }}
      />
      {selected?.kind === 'infrastructure' ? <ItemHighlight source={mesh.geometry} range={mesh.ranges.rangeOf(selected.id)} strong /> : null}
      {hovered?.kind === 'infrastructure' && hovered.id !== selected?.id ? <ItemHighlight source={mesh.geometry} range={mesh.ranges.rangeOf(hovered.id)} strong={false} /> : null}
      {moving ? <ItemHighlight source={mesh.geometry} range={mesh.ranges.rangeOf(moving)} strong={false} ghost /> : null}
      {rise}
    </group>
  );
}

/** A newly built item growing from the ground with a slight overshoot (about 0.7 s). */
function Rising({ geometry, material, shadows, onDone }: { geometry: BufferGeometry; material: MeshStandardMaterial; shadows: boolean; onDone: () => void }) {
  const ref = useRef<Group>(null);
  const t = useRef(0);
  const done = useRef(false);
  useFrame((state, dt) => {
    const g = ref.current;
    if (!g || done.current) return;
    t.current = Math.min(1, t.current + dt / 0.7);
    const k = t.current;
    const ease = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
    g.scale.set(1, Math.max(0.02, ease), 1);
    state.gl.shadowMap.needsUpdate = true;
    state.invalidate();
    if (k >= 1) {
      done.current = true;
      onDone();
    }
  });
  return (
    <group ref={ref} scale={[1, 0.02, 1]}>
      <mesh geometry={geometry} material={material} castShadow={shadows} receiveShadow={shadows} raycast={() => {}} />
    </group>
  );
}

/** Overlay on one item's triangles of the merged mesh. */
function ItemHighlight({ source, range, strong, ghost = false }: { source: BufferGeometry; range: { start: number; count: number } | null; strong: boolean; ghost?: boolean }) {
  const geometry = useMemo(() => {
    if (!range) return null;
    const pos = source.getAttribute('position').array as Float32Array;
    const nor = source.getAttribute('normal').array as Float32Array;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos.slice(range.start * 9, (range.start + range.count) * 9), 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor.slice(range.start * 9, (range.start + range.count) * 9), 3));
    return g;
  }, [source, range]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} raycast={() => {}} renderOrder={6}>
      <meshStandardMaterial
        color={ghost ? '#131110' : '#cbbdec'}
        emissive={ghost ? '#000000' : '#cbbdec'}
        emissiveIntensity={strong ? 0.5 : 0.25}
        transparent
        opacity={ghost ? 0.55 : strong ? 0.55 : 0.3}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  );
}
