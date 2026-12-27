/**
 * Orbit camera over the region: rotate, zoom (to the cursor), pan, smooth focus transitions,
 * aerial and street views, and a boundary that keeps the target over the map.
 *
 * Mouse: left-drag rotates, right-drag pans, wheel zooms. Touch: one finger rotates, two fingers
 * pinch-zoom and pan. Keyboard shortcuts and on-screen buttons go through the camera store.
 */
import { useEffect, useMemo, useRef } from 'react';
import { CameraControls, type CameraControlsImpl } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Box3, Vector3 } from 'three';
import type { RegionRenderData } from '@civis/engine';
import { useCamera, type CameraController, type ViewMode } from '../../stores/camera.ts';
import { useSettings } from '../../stores/settings.ts';
import { useReducedMotion } from '../../hooks/use-reduced-motion.ts';

type Controls = CameraControlsImpl;

const DEG = Math.PI / 180;
const VIEWS: Record<ViewMode, { polar: number; distanceFactor: number }> = {
  aerial: { polar: 48 * DEG, distanceFactor: 1 },
  street: { polar: 74 * DEG, distanceFactor: 0.32 },
};

export function CameraRig({ data }: { data: RegionRenderData }) {
  const ref = useRef<Controls | null>(null);
  const register = useCamera((s) => s.register);
  const setHeading = useCamera((s) => s.setHeading);
  const rotateSpeed = useSettings((s) => s.cameraRotateSpeed);
  const zoomSpeed = useSettings((s) => s.cameraZoomSpeed);
  const reduced = useReducedMotion();
  const invalidate = useThree((s) => s.invalidate);

  const { target, distance, boundary, maxDistance } = useMemo(() => {
    const b = data.region.bounds.local;
    const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    return {
      target: new Vector3(data.camera.target.x, 0, data.camera.target.z),
      distance: data.camera.suggestedDistanceM,
      boundary: new Box3(new Vector3(b.minX - 60, -1, b.minZ - 60), new Vector3(b.maxX + 60, 40, b.maxZ + 60)),
      maxDistance: Math.max(data.camera.suggestedDistanceM * 1.7, size * 1.6),
    };
  }, [data]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const animate = !reduced;
    const headingOf = () => {
      const deg = (-c.azimuthAngle / DEG) % 360;
      return deg < 0 ? deg + 360 : deg;
    };
    const lookAt = (x: number, z: number, dist: number, polar: number, azimuth: number, transition: boolean) => {
      const sinP = Math.sin(polar);
      void c.setLookAt(x + Math.sin(azimuth) * sinP * dist, Math.cos(polar) * dist, z + Math.cos(azimuth) * sinP * dist, x, 0, z, transition);
    };
    const controller: CameraController = {
      reset: () => {
        useCamera.setState({ view: 'aerial' });
        lookAt(target.x, target.z, distance, VIEWS.aerial.polar, -28 * DEG, animate);
      },
      setView: (mode) => {
        const t = c.getTarget(new Vector3());
        lookAt(t.x, t.z, distance * VIEWS[mode].distanceFactor, VIEWS[mode].polar, c.azimuthAngle, animate);
      },
      focus: (x, z, radiusM = 80) => {
        const dist = Math.min(maxDistance, Math.max(90, radiusM * 3.2));
        lookAt(x, z, dist, Math.min(c.polarAngle, 62 * DEG), c.azimuthAngle, animate);
      },
      zoom: (steps) => void c.dolly(steps * c.distance * 0.18, animate),
      // Positive turns the view clockwise (the heading increases).
      rotate: (degrees) => void c.rotate(-degrees * DEG, 0, animate),
      tilt: (degrees) => void c.rotate(0, degrees * DEG, animate),
      pan: (rightM, forwardM) => {
        const az = c.azimuthAngle;
        const t = c.getTarget(new Vector3());
        const scale = Math.max(0.4, c.distance / 600);
        const dx = (Math.cos(az) * rightM - Math.sin(az) * forwardM) * scale;
        const dz = (-Math.sin(az) * rightM - Math.cos(az) * forwardM) * scale;
        void c.moveTo(t.x + dx, 0, t.z + dz, animate);
      },
      heading: headingOf,
    };
    // On-demand rendering: without a transition (reduced motion) camera-controls only applies a
    // move on the next frame, so every command asks for one.
    const withFrame = Object.fromEntries(
      Object.entries(controller).map(([k, fn]) => [k, (...args: unknown[]) => {
        const r = (fn as (...a: unknown[]) => unknown)(...args);
        invalidate();
        return r;
      }]),
    ) as unknown as CameraController;
    c.setBoundary(boundary);
    lookAt(target.x, target.z, distance, VIEWS.aerial.polar, -28 * DEG, false);
    register(withFrame);
    const onUpdate = () => setHeading(headingOf());
    c.addEventListener('update', onUpdate);
    invalidate();
    return () => {
      c.removeEventListener('update', onUpdate);
      register(null);
    };
  }, [boundary, distance, maxDistance, target, reduced, register, setHeading, invalidate]);

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={45}
      maxDistance={maxDistance}
      minPolarAngle={6 * DEG}
      maxPolarAngle={80 * DEG}
      dollyToCursor
      smoothTime={reduced ? 0 : 0.28}
      draggingSmoothTime={reduced ? 0 : 0.12}
      azimuthRotateSpeed={rotateSpeed}
      polarRotateSpeed={rotateSpeed}
      dollySpeed={zoomSpeed}
      truckSpeed={1.4}
    />
  );
}
