/**
 * The last picture of the 3D city, taken from the live canvas when the player opens the report
 * or the dashboard. Kept in memory only (never stored or uploaded).
 */
import { create } from 'zustand';

interface SnapshotStore {
  /** PNG data URL of the city view, with the game it belongs to. */
  image: { dataUrl: string; gameKey: string; turn: number } | null;
  /** Set by the city canvas: renders one frame and returns it as a data URL. */
  capture: (() => string | null) | null;
  set(image: SnapshotStore['image']): void;
}

export const useSnapshot = create<SnapshotStore>()((set) => ({
  image: null,
  capture: null,
  set: (image) => set({ image }),
}));

/** Takes a picture of the city now (if the 3D view is on screen) for the report. */
export function captureCity(gameKey: string, turn: number): void {
  const capture = useSnapshot.getState().capture;
  const dataUrl = capture?.();
  if (dataUrl) useSnapshot.getState().set({ dataUrl, gameKey, turn });
}
