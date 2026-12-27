import { useEffect, useMemo } from 'react';
import { Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { TreeInstances } from '../geometry/trees.ts';
import type { CityMaterials } from '../materials.ts';

const CANOPY_TONES = ['#83a077', '#73936a', '#91ab82'].map((c) => new Color(c));

/**
 * Decorative trees (positions are illustrative; the green areas are mapped). Two instanced
 * draw calls: trunks and canopies (round and conical variants share one instanced mesh each).
 */
export function TreesLayer({ trees, materials, shadows }: { trees: TreeInstances; materials: CityMaterials; shadows: boolean }) {
  const meshes = useMemo(() => {
    if (trees.count === 0) return null;
    const trunkGeom = new CylinderGeometry(0.22, 0.3, 1, 5);
    trunkGeom.translate(0, 0.5, 0);
    const roundGeom: BufferGeometry = new IcosahedronGeometry(1, 0);
    const coneGeom: BufferGeometry = new ConeGeometry(1, 2.2, 6);
    const trunks = new InstancedMesh(trunkGeom, materials.trunk, trees.count);
    const rounds = new InstancedMesh(roundGeom, materials.canopy, trees.count);
    const cones = new InstancedMesh(coneGeom, materials.canopy, trees.count);
    const m = new Matrix4();
    const q = new Quaternion();
    let nr = 0;
    let nc = 0;
    for (let i = 0; i < trees.count; i++) {
      const x = trees.data[i * 5] as number;
      const z = trees.data[i * 5 + 1] as number;
      const s = trees.data[i * 5 + 2] as number;
      const rot = trees.data[i * 5 + 3] as number;
      const variant = trees.data[i * 5 + 4] as number;
      q.setFromAxisAngle(new Vector3(0, 1, 0), rot);
      const trunkH = 2.2 * s;
      m.compose(new Vector3(x, 0, z), q, new Vector3(s, trunkH, s));
      trunks.setMatrixAt(i, m);
      const tone = CANOPY_TONES[variant % CANOPY_TONES.length] as Color;
      if (variant === 2) {
        m.compose(new Vector3(x, trunkH + 1.1 * s * 1.4, z), q, new Vector3(1.6 * s, 1.4 * s, 1.6 * s));
        cones.setMatrixAt(nc, m);
        cones.setColorAt(nc++, tone);
      } else {
        m.compose(new Vector3(x, trunkH + 1.6 * s, z), q, new Vector3(2.3 * s, 2.0 * s, 2.3 * s));
        rounds.setMatrixAt(nr, m);
        rounds.setColorAt(nr++, tone);
      }
    }
    rounds.count = nr;
    cones.count = nc;
    for (const mesh of [trunks, rounds, cones]) {
      mesh.castShadow = shadows;
      mesh.raycast = () => {};
      mesh.computeBoundingSphere();
    }
    return { trunks, rounds, cones, dispose: () => [trunkGeom, roundGeom, coneGeom].forEach((g) => g.dispose()) };
  }, [trees, materials, shadows]);

  useEffect(() => () => meshes?.dispose(), [meshes]);
  if (!meshes) return null;
  return (
    <group name="trees-decorative">
      <primitive object={meshes.trunks} />
      <primitive object={meshes.rounds} />
      {meshes.cones.count > 0 ? <primitive object={meshes.cones} /> : null}
    </group>
  );
}
