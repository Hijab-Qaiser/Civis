/** Pictures of the game's own 3D model of each mapped neighbourhood (tools/renders.capture.ts). */
import gulberg from '../../assets/renders/clean-air.webp';
import lakshmi from '../../assets/renders/floodproof.webp';
import kalma from '../../assets/renders/gridlock.webp';

const PICTURES: Readonly<Record<string, string>> = { 'gulberg-liberty': gulberg, 'lakshmi-chowk': lakshmi, 'kalma-chowk': kalma };

export const regionPicture = (regionId: string): string | null => PICTURES[regionId] ?? null;
