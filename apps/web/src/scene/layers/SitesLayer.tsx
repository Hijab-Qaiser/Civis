import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { InterventionZone, ProposedRoad } from '@civis/engine';
import type { CityMaterials } from '../materials.ts';

const Y = 0.12;

/**
 * Fictional gameplay sites, drawn so they can never be mistaken for map data: dashed lavender
 * outlines for intervention zones and dashed blue lines for proposed links.
 */
export function SitesLayer({ zones, proposedRoads, materials }: { zones: readonly InterventionZone[]; proposedRoads: readonly ProposedRoad[]; materials: CityMaterials }) {
  const fill = useMemo(() => {
    const pos: number[] = [];
    for (const z of zones) {
      const r = z.polygon;
      const n = r.length / 2;
      for (let i = 1; i < n - 1; i++) {
        pos.push(r[0] as number, Y - 0.02, r[1] as number, r[(i + 1) * 2] as number, Y - 0.02, r[(i + 1) * 2 + 1] as number, r[i * 2] as number, Y - 0.02, r[i * 2 + 1] as number);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }, [zones]);

  const outlines = useMemo(
    () =>
      zones.map((z) => {
        const pts: [number, number, number][] = [];
        for (let i = 0; i < z.polygon.length; i += 2) pts.push([z.polygon[i] as number, Y, z.polygon[i + 1] as number]);
        pts.push(pts[0] as [number, number, number]);
        return { id: z.id, pts };
      }),
    [zones],
  );

  const links = useMemo(
    () =>
      proposedRoads.map((p) => {
        const pts: [number, number, number][] = [];
        for (let i = 0; i < p.polyline.length; i += 2) pts.push([p.polyline[i] as number, Y + 0.05, p.polyline[i + 1] as number]);
        return { id: p.id, pts };
      }),
    [proposedRoads],
  );

  return (
    <group name="fictional-sites">
      <mesh geometry={fill} material={materials.zoneFill} raycast={() => {}} renderOrder={3} />
      {outlines.map((o) => (
        <Line key={o.id} points={o.pts} color="#cbbdec" lineWidth={1.6} dashed dashSize={4} gapSize={3} raycast={() => {}} />
      ))}
      {links.map((l) => (
        <Line key={l.id} points={l.pts} color="#aecbe8" lineWidth={2.4} dashed dashSize={5} gapSize={4} raycast={() => {}} />
      ))}
    </group>
  );
}
