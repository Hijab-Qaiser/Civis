import { useEffect, useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute, LineSegments } from 'three';
import type { BuildingMeshes } from '../geometry/buildings.ts';
import type { CityMaterials } from '../materials.ts';
import { pickHandlers } from './picking.ts';

/** Real building footprints, extruded. Two draw calls plus the dashed estimated-height roof edges. */
export function BuildingsLayer({ buildings, materials, shadows }: { buildings: BuildingMeshes; materials: CityMaterials; shadows: boolean }) {
  const roofLines = useMemo(() => {
    if (buildings.estimatedRoofEdges.length === 0) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(buildings.estimatedRoofEdges, 3));
    const lines = new LineSegments(g, materials.estimatedRoofLine);
    lines.computeLineDistances();
    lines.raycast = () => {};
    return lines;
  }, [buildings, materials]);

  useEffect(() => () => roofLines?.geometry.dispose(), [roofLines]);

  return (
    <group name="buildings">
      {buildings.groups.map((g) => (
        <mesh
          key={g.style}
          name={`buildings-${g.style}`}
          geometry={g.geometry}
          material={g.style === 'estimated' ? materials.buildingEstimated : materials.buildingMapped}
          castShadow={shadows}
          receiveShadow={shadows}
          {...pickHandlers(g.ranges, 'building')}
        />
      ))}
      {roofLines ? <primitive object={roofLines} /> : null}
    </group>
  );
}
