/**
 * Map interface state: selection, hover, overlay toggles and the view mode. Never game state.
 */
import { create } from 'zustand';

/** Mapped feature kinds, plus 'infrastructure' for things the player built. */
export type FeatureKind = 'building' | 'road' | 'green' | 'landuse' | 'poi' | 'railway' | 'water' | 'waterway' | 'infrastructure';

export interface FeatureRef {
  readonly id: string;
  readonly kind: FeatureKind;
}

/**
 * Analysis overlays drawn over the city. Flood and coverage come from the engine's simulation
 * (always labelled simulated); eligibility and transport show mapped data and the game's
 * fictional build sites.
 */
export type AnalysisMode = 'flood' | 'coverage' | 'eligibility' | 'transport';

export interface OverlayToggles {
  /** Fictional intervention zones and proposed links (where new things may be built). */
  buildSites: boolean;
  /** Points of interest pins. */
  pois: boolean;
  /** Ghosted tunnels and underpasses. */
  tunnels: boolean;
}

interface MapUiStore {
  selected: FeatureRef | null;
  hovered: FeatureRef | null;
  overlays: OverlayToggles;
  analysis: AnalysisMode | null;
  panels: { features: boolean; inspector: boolean; legend: boolean; build: boolean; objectives: boolean };
  select(f: FeatureRef | null): void;
  hover(f: FeatureRef | null): void;
  toggleOverlay(k: keyof OverlayToggles, on?: boolean): void;
  setAnalysis(mode: AnalysisMode | null): void;
  togglePanel(k: keyof MapUiStore['panels'], on?: boolean): void;
  resetForNewRegion(): void;
}

export const useMapUi = create<MapUiStore>()((set, get) => ({
  selected: null,
  hovered: null,
  overlays: { buildSites: true, pois: true, tunnels: true },
  analysis: null,
  panels: { features: false, inspector: true, legend: false, build: false, objectives: false },
  select: (selected) => set({ selected, panels: selected ? { ...get().panels, inspector: true } : get().panels }),
  hover: (hovered) => {
    const h = get().hovered;
    if (h?.id === hovered?.id) return;
    set({ hovered });
  },
  toggleOverlay: (k, on) => set({ overlays: { ...get().overlays, [k]: on ?? !get().overlays[k] } }),
  setAnalysis: (analysis) => set({ analysis }),
  togglePanel: (k, on) => set({ panels: { ...get().panels, [k]: on ?? !get().panels[k] } }),
  resetForNewRegion: () => set({ selected: null, hovered: null, analysis: null }),
}));
