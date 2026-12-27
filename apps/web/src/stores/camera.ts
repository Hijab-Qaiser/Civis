/**
 * Camera commands. The 3D camera rig registers its controller here so buttons, keyboard
 * shortcuts and the feature list can move the camera without reaching into the canvas.
 */
import { create } from 'zustand';

export type ViewMode = 'aerial' | 'street';

export interface CameraController {
  reset(): void;
  setView(mode: ViewMode): void;
  /** Frames a point (local metres) with roughly `radiusM` visible around it. */
  focus(x: number, z: number, radiusM?: number): void;
  zoom(steps: number): void;
  rotate(degrees: number): void;
  tilt(degrees: number): void;
  pan(rightM: number, forwardM: number): void;
  /** Camera heading in degrees clockwise from grid north (for the compass). */
  heading(): number;
}

interface CameraStore {
  controller: CameraController | null;
  view: ViewMode;
  /** Heading in degrees clockwise from grid north, updated while the camera moves. */
  headingDeg: number;
  register(c: CameraController | null): void;
  setView(v: ViewMode): void;
  setHeading(deg: number): void;
}

export const useCamera = create<CameraStore>()((set, get) => ({
  controller: null,
  view: 'aerial',
  headingDeg: 0,
  register: (controller) => set({ controller }),
  setView: (view) => {
    get().controller?.setView(view);
    set({ view });
  },
  setHeading: (deg) => {
    if (Math.abs(deg - get().headingDeg) > 0.5) set({ headingDeg: deg });
  },
}));

export const camera = () => useCamera.getState().controller;
