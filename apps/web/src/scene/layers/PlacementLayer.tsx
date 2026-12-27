import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from 'three';
import { distanceToFlat, rectangleFootprint, type RegionRenderData } from '@civis/engine';
import { useEngine, useGameState } from '../../engine-adapter/engine-context.tsx';
import { snapPoint, toolTarget, useBuild, type BuildTool } from '../../stores/build.ts';
import type { FeatureIndex } from '../feature-index.ts';
import { appendRibbon } from '../geometry/roads.ts';
import { itemFootprint, itemParts } from '../geometry/infrastructure.ts';
import { blueprintModel, catalogModel, type Footprint, type Part } from '../models/parts.ts';
import { partsGeometry } from '../models/geometry.ts';
import { Highlight } from './SelectionHighlight.tsx';

export const VALID_COLOR = '#b3e7d2';
export const INVALID_COLOR = '#f4bbd0';
const NEUTRAL_COLOR = '#c9b8f5';
/** A proposed link counts as pointed at within this distance of the cursor. */
const LINK_PICK_M = 30;

/** The model and footprint size a tool would build. */
function useToolModel(tool: BuildTool | null): { parts: Part[]; footprint: Footprint } | null {
  const engine = useEngine();
  const state = useGameState();
  return useMemo(() => {
    if (!tool || !state) return null;
    if (tool.kind === 'move') {
      const item = state.infrastructure.find((i) => i.id === tool.infrastructureId);
      const defs = new Map(engine.getInfrastructureCatalog().map((c) => [c.definition.id, c.definition]));
      const f = item ? itemFootprint(item, defs) : null;
      return item && f ? { parts: itemParts(item, f), footprint: f } : null;
    }
    if (tool.kind === 'blueprint') {
      const bp = state.blueprints.find((b) => b.id === tool.blueprintId);
      if (!bp) return null;
      const stats = engine.calculateBlueprintStats({ baseId: bp.baseId, components: bp.components });
      const footprint = { width: stats.footprint.width, depth: stats.footprint.depth };
      return { parts: blueprintModel({ baseId: bp.baseId, footprint, components: bp.components }), footprint };
    }
    const def = engine.getInfrastructureCatalog().find((c) => c.definition.id === tool.definitionId)?.definition;
    const f = def?.placement.footprint;
    return def && f ? { parts: catalogModel(def.assetId, f), footprint: f } : null;
  }, [engine, state, tool]);
}

function centroid(ring: readonly number[]): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i] as number;
    z += ring[i + 1] as number;
  }
  return { x: x / (ring.length / 2), z: z / (ring.length / 2) };
}

/**
 * While a build tool is active: an invisible ground surface follows the pointer, and the item
 * is previewed where it would go, tinted mint when the engine accepts the spot and pink when it
 * refuses it.
 */
