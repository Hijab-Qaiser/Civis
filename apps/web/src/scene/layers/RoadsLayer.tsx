import { useEffect, useMemo } from 'react';
import { CylinderGeometry, InstancedMesh, Matrix4, Vector3, Quaternion } from 'three';
import type { RoadMeshes } from '../geometry/roads.ts';
import type { CityMaterials } from '../materials.ts';
import { pickHandlers } from './picking.ts';

/** Road ribbons by surface class, ghosted tunnels, raised decks and their pillars. */
export function RoadsLayer({ roads, materials, showTunnels, shadows }: { roads: RoadMeshes; materials: CityMaterials; showTunnels: boolean; shadows: boolean }) {
  const pillars = useMemo(() => {
    const count = roads.pillars.length / 3;
    if (count === 0) return null;
    const geom = new CylinderGeometry(0.9, 1.1, 1, 8);
    geom.translate(0, 0.5, 0);
    const mesh = new InstancedMesh(geom, materials.pillar, count);
    const m = new Matrix4();
    for (let i = 0; i < count; i++) {
      const h = roads.pillars[i * 3 + 1] as number;
      m.compose(new Vector3(roads.pillars[i * 3] as number, 0, roads.pillars[i * 3 + 2] as number), new Quaternion(), new Vector3(1, h, 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = shadows;
    mesh.raycast = () => {};
    return mesh;
  }, [roads, materials, shadows]);

  useEffect(() => () => pillars?.geometry.dispose(), [pillars]);

  return (
    <group name="roads">
      {roads.groups.map((g) => {
        if (g.key === 'tunnel' && !showTunnels) return null;
        return (
          <mesh
            key={g.key}
            name={`roads-${g.key}`}
            geometry={g.geometry}
            material={materials.roads[g.key]}
            receiveShadow={shadows && g.key !== 'tunnel'}
            castShadow={shadows && g.key === 'deck-sides'}
            renderOrder={g.key === 'tunnel' ? 2 : 0}
            {...(g.key === 'deck-sides' ? {} : pickHandlers(g.ranges, 'road'))}
          />
        );
      })}
      {pillars ? <primitive object={pillars} /> : null}
    </group>
  );
}
