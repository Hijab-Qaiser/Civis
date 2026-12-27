import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, type WebGLRenderer } from 'three';
import type { RegionRenderData } from '@civis/engine';
import { MonitorX, RefreshCw } from 'lucide-react';
import { CameraRig } from './camera/CameraRig.tsx';
import { CityScene } from './CityScene.tsx';
import type { FeatureIndex } from './feature-index.ts';
import { PerfProbe } from './PerfProbe.tsx';
import { SnapshotRegistrar } from './SnapshotRegistrar.tsx';
import { PROFILES, resolveTier, SCENE_BACKGROUND, webglAvailable, type QualityTier } from './quality.ts';
import { useMapUi } from '../stores/map-ui.ts';
import { useSettings } from '../stores/settings.ts';
import { Button } from '../design-system/Button.tsx';

const DOWNGRADE: Record<QualityTier, QualityTier> = { high: 'medium', medium: 'low', low: 'low' };

/**
 * The 3D city view. Renders on demand (only when something changes), adapts resolution and, in
 * auto quality, steps down when the measured frame rate drops. Handles missing WebGL and lost
 * contexts with a clear message instead of a blank screen.
 */
export function CityCanvas({ data, index, label, children }: { data: RegionRenderData; index: FeatureIndex; label: string; children?: ReactNode }) {
  const setting = useSettings((s) => s.graphicsQuality);
  const [autoTier, setAutoTier] = useState<QualityTier>(() => resolveTier('auto'));
  const tier = setting === 'auto' ? autoTier : setting;
  const quality = PROFILES[tier];
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const supported = useMemo(() => webglAvailable(), []);

  const onCreated = useCallback(({ gl, invalidate }: { gl: WebGLRenderer; invalidate: () => void }) => {
    gl.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      setContextLost(true);
    });
    gl.domElement.addEventListener('webglcontextrestored', () => {
      // The static shadow map was lost with the context.
      gl.shadowMap.needsUpdate = true;
      setContextLost(false);
      invalidate();
    });
  }, []);

  if (!supported) {
    return (
      <div role="alert" className="grid h-full place-items-center bg-midnight p-6">
        <div className="panel max-w-md p-6">
          <MonitorX aria-hidden className="size-6 text-pink" />
          <h2 className="mt-3 text-lg font-semibold">3D view unavailable</h2>
          <p className="mt-2 text-sm text-muted">This browser or device cannot create a WebGL context, so the 3D city cannot be drawn. The feature list, inspector and every other panel still work.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full" style={{ background: SCENE_BACKGROUND }}>
      <Canvas
        key={canvasKey}
        frameloop="demand"
        shadows={quality.shadows ? { type: PCFSoftShadowMap } : false}
        dpr={[1, quality.maxDpr]}
        gl={{ antialias: quality.antialias, powerPreference: 'high-performance', preserveDrawingBuffer: false }}
        camera={{ fov: 38, near: 2, far: 12000, position: [0, 900, 900] }}
        onCreated={(state) => {
          state.gl.toneMapping = ACESFilmicToneMapping;
          state.gl.outputColorSpace = SRGBColorSpace;
          onCreated(state);
        }}
        onPointerMissed={(e) => {
          if (e.type === 'click') useMapUi.getState().select(null);
        }}
        role="img"
        aria-label={label}
      >
        <PerformanceMonitor onDecline={() => setting === 'auto' && setAutoTier((t) => DOWNGRADE[t])} flipflops={2} />
        <AdaptiveDpr pixelated={false} />
        <CityScene data={data} index={index} quality={quality} />
        <CameraRig data={data} />
        <PerfProbe />
        <SnapshotRegistrar />
        {children}
      </Canvas>
      {contextLost ? (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-midnight/85 p-6">
          <div className="panel max-w-sm p-5 text-center">
            <h2 className="text-lg font-semibold">The 3D view was interrupted</h2>
            <p className="mt-2 text-sm text-muted">The graphics context was lost (often after the device ran low on memory). Your game is safe.</p>
            <Button
              className="mt-4"
              variant="primary"
              icon={RefreshCw}
              onClick={() => {
                setContextLost(false);
                setCanvasKey((k) => k + 1);
              }}
            >
              Reload the 3D view
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
