import { useEffect, useMemo } from 'react';
import { CylinderGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { RailwayFeature } from '@civis/engine';
import { buildRailwayMeshes } from '../geometry/railways.ts';
import type { CityMaterials } from '../materials.ts';
import { pickHandlers } from './picking.ts';

/** Mapped railways: raised viaducts on pillars where tagged as bridges, otherwise at grade. */
export function RailwaysLayer({ railways, materials, shadows }: { railways: readonly RailwayFeature[]; materials: CityMaterials; shadows: boolean }) {
  const meshes = useMemo(() => buildRailwayMeshes(railways), [railways]);
  const trackMaterial = useMemo(() => new MeshStandardMaterial({ color: '#c3a6e0', roughness: 0.8 }), []);
  const pillars = useMemo(() => {
    const count = meshes.pillars.length / 3;
    if (count === 0) return null;
    const geom = new CylinderGeometry(1.2, 1.4, 1, 8);
    geom.translate(0, 0.5, 0);
    const mesh = new InstancedMesh(geom, materials.pillar, count);
    const m = new Matrix4();
    for (let i = 0; i < count; i++) {
      m.compose(new Vector3(meshes.pillars[i * 3] as number, 0, meshes.pillars[i * 3 + 2] as number), new Quaternion(), new Vector3(1, meshes.pillars[i * 3 + 1] as number, 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = shadows;
    mesh.raycast = () => {};
    return mesh;
  }, [meshes, materials, shadows]);
  useEffect(
    () => () => {
      meshes.deck?.geometry.dispose();
      meshes.sides?.dispose();
      pillars?.geometry.dispose();
      trackMaterial.dispose();
    },
    [meshes, pillars, trackMaterial],
  );
  if (!meshes.deck) return null;
  return (
    <group name="railways">
      <mesh geometry={meshes.deck.geometry} material={trackMaterial} receiveShadow={shadows} {...pickHandlers(meshes.deck.ranges, 'railway')} />
      {meshes.sides ? <mesh geometry={meshes.sides} material={materials.roads['deck-sides']} castShadow={shadows} raycast={() => {}} /> : null}
      {pillars ? <primitive object={pillars} /> : null}
    </group>
  );
}
