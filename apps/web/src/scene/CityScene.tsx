import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { Bvh } from '@react-three/drei';
import { Color, Fog } from 'three';
import type { RegionRenderData } from '@civis/engine';
import { buildCityGeometry } from './geometry/city.ts';
import { createCityMaterials } from './materials.ts';
import type { FeatureIndex } from './feature-index.ts';
import { SCENE_BACKGROUND, type QualityProfile } from './quality.ts';
import { BuildingsLayer } from './layers/BuildingsLayer.tsx';
import { GroundLayer } from './layers/GroundLayer.tsx';
import { MassingLayer } from './layers/MassingLayer.tsx';
import { PoiLayer } from './layers/PoiLayer.tsx';
import { RoadsLayer } from './layers/RoadsLayer.tsx';
import { SelectionHighlight } from './layers/SelectionHighlight.tsx';
import { SitesLayer } from './layers/SitesLayer.tsx';
import { TreesLayer } from './layers/TreesLayer.tsx';
import { InfrastructureLayer } from './layers/InfrastructureLayer.tsx';
import { PlacementLayer } from './layers/PlacementLayer.tsx';
import { RailwaysLayer } from './layers/RailwaysLayer.tsx';
import { useBuild } from '../stores/build.ts';
import { AnalysisLayer } from './layers/AnalysisLayer.tsx';
import { Studio } from './effects/Studio.tsx';
import { Rain } from './effects/Weather.tsx';
import { Traffic } from './effects/Traffic.tsx';
import { ambientFor, CALM, type Ambient } from './effects/ambient.ts';
import { useEngineRead } from '../engine-adapter/engine-context.tsx';
import { useReducedMotion } from '../hooks/use-reduced-motion.ts';
import { useMapUi } from '../stores/map-ui.ts';
import { useSettings } from '../stores/settings.ts';

/** Decorative effects for the active game, from engine state (see ambient.ts). */
function useGameAmbient(): Ambient {
  return useEngineRead((e, s) => {
    if (!s) return CALM;
    const sim = e.calculateMetrics();
    return ambientFor(s, sim.ok ? sim.value : null);
  });
}

const HAZE_COLOR = new Color('#8f7d64');
const TABLE_Y = -10;

/** Fog doubles as haze: denser and warmer as `haze` rises from 0 to 1. */
export function setHaze(fog: Fog, size: number, haze: number): void {
  fog.color.set(SCENE_BACKGROUND).lerp(HAZE_COLOR, haze * 0.85);
  fog.near = size * (1.4 - haze * 1.1);
  fog.far = size * (4.2 - haze * 2.4);
}

/**
 * The city. `showcase` draws the mapped region only (landing page and previews): no gameplay
 * layers, picking or build tools.
 */
export function CityScene({ data, index, quality, showcase = false, still = false, ambient: ambientOverride }: { data: RegionRenderData; index: FeatureIndex | null; quality: QualityProfile; showcase?: boolean; still?: boolean; ambient?: Ambient }) {
  const gameAmbient = useGameAmbient();
  const ambient = ambientOverride ?? (showcase ? CALM : gameAmbient);
  // `still` freezes decorative motion (the landing page's pause button), as reduced motion does.
  const reduced = useReducedMotion() || still;
  const ambientOn = useSettings((s) => s.ambientAnimation);
  const distinguishEstimated = useSettings((s) => s.distinguishEstimatedHeights);
  const massingOn = useSettings((s) => s.illustrativeMassing);
  const overlays = useMapUi((s) => s.overlays);
  // While placing, build sites and proposed links are always shown.
  const placing = useBuild((s) => s.tool !== null);
  const scene = useThree((s) => s.scene);

  const city = useMemo(() => buildCityGeometry(data, { distinguishEstimated }), [data, distinguishEstimated]);
  useEffect(() => () => city.dispose(), [city]);
  const materials = useMemo(() => createCityMaterials(), []);
  useEffect(() => () => materials.dispose(), [materials]);
  const massing = useMemo(() => (massingOn ? city.massing() : null), [city, massingOn]);

  const b = data.region.bounds.local;
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;

  // Hazier while the simulated air-quality score is poor.
  const haze = ambient.haze;
  useEffect(() => {
    scene.background = new Color(SCENE_BACKGROUND);
    const fog = new Fog(SCENE_BACKGROUND);
    setHaze(fog, size, haze);
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, size, haze]);

  const shadows = quality.shadows;
  // The sun and the city do not move, so the shadow map is drawn once and again only when
  // something that casts a shadow changes (InfrastructureLayer asks for that), not every frame.
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl, city, shadows, quality.shadowMapSize, quality.trees, showcase]);
  const half = size * 0.62;
  const maxFps = quality.tier === 'low' ? 30 : null;

  return (
    <>
      <hemisphereLight args={['#e2e6ee', '#55504a', 0.95]} />
      <directionalLight
        position={[cx - size * 0.62, size * 0.56, cz + size * 0.42]}
        intensity={3.1}
        color="#ffe9cf"
        castShadow={shadows}
        shadow-mapSize={[quality.shadowMapSize || 1024, quality.shadowMapSize || 1024]}
        shadow-camera-left={-half}
        shadow-camera-right={half}
        shadow-camera-top={half}
        shadow-camera-bottom={-half}
        shadow-camera-near={10}
        shadow-camera-far={size * 3}
        shadow-bias={-0.0004}
        shadow-normalBias={0.8}
      >
        <object3D attach="target" position={[cx, 0, cz]} />
      </directionalLight>

      <directionalLight position={[cx + size * 0.6, size * 0.35, cz - size * 0.7]} intensity={0.6} color="#aecbe8" />
      <Studio cx={cx} cz={cz} size={size} tableY={TABLE_Y} />

      <GroundLayer bounds={b} landUse={city.landUse} greens={city.greens} water={city.water} materials={materials} shadows={shadows} />
      {/* `indirect` keeps the merged geometry's triangle order, which picking maps to OSM ids. */}
      <Bvh firstHitOnly indirect>
        <RoadsLayer roads={city.roads} materials={materials} showTunnels={overlays.tunnels} shadows={shadows} />
        <BuildingsLayer buildings={city.buildings} materials={materials} shadows={shadows} />
        <RailwaysLayer railways={data.region.railways} materials={materials} shadows={shadows} />
      </Bvh>
      {quality.trees ? <TreesLayer trees={city.trees} materials={materials} shadows={shadows} /> : null}
      {ambientOn ? <Traffic region={data.region} count={quality.tier === 'low' ? 70 : 140} congestion={ambient.congestion} animate={!reduced} maxFps={maxFps} /> : null}
      {ambient.rain > 0 ? <Rain bounds={b} intensity={ambient.rain} animate={ambientOn && !reduced} maxFps={maxFps} /> : null}
      {showcase || !index ? null : (
        <>
          <InfrastructureLayer region={data.region} shadows={shadows} />
          {overlays.pois ? <PoiLayer pois={data.region.pois} materials={materials} /> : null}
          {overlays.buildSites || placing ? <SitesLayer zones={data.zones} proposedRoads={data.proposedRoads} materials={materials} /> : null}
          {massing ? <MassingLayer massing={massing} materials={materials} /> : null}
          <AnalysisLayer data={data} />
          <SelectionHighlight index={index} />
          <PlacementLayer data={data} index={index} />
        </>
      )}
    </>
  );
}
