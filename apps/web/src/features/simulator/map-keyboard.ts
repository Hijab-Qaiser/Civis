import type { KeyboardEvent } from 'react';
import { camera, useCamera } from '../../stores/camera.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { toolTarget, useBuild } from '../../stores/build.ts';

export const MAP_KEYBOARD_HELP = 'Arrow keys or W A S D pan · Q / E rotate · + / − zoom · Page Up / Page Down tilt · V switches aerial and street view · 0 resets · Esc clears the selection. While placing: arrow keys move the item, R rotates, Enter builds, Esc stops';

/** Build-mode keys. Returns true when handled. */
function handleBuildKey(e: KeyboardEvent): boolean {
  const b = useBuild.getState();
  const tool = b.tool;
  if (!tool) return false;
  const ground = toolTarget(tool) === 'ground';
  const step = e.shiftKey ? 20 : 5;
  const nudge = (dx: number, dz: number) => {
    if (!ground || !b.cursor) return false;
    // Nudge relative to the view: "up" moves away from the camera.
    const h = (useCamera.getState().headingDeg * Math.PI) / 180;
    const x = b.cursor.x + dx * Math.cos(h) - dz * Math.sin(h);
    const z = b.cursor.z + dx * Math.sin(h) + dz * Math.cos(h);
    useBuild.setState({ cursor: { x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2 }, pinned: true });
    return true;
  };
  switch (e.key) {
    case 'Escape':
      b.cancel();
      return true;
    case 'Enter':
      b.commit?.();
      return true;
    case 'r':
    case 'R':
      b.rotate(e.shiftKey ? -15 : 15);
      return true;
    case 'ArrowUp':
      return nudge(0, -step);
    case 'ArrowDown':
      return nudge(0, step);
    case 'ArrowLeft':
      return nudge(-step, 0);
    case 'ArrowRight':
      return nudge(step, 0);
    default:
      return false;
  }
}

/** Keyboard camera control for the focused map region. Returns true when the key was handled. */
export function handleMapKey(e: KeyboardEvent): boolean {
  if (handleBuildKey(e)) {
    e.preventDefault();
    return true;
  }
  const c = camera();
  if (!c) return false;
  const step = e.shiftKey ? 120 : 50;
  switch (e.key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      c.pan(0, step);
      break;
    case 'ArrowDown':
    case 's':
    case 'S':
      c.pan(0, -step);
      break;
    case 'ArrowLeft':
    case 'a':
    case 'A':
      c.pan(-step, 0);
      break;
    case 'ArrowRight':
    case 'd':
    case 'D':
      c.pan(step, 0);
      break;
    case 'q':
    case 'Q':
      c.rotate(-15);
      break;
    case 'e':
    case 'E':
      c.rotate(15);
      break;
    case '+':
    case '=':
      c.zoom(1);
      break;
    case '-':
    case '_':
      c.zoom(-1);
      break;
    case 'PageUp':
      c.tilt(-8);
      break;
    case 'PageDown':
      c.tilt(8);
      break;
    case 'v':
    case 'V': {
      const s = useCamera.getState();
      s.setView(s.view === 'aerial' ? 'street' : 'aerial');
      break;
    }
    case '0':
    case 'Home':
      c.reset();
      break;
    case 'Escape':
      if (!useMapUi.getState().selected) return false;
      useMapUi.getState().select(null);
      break;
    default:
      return false;
  }
  e.preventDefault();
  return true;
}
