import type { Bounds2 } from '@civis/engine';
import type { AreaMesh } from '../geometry/areas.ts';
import type { CityMaterials } from '../materials.ts';
import { pickHandlers } from './picking.ts';

const PLINTH_DEPTH = 10;

/**
 * The region as a physical model: a plinth exactly the size of the mapped square (so the map's
 * extent is honest and visible), on a dark table, with mapped land use, green and water on top.
 */
export function GroundLayer({ bounds, landUse, greens, water, materials, shadows }: { bounds: Bounds2; landUse: AreaMesh | null; greens: AreaMesh | null; water: AreaMesh | null; materials: CityMaterials; shadows: boolean }) {
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  return (
    <group name="ground">
      {/* Plinth: top face at y = 0. Box faces: +x, −x, +y, −y, +z, −z. */}
      <mesh
        name="plinth"
        position={[cx, -PLINTH_DEPTH / 2, cz]}
        material={[materials.plinthSide, materials.plinthSide, materials.plinthTop, materials.plinthSide, materials.plinthSide, materials.plinthSide]}
        receiveShadow={shadows}
      >
        <boxGeometry args={[w, PLINTH_DEPTH, d]} />
      </mesh>
      <mesh name="table" rotation-x={-Math.PI / 2} position={[cx, -PLINTH_DEPTH, cz]} material={materials.table} receiveShadow={shadows} raycast={() => {}}>
        <planeGeometry args={[w * 12, d * 12]} />
      </mesh>
      {landUse ? <mesh name="landuse" geometry={landUse.geometry} material={materials.landUse} receiveShadow={shadows} {...pickHandlers(landUse.ranges, 'landuse')} /> : null}
      {water ? <mesh name="water" geometry={water.geometry} material={materials.area} receiveShadow={shadows} /> : null}
      {greens ? <mesh name="greens" geometry={greens.geometry} material={materials.area} receiveShadow={shadows} {...pickHandlers(greens.ranges, 'green')} /> : null}
    </group>
  );
}
