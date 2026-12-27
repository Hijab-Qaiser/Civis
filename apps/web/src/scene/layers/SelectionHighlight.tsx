import { useEffect, useMemo } from 'react';
import { Edges } from '@react-three/drei';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { FeatureIndex } from '../feature-index.ts';
import { extrudeBuilding } from '../geometry/buildings.ts';
import { appendRibbon } from '../geometry/roads.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { useBuild } from '../../stores/build.ts';

/** Lavender highlight for the selected building or road (and a softer one on hover). */
export function SelectionHighlight({ index }: { index: FeatureIndex }) {
  const selected = useMapUi((s) => s.selected);
  const hovered = useMapUi((s) => s.hovered);
  const building = useBuild((s) => s.tool !== null);
  if (building) return null;
  return (
    <group name="selection">
      {selected ? <Highlight id={selected.id} index={index} strong /> : null}
      {hovered && hovered.id !== selected?.id ? <Highlight id={hovered.id} index={index} strong={false} /> : null}
    </group>
  );
}

/** Highlight over a mapped building or road (lavender for selection; other colours for build targets). */
export function Highlight({ id, index, strong, color = '#cbbdec' }: { id: string; index: FeatureIndex; strong: boolean; color?: string }) {
  const geometry = useMemo(() => {
    const f = index.get(id);
    if (!f) return null;
    if (f.kind === 'building') {
      const g = extrudeBuilding({ ...f, height: f.height + 0.15, minHeight: Math.max(0, f.minHeight - 0.05) });
      g?.deleteAttribute('color');
      return g;
    }
    if (f.kind === 'road' && !f.tunnel) {
      const pos: number[] = [];
      appendRibbon(pos, f.polyline, f.width + 1.2, 0.16);
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    }
    return null;
  }, [id, index]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} raycast={() => {}} renderOrder={5}>
      {strong ? <Edges threshold={20} color={color} /> : null}
      <meshStandardMaterial attach="material" color={color} emissive={color} emissiveIntensity={strong ? 0.45 : 0.2} transparent opacity={strong ? 0.75 : 0.35} depthWrite={false} />
    </mesh>
  );
}
