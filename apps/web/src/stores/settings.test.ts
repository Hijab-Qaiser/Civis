import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY, useSettings } from './settings.ts';

describe('settings store', () => {
  beforeEach(() => useSettings.getState().reset());

  it('keeps the illustrative massing layer off by default', () => {
    expect(DEFAULT_SETTINGS.illustrativeMassing).toBe(false);
    expect(useSettings.getState().illustrativeMassing).toBe(false);
    expect(useSettings.getState().distinguishEstimatedHeights).toBe(true);
  });

  it('clamps camera speeds to 0.5–2', () => {
    useSettings.getState().update({ cameraRotateSpeed: 9, cameraZoomSpeed: 0.1 });
    expect(useSettings.getState().cameraRotateSpeed).toBe(2);
    expect(useSettings.getState().cameraZoomSpeed).toBe(0.5);
  });

  it('persists preferences only (no functions, nothing personal)', () => {
    useSettings.getState().update({ graphicsQuality: 'low', illustrativeMassing: true });
    const stored = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}') as { state: Record<string, unknown> };
    expect(stored.state.graphicsQuality).toBe('low');
    expect(stored.state.illustrativeMassing).toBe(true);
    expect(Object.keys(stored.state).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });
});
