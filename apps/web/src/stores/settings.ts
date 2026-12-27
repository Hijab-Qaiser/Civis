/**
 * Player preferences (interface state only, never game state). Stored in LocalStorage when the
 * browser allows it; nothing personal is stored.
 */
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';
export type MotionPreference = 'system' | 'on' | 'off';

export interface Settings {
  graphicsQuality: GraphicsQuality;
  /** 'on' forces reduced motion, 'off' forces full motion, 'system' follows the OS setting. */
  reducedMotion: MotionPreference;
  /** Camera rotate and zoom speed multipliers (0.5–2). */
  cameraRotateSpeed: number;
  cameraZoomSpeed: number;
  /** Draw buildings with estimated heights in a lighter style with a dashed roof outline. */
  distinguishEstimatedHeights: boolean;
  /**
   * Optional illustrative massing where OpenStreetMap has no buildings. Off by default; always
   * labelled "Illustrative, not mapped" and never selectable.
   */
  illustrativeMassing: boolean;
  /** Decorative vehicles and weather (visual simulation elements, not observations). */
  ambientAnimation: boolean;
  showPerformanceOverlay: boolean;
  tutorialCompleted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  graphicsQuality: 'auto',
  reducedMotion: 'system',
  cameraRotateSpeed: 1,
  cameraZoomSpeed: 1,
  distinguishEstimatedHeights: true,
  illustrativeMassing: false,
  ambientAnimation: true,
  showPerformanceOverlay: false,
  tutorialCompleted: false,
};

interface SettingsStore extends Settings {
  update(patch: Partial<Settings>): void;
  reset(): void;
}

const clampSpeed = (v: number) => Math.min(2, Math.max(0.5, Number.isFinite(v) ? v : 1));

/** LocalStorage when available; otherwise settings simply last for the session. */
export const safeStorage: StateStorage = {
  getItem: (k) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      /* storage blocked or full: keep the in-memory value */
    }
  },
  removeItem: (k) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export const SETTINGS_STORAGE_KEY = 'civis.settings';

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (patch) =>
        set((s) => ({
          ...patch,
          cameraRotateSpeed: clampSpeed(patch.cameraRotateSpeed ?? s.cameraRotateSpeed),
          cameraZoomSpeed: clampSpeed(patch.cameraZoomSpeed ?? s.cameraZoomSpeed),
        })),
      reset: () => set({ ...DEFAULT_SETTINGS }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ update: _u, reset: _r, ...rest }) => rest,
    },
  ),
);
