/**
 * Camera shots for the landing page, one per chapter. Each frames a real mapped region; positions
 * are fractions of the region's size, so a shot holds for any map extent.
 */
import { CALM, type Ambient } from '../../scene/effects/ambient.ts';

export interface Shot {
  readonly regionId: string;
  /** Angle around the model, radians. */
  readonly azimuth: number;
  /** Horizontal distance and height of the camera, as fractions of the region size. */
  readonly radius: number;
  readonly height: number;
  /** Point looked at, as an offset from the centre of the region. */
  readonly x: number;
  readonly z: number;
  /** Decorative conditions that suit the challenge. */
  readonly ambient: Ambient;
}

export const HERO: Shot = { regionId: 'gulberg-liberty', azimuth: 0.72, radius: 1.46, height: 0.8, x: 0, z: 0, ambient: { ...CALM, haze: 0.06 } };

export const SCENARIO_SHOTS: Readonly<Record<string, Shot>> = {
  'clean-air': { regionId: 'gulberg-liberty', azimuth: 1.5, radius: 0.62, height: 0.3, x: 0.06, z: 0.02, ambient: { ...CALM, haze: 0.5 } },
  floodproof: { regionId: 'lakshmi-chowk', azimuth: 0.5, radius: 0.74, height: 0.4, x: 0, z: 0.02, ambient: { ...CALM, rain: 1.2, haze: 0.18 } },
  gridlock: { regionId: 'kalma-chowk', azimuth: 0.95, radius: 0.5, height: 0.26, x: 0, z: 0, ambient: { ...CALM, congestion: 1.6, haze: 0.08 } },
};

export interface Pose {
  azimuth: number;
  radius: number;
  height: number;
  x: number;
  z: number;
  haze: number;
}

const poseOf = (s: Shot): Pose => ({ azimuth: s.azimuth, radius: s.radius, height: s.height, x: s.x, z: s.z, haze: s.ambient.haze });
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Where the camera should be at a scroll position (0 = first shot, 1 = second, …) while `regionId`
 * is on stage. Between two shots of the same region it glides; at a change of region it stays with
 * the shot that belongs to what is shown, drifting slightly so the picture is never frozen.
 * Returns null while the region on stage has no shot nearby (it is about to be replaced).
 */
export function poseAt(shots: readonly Shot[], position: number, regionId: string): Pose | null {
  const p = Math.min(shots.length - 1, Math.max(0, position));
  const i = Math.min(shots.length - 2, Math.floor(p));
  const a = shots[i];
  const b = shots[i + 1];
  if (!a || !b) return shots[0] ? poseOf(shots[0]) : null;
  if (a.regionId === regionId && b.regionId === regionId) {
    const t = smooth(p - i);
    const from = poseOf(a);
    const to = poseOf(b);
    return Object.fromEntries((Object.keys(from) as (keyof Pose)[]).map((k) => [k, from[k] + (to[k] - from[k]) * t])) as unknown as Pose;
  }
  const near = a.regionId === regionId ? a : b.regionId === regionId ? b : null;
  if (!near) return null;
  const away = p - (near === a ? i : i + 1);
  const pose = poseOf(near);
  return { ...pose, azimuth: pose.azimuth + away * 0.5, radius: pose.radius * (1 + Math.abs(away) * 0.12) };
}
