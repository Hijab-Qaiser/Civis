/**
 * Pictures of the 3D city, taken from the live canvas when the player opens the report or the
 * dashboard. Kept in memory only (never stored or uploaded).
 */
import { create } from 'zustand';

export interface CityPictures {
  /** The city as it stands. */
  readonly after: string;
  /** The same view without the player's infrastructure; null when nothing is built. */
  readonly before: string | null;
}

export interface Snapshot extends CityPictures {
  readonly gameKey: string;
  readonly turn: number;
}

interface SnapshotStore {
  /** The latest pictures, with the game they belong to. */
  image: Snapshot | null;
  /** Set by the city canvas. */
  capture: (() => CityPictures | null) | null;
}

export const useSnapshot = create<SnapshotStore>()(() => ({ image: null, capture: null }));

/** Takes pictures of the city now (if the 3D view is on screen) for the report. */
export function captureCity(gameKey: string, turn: number): void {
  const pictures = useSnapshot.getState().capture?.();
  if (pictures) useSnapshot.setState({ image: { ...pictures, gameKey, turn } });
}
