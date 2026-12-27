import { useEffect, useMemo } from 'react';
import { BoxGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { MassingInstances } from '../geometry/massing.ts';
import type { CityMaterials } from '../materials.ts';

/**
 * OPTIONAL illustrative massing: translucent grey blocks, never selectable, never presented as
 * mapped buildings. The legend labels them "Illustrative, not mapped".
 */
export function MassingLayer({ massing, materials }: { massing: MassingInstances; materials: CityMaterials }) {
  const mesh = useMemo(() => {
    if (massing.count === 0) return null;
    const geom = new BoxGeometry(1, 1, 1);
    geom.translate(0, 0.5, 0);
    const m = new InstancedMesh(geom, materials.massing, massing.count);
    const mat = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    for (let i = 0; i < massing.count; i++) {
      const d = massing.data;
      q.setFromAxisAngle(up, d[i * 6 + 5] as number);
      mat.compose(new Vector3(d[i * 6] as number, 0, d[i * 6 + 1] as number), q, new Vector3(d[i * 6 + 2] as number, d[i * 6 + 4] as number, d[i * 6 + 3] as number));
      m.setMatrixAt(i, mat);
    }
    m.raycast = () => {};
    m.renderOrder = 4;
    m.computeBoundingSphere();
    return m;
  }, [massing, materials]);
  useEffect(() => () => mesh?.geometry.dispose(), [mesh]);
  return mesh ? <primitive object={mesh} name="illustrative-massing" /> : null;
}
