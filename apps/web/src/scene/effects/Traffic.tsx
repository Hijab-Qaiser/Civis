import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, Color, InstancedMesh, MeshStandardMaterial, Object3D } from 'three';
import type { RegionFile } from '@civis/engine';
import { seededRandom } from '../geometry/random.ts';
import { useAmbientFrame } from './use-ambient-frame.ts';
import { samplePath, vehiclePaths } from './traffic-paths.ts';

const COLORS = ['#f0f2f5', '#d9dce2', '#b5dfca', '#cbbdec', '#aecbe8', '#f0bcc8', '#8e94a3', '#f0f2f5'];

/**
 * Decorative vehicles on mapped main roads: one instanced draw call. A visual simulation element
 * (never traffic data). How many there are and how fast they move follows the engine's simulated
 * volume/capacity ratio, so a congested city looks busier and slower. Frozen under reduced motion.
 */
export function Traffic({ region, count, congestion, animate, maxFps }: { region: Pick<RegionFile, 'roads' | 'roadNodes'>; count: number; congestion: number; animate: boolean; maxFps: number | null }) {
  const paths = useMemo(() => vehiclePaths(region), [region]);
  const cars = useMemo(() => {
    const rand = seededRandom(1234);
    if (paths.length === 0) return [];
    const total = paths.reduce((s, p) => s + p.length, 0);
    const n = Math.round(count * Math.min(1.4, Math.max(0.45, congestion)));
    return Array.from({ length: n }, () => {
      // Longer roads get proportionally more vehicles.
      let pick = rand() * total;
      let path = paths[0]!;
      for (const p of paths) {
        if (pick <= p.length) {
          path = p;
          break;
        }
        pick -= p.length;
      }
      const dir: 1 | -1 = path.oneway || rand() < 0.5 ? 1 : -1;
      const speed = (7 + rand() * 6) / Math.max(0.8, congestion * 1.3);
      return { path, dir, d: rand() * path.length, speed, color: new Color(COLORS[Math.floor(rand() * COLORS.length)]!), bus: rand() < 0.08 };
    });
  }, [paths, count, congestion]);

  const geometry = useMemo(() => new BoxGeometry(1.9, 1.5, 4.2).translate(0, 0.75, 0), []);
  const material = useMemo(() => new MeshStandardMaterial({ roughness: 0.55, metalness: 0.1 }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  const ref = useRef<InstancedMesh>(null);
  const tmp = useMemo(() => ({ o: new Object3D(), s: { x: 0, y: 0, z: 0, heading: 0 } }), []);

  const place = (dt: number) => {
    const mesh = ref.current;
    if (!mesh) return;
    cars.forEach((c, i) => {
      c.d += c.speed * dt;
      samplePath(c.path, c.d, c.dir, tmp.s);
      tmp.o.position.set(tmp.s.x, tmp.s.y + 0.05, tmp.s.z);
      tmp.o.rotation.set(0, tmp.s.heading, 0);
      tmp.o.scale.set(c.bus ? 1.3 : 1, c.bus ? 1.9 : 1, c.bus ? 2.6 : 1);
      tmp.o.updateMatrix();
      mesh.setMatrixAt(i, tmp.o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    cars.forEach((c, i) => mesh.setColorAt(i, c.color));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    place(0);
    mesh.computeBoundingSphere();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cars]);

  useAmbientFrame(animate, maxFps, place);

  if (cars.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, cars.length]} raycast={() => {}} frustumCulled={false} name="decorative-vehicles" />;
}