export function PlacementLayer({ data, index }: { data: RegionRenderData; index: FeatureIndex }) {
  const tool = useBuild((s) => s.tool);
  const cursor = useBuild((s) => s.cursor);
  const target = useBuild((s) => s.target);
  const rotationDeg = useBuild((s) => s.rotationDeg);
  const preview = useBuild((s) => s.preview);
  const model = useToolModel(tool);
  const kind = tool ? toolTarget(tool) : null;

  const b = data.region.contentBounds;
  const plane = useMemo(() => {
    const margin = 320;
    return { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, w: b.maxX - b.minX + margin * 2, d: b.maxZ - b.minZ + margin * 2 };
  }, [b.minX, b.maxX, b.minZ, b.maxZ]);

  const valid = preview.status === 'valid';
  const color = tool?.kind === 'move' ? NEUTRAL_COLOR : valid ? VALID_COLOR : INVALID_COLOR;

  // Where the ghost stands: roadside items are snapped and aligned by the engine.
  const pose = useMemo(() => {
    if (!cursor) return null;
    if (preview.status === 'valid' && preview.preview.footprint && tool?.kind === 'catalog' && tool.mode === 'roadside') {
      return { ...centroid(preview.preview.footprint), rotationDeg: preview.preview.rotationDeg, ring: preview.preview.footprint };
    }
    if (!model) return null;
    const ring = preview.status === 'valid' && preview.preview.footprint ? preview.preview.footprint : rectangleFootprint(cursor.x, cursor.z, model.footprint.width, model.footprint.depth, rotationDeg);
    return { x: cursor.x, z: cursor.z, rotationDeg, ring };
  }, [cursor, preview, tool, model, rotationDeg]);

  const ghost = useMemo(() => (model && pose && kind === 'ground' ? partsGeometry(model.parts, { x: pose.x, z: pose.z, rotationDeg: pose.rotationDeg }, color) : null), [model, pose, kind, color]);
  useEffect(() => () => ghost?.dispose(), [ghost]);
  const ghostMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false }), []);
  useEffect(() => () => ghostMaterial.dispose(), [ghostMaterial]);

  const link = useMemo(() => {
    if (kind !== 'proposed-road' || !target) return null;
    const p = data.proposedRoads.find((r) => r.id === target);
    if (!p) return null;
    const pos: number[] = [];
    appendRibbon(pos, p.polyline, 9, 0.3);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }, [kind, target, data.proposedRoads]);
  useEffect(() => () => link?.dispose(), [link]);

  if (!tool) return null;

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const s = useBuild.getState();
    if (s.pinned) return;
    if (kind === 'ground') s.setCursor(snapPoint(e.point.x, e.point.z));
    else if (kind === 'proposed-road') {
      let best: { id: string; d: number } | null = null;
      for (const p of data.proposedRoads) {
        const d = distanceToFlat(e.point.x, e.point.z, p.polyline, false);
        if (d < LINK_PICK_M && (!best || d < best.d)) best = { id: p.id, d };
      }
      s.setTarget(best?.id ?? null);
    }
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    const s = useBuild.getState();
    if (kind === 'ground') {
      s.setPinned(false);
      s.setCursor(snapPoint(e.point.x, e.point.z));
    } else if (kind === 'proposed-road') {
      onMove(e as unknown as ThreeEvent<PointerEvent>);
    } else return;
    useBuild.getState().activate((e.nativeEvent as PointerEvent).pointerType ?? 'mouse');
  };

  const poi = kind === 'poi' && target ? data.region.pois.find((p) => p.id === target) : null;

  return (
    <group name="placement">
      <mesh position={[plane.cx, 0.2, plane.cz]} rotation-x={-Math.PI / 2} visible={false} onPointerMove={onMove} onClick={onClick}>
        <planeGeometry args={[plane.w, plane.d]} />
        <meshBasicMaterial />
      </mesh>
      {ghost ? <mesh geometry={ghost} material={ghostMaterial} raycast={() => {}} renderOrder={7} /> : null}
      {pose && kind === 'ground' ? <Line points={[...ringPoints(pose.ring), ringPoints(pose.ring)[0] as [number, number, number]]} color={color} lineWidth={2.5} raycast={() => {}} /> : null}
      {(kind === 'road' || kind === 'building') && target ? <Highlight id={target} index={index} strong color={valid ? VALID_COLOR : INVALID_COLOR} /> : null}
      {poi ? (
        <mesh position={[poi.x, 0.4, poi.z]} rotation-x={-Math.PI / 2} raycast={() => {}}>
          <ringGeometry args={[4.5, 7, 32]} />
          <meshBasicMaterial color={valid ? VALID_COLOR : INVALID_COLOR} transparent opacity={0.85} />
        </mesh>
      ) : null}
      {link ? (
        <mesh geometry={link} raycast={() => {}} renderOrder={6}>
          <meshStandardMaterial color={valid ? VALID_COLOR : INVALID_COLOR} transparent opacity={0.8} depthWrite={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function ringPoints(ring: readonly number[]): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < ring.length; i += 2) pts.push([ring[i] as number, 0.35, ring[i + 1] as number]);
  return pts;
}
