import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Color, InstancedMesh, Matrix4, SphereGeometry, Vector3, Quaternion } from 'three';
import type { PointOfInterest } from '@civis/engine';
import type { CityMaterials } from '../materials.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { featurePointer } from './picking.ts';

/** Category colour groups for POI pins (icons and names appear in the inspector and list). */
export function poiTone(category: string): string {
  if (/bus|transit|station|parking|fuel/.test(category)) return '#aecbe8';
  if (/school|college|university|library/.test(category)) return '#cbbdec';
  if (/hospital|clinic|police/.test(category)) return '#f0bcc8';
  if (/worship|community/.test(category)) return '#b5dfca';
  return '#e4dccf';
}

/** Points of interest as small floating markers, one instanced draw call. */
export function PoiLayer({ pois, materials }: { pois: readonly PointOfInterest[]; materials: CityMaterials }) {
  const mesh = useMemo(() => {
    const visible = pois.filter((p) => p.category !== 'crossing' && p.category !== 'traffic_signals');
    if (visible.length === 0) return null;
    const geom = new SphereGeometry(2.4, 12, 8);
    const m = new InstancedMesh(geom, materials.poi, visible.length);
    const mat = new Matrix4();
    for (const [i, p] of visible.entries()) {
      mat.compose(new Vector3(p.x, 9, p.z), new Quaternion(), new Vector3(1, 1, 1));
      m.setMatrixAt(i, mat);
      m.setColorAt(i, new Color(poiTone(p.category)));
    }
    m.computeBoundingSphere();
    m.userData.ids = visible.map((p) => p.id);
    return m;
  }, [pois, materials]);

  useEffect(() => () => mesh?.geometry.dispose(), [mesh]);
  if (!mesh) return null;

  const idAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? null : ((mesh.userData.ids as string[])[e.instanceId] ?? null));
  return (
    <primitive
      object={mesh}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 6) return;
        featurePointer('poi', idAt(e), e, 'click');
      }}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => featurePointer('poi', idAt(e), e, 'move')}
      onPointerOut={() => {
        if (useMapUi.getState().hovered?.kind === 'poi') useMapUi.getState().hover(null);
      }}
    />
  );
}
