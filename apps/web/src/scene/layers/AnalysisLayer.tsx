import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import { BufferGeometry, CircleGeometry, DoubleSide, Float32BufferAttribute, MeshBasicMaterial, ShapeGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RegionRenderData } from '@civis/engine';
import { useEngineRead } from '../../engine-adapter/engine-context.tsx';
import { useMapUi, type AnalysisMode } from '../../stores/map-ui.ts';
import { CATEGORY_COLORS, coverageOf, exposureColor, transportData } from '../geometry/analysis.ts';
import { polygonToShape } from '../geometry/shapes.ts';

const noRaycast = () => {};

function circlePoints(x: number, z: number, r: number, y: number, n = 72): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
  }
  return pts;
}

function useDisposable<T extends { dispose(): void }>(make: () => T, deps: readonly unknown[]): T {
  const value = useMemo(make, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

function Disc({ x, z, r, y, color, opacity }: { x: number; z: number; r: number; y: number; color: string; opacity: number }) {
  const geometry = useDisposable(() => new CircleGeometry(r, 64).rotateX(-Math.PI / 2), [r]);
  const material = useDisposable(() => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide }), [color, opacity]);
  return (
    <group position={[x, y, z]}>
      <mesh geometry={geometry} material={material} raycast={noRaycast} renderOrder={6} />
    </group>
  );
}

function Beacon({ x, z, color, height }: { x: number; z: number; color: string; height: number }) {
  return (
    <mesh position={[x, height / 2, z]} raycast={noRaycast} renderOrder={7}>
      <cylinderGeometry args={[1.1, 1.1, height, 10]} />
      <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} />
    </mesh>
  );
}

function FloodOverlay() {
  const hotspots = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value.floodHotspots : [];
  });
  return (
    <group name="analysis-flood">
      {hotspots.map((h) => {
        const color = exposureColor(h.exposure);
        return (
          <group key={h.id}>
            <Disc x={h.x} z={h.z} r={h.radiusM} y={0.6} color={color} opacity={0.18 + h.exposure * 0.32} />
            <Line points={circlePoints(h.x, h.z, h.radiusM, 0.7)} color={color} lineWidth={2} raycast={noRaycast} />
            <Beacon x={h.x} z={h.z} color={color} height={14 + h.exposure * 30} />
          </group>
        );
      })}
    </group>
  );
}

function CoverageOverlay({ data }: { data: RegionRenderData }) {
  const coverage = useEngineRead((e, s) => {
    const cs = e.getChangeSet();
    if (!s || !cs.ok) return null;
    const defs = new Map(e.getInfrastructureCatalog().map((c) => [c.definition.id, c.definition]));
    return coverageOf(s, data.region, cs.value, defs);
  }, [data]);
  if (!coverage) return null;
  return (
    <group name="analysis-coverage">
      {coverage.circles.map((c) => {
        const color = CATEGORY_COLORS[c.category];
        return (
          <group key={c.id}>
            <Disc x={c.x} z={c.z} r={c.radiusM} y={0.5} color={color} opacity={0.14} />
            <Line points={circlePoints(c.x, c.z, c.radiusM, 0.6)} color={color} lineWidth={1.6} raycast={noRaycast} />
          </group>
        );
      })}
    </group>
  );
}

function AreaFill({ polygons, color, opacity, y }: { polygons: readonly (readonly (readonly number[])[])[]; color: string; opacity: number; y: number }) {
  const geometry = useDisposable(() => {
    const parts: BufferGeometry[] = [];
    for (const polygon of polygons) {
      const shape = polygonToShape(polygon);
      if (shape) parts.push(new ShapeGeometry(shape, 1).rotateX(-Math.PI / 2).translate(0, y, 0));
    }
    const merged = parts.length ? mergeGeometries(parts, false) : null;
    for (const p of parts) p.dispose();
    return merged ?? new BufferGeometry();
  }, [polygons, y]);
  const material = useDisposable(() => new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide }), [color, opacity]);
  return <mesh geometry={geometry} material={material} raycast={noRaycast} renderOrder={5} />;
}

function EligibilityOverlay({ data }: { data: RegionRenderData }) {
  const zones = useEngineRead((e) => {
    const r = e.getEditableZones();
    return r.ok ? r.value : null;
  });
  const restricted = useMemo(() => {
    if (!zones) return [];
    const land = new Set<string>(zones.restricted.landUse);
    const green = new Set<string>(zones.restricted.greenCategories);
    return [...data.region.landUse.filter((l) => land.has(l.category)).flatMap((l) => l.polygons), ...data.region.greenAreas.filter((g) => green.has(g.category)).flatMap((g) => g.polygons)];
  }, [zones, data]);
  const buildable = useMemo(() => (zones ? [...zones.zones.map((z) => [z.polygon]), ...zones.extensionZones.map((z) => [z.polygon])] : []), [zones]);
  if (!zones) return null;
  return (
    <group name="analysis-eligibility">
      <AreaFill polygons={restricted} color="#f0bcc8" opacity={0.32} y={0.45} />
      <AreaFill polygons={buildable} color="#b5dfca" opacity={0.3} y={0.5} />
      {zones.proposedRoads.map((p) => (
        <Line key={p.id} points={Array.from({ length: p.polyline.length / 2 }, (_, i) => [p.polyline[i * 2] as number, 0.8, p.polyline[i * 2 + 1] as number] as [number, number, number])} color={p.built ? '#b5dfca' : '#aecbe8'} lineWidth={3} dashed={!p.built} dashSize={5} gapSize={4} raycast={noRaycast} />
      ))}
    </group>
  );
}

function TransportOverlay({ data }: { data: RegionRenderData }) {
  const t = useMemo(() => transportData(data.region), [data]);
  const route = useDisposable(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(t.routeRoads, 3));
    return g;
  }, [t]);
  const main = useDisposable(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(t.mainRoads, 3));
    return g;
  }, [t]);
  return (
    <group name="analysis-transport">
      <mesh geometry={main} raycast={noRaycast} renderOrder={5}>
        <meshBasicMaterial color="#cbbdec" transparent opacity={0.75} depthWrite={false} />
      </mesh>
      <mesh geometry={route} raycast={noRaycast} renderOrder={6}>
        <meshBasicMaterial color="#aecbe8" transparent opacity={0.95} depthWrite={false} />
      </mesh>
      {t.stops.map((s) => (
        <Beacon key={s.id} x={s.x} z={s.z} color="#aecbe8" height={12} />
      ))}
    </group>
  );
}

/** The analysis overlay chosen in the Layers panel (one at a time, so each stays readable). */
export function AnalysisLayer({ data }: { data: RegionRenderData }) {
  const mode = useMapUi((s) => s.analysis);
  return <OverlayFor mode={mode} data={data} />;
}

function OverlayFor({ mode, data }: { mode: AnalysisMode | null; data: RegionRenderData }) {
  if (mode === 'flood') return <FloodOverlay />;
  if (mode === 'coverage') return <CoverageOverlay data={data} />;
  if (mode === 'eligibility') return <EligibilityOverlay data={data} />;
  if (mode === 'transport') return <TransportOverlay data={data} />;
  return null;
}
