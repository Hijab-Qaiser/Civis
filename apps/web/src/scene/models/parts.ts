/**
 * Procedural low-poly models for player infrastructure, built from simple parts. One vocabulary
 * serves the city (all items merged into a few draw calls) and the Infrastructure Workshop (one
 * group per component, so the model can be exploded and every part named).
 *
 * Item frame: origin at the footprint centre on the ground; x across the footprint `width`, z
 * across its `depth`, y up. The engine's `rotationDeg` is applied as Three.js `rotation.y`.
 * Models are illustrative; only the footprint is a gameplay quantity.
 */

export type PartShape = 'box' | 'cylinder' | 'cone' | 'sphere';

export interface Part {
  readonly shape: PartShape;
  /** Centre of the part in the item frame (metres). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Box: width (x), height (y), depth (z). Cylinder/cone: diameter (x), height (y). Sphere: diameter. */
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly ry?: number;
  /** Tilt about the x axis (solar panels). */
  readonly rx?: number;
  readonly color: string;
  /** Workshop: the base or the component id this part shows. City: always the item. */
  readonly group: string;
}

export interface Footprint {
  readonly width: number;
  readonly depth: number;
}

export const PALETTE = {
  concrete: '#d4cfc6',
  concreteDark: '#a9a49b',
  asphalt: '#5f646d',
  steel: '#8e959f',
  glass: '#aecbe8',
  roof: '#b9b4ab',
  roofCool: '#f4f5f7',
  green: '#9fcf8f',
  greenDark: '#6fae6a',
  lawn: '#b9d9a0',
  trunk: '#8a7462',
  water: '#7fb2e5',
  solar: '#2f3d5c',
  solarFrame: '#c8ccd3',
  mint: '#b5dfca',
  lavender: '#cbbdec',
  pink: '#f0bcc8',
  blue: '#aecbe8',
  white: '#f0f2f5',
  timber: '#c8a072',
  brick: '#c98a6e',
  recycled: '#a9b3b8',
  busRed: '#e48a7a',
  cycleGreen: '#7fcfa8',
  bench: '#9a7b5f',
} as const;

const box = (group: string, color: string, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0): Part => ({ shape: 'box', x, y: y + h / 2, z, w, h, d, ry, rx, color, group });
const cyl = (group: string, color: string, x: number, y: number, z: number, diameter: number, h: number): Part => ({ shape: 'cylinder', x, y: y + h / 2, z, w: diameter, h, d: diameter, color, group });
const tree = (group: string, x: number, z: number, scale = 1): Part[] => [
  cyl(group, PALETTE.trunk, x, 0, z, 0.5 * scale, 2.4 * scale),
  { shape: 'sphere', x, y: 4 * scale, z, w: 3.6 * scale, h: 3.6 * scale, d: 3.6 * scale, color: PALETTE.greenDark, group },
];
const columns = (group: string, color: string, w: number, d: number, h: number, step: number, inset = 1): Part[] => {
  const out: Part[] = [];
  const nx = Math.max(1, Math.round((w - inset * 2) / step));
  for (let i = 0; i <= nx; i++) {
    const x = -w / 2 + inset + ((w - inset * 2) * i) / nx;
    out.push(cyl(group, color, x, 0, -d / 2 + inset, 0.45, h), cyl(group, color, x, 0, d / 2 - inset, 0.45, h));
  }
  return out;
};
const solarRows = (group: string, w: number, d: number, y: number, rows: number): Part[] => {
  const out: Part[] = [];
  for (let i = 0; i < rows; i++) {
    const z = -d / 2 + (d * (i + 0.5)) / rows;
    out.push(box(group, PALETTE.solar, 0, y, z, w * 0.9, 0.12, (d / rows) * 0.75, 0, -0.32));
  }
  return out;
};
const zebra = (group: string, f: Footprint, accent: string | null): Part[] => {
  const out: Part[] = [];
  const stripes = Math.max(3, Math.floor(f.depth / 1.2));
  for (let i = 0; i < stripes; i++) out.push(box(group, PALETTE.white, 0, 0.18, -f.depth / 2 + 0.6 + i * 1.2, f.width * 0.9, 0.04, 0.6));
  if (accent) out.push(box(group, accent, 0, 0.18, -f.depth / 2 - 0.4, f.width, 0.06, 0.8), box(group, accent, 0, 0.18, f.depth / 2 + 0.4, f.width, 0.06, 0.8));
  return out;
};

/** A catalog item's model (site and roadside items). Unknown asset ids get a neutral block. */
export function catalogModel(assetId: string, f: Footprint, upgrades: readonly string[] = []): Part[] {
  const g = 'item';
  const { width: w, depth: d } = f;
  switch (assetId) {
    case 'asset.transit.bus-station': {
      // Canopy over the rear of the plot; the front strip is the boarding edge (all inside the footprint).
      const cw = w - 1;
      const cd = d * 0.62;
      const cz = -d / 2 + cd / 2 + 0.3;
      const parts = [box(g, PALETTE.concrete, 0, 0, 0, w, 0.5, d), ...columns(g, PALETTE.steel, cw - 1, cd - 1, 4.2, 6).map((p) => ({ ...p, z: p.z + cz, y: p.y + 0.5 })), box(g, PALETTE.glass, 0, 4.7, cz, cw, 0.35, cd), box(g, PALETTE.bench, 0, 0.5, cz, w * 0.6, 0.5, 0.8), box(g, PALETTE.white, 0, 0.5, d / 2 - 0.3, w - 0.4, 0.03, 0.3)];
      if (upgrades.includes('extra-platform')) parts.push(box(g, PALETTE.concreteDark, -w / 8, 0.5, d / 2 - 2, w * 0.7, 0.2, 2.6));
      if (upgrades.includes('step-free')) parts.push(box(g, PALETTE.lavender, w / 2 - 2.2, 0.5, d / 2 - 2, 3.6, 0.12, 2.6), box(g, '#f2d36b', 0, 0.52, d / 2 - 0.8, w - 1, 0.03, 0.5));
      return parts;
    }
    case 'asset.transit.bus-stop':
      return [box(g, PALETTE.concrete, 0, 0, 0, w, 0.25, d), cyl(g, PALETTE.steel, -w / 2 + 0.4, 0, -d / 2 + 0.3, 0.2, 2.8), cyl(g, PALETTE.steel, w / 2 - 0.4, 0, -d / 2 + 0.3, 0.2, 2.8), box(g, PALETTE.glass, 0, 0.3, -d / 2 + 0.25, w - 0.6, 2.4, 0.1), box(g, PALETTE.blue, 0, 2.8, 0, w, 0.18, d), box(g, PALETTE.bench, 0, 0.25, -d / 2 + 0.8, w * 0.6, 0.45, 0.5), ...(upgrades.includes('accessible-boarding') ? [box(g, PALETTE.lavender, 0, 0.25, d / 2 - 0.3, w, 0.12, 0.6)] : [])];
    case 'asset.transit.ebus-depot': {
      const parts = [box(g, PALETTE.asphalt, 0, 0, 0, w, 0.2, d), box(g, PALETTE.concrete, -w / 4, 0.2, 0, w / 2 - 2, 7, d - 4), box(g, PALETTE.roof, -w / 4, 7.2, 0, w / 2 - 1, 0.4, d - 3)];
      for (let i = 0; i < 3; i++) parts.push(box(g, PALETTE.mint, w / 4, 0.2, -d / 3 + (i * d) / 3, 11, 3, 2.6));
      if (upgrades.includes('depot-solar')) parts.push(...solarRows(g, w / 2 - 2, d - 4, 7.8, 4).map((p) => ({ ...p, x: -w / 4 })));
      return parts;
    }
    case 'asset.road.crossing':
      return zebra(g, f, null);
    case 'asset.access.crossing':
      return [...zebra(g, f, PALETTE.lavender), cyl(g, PALETTE.steel, -w / 2 - 0.6, 0, -d / 2, 0.15, 2.6), cyl(g, PALETTE.steel, w / 2 + 0.6, 0, d / 2, 0.15, 2.6)];
    case 'asset.green.pocket-park': {
      const parts = [box(g, PALETTE.lawn, 0, 0, 0, w, 0.3, d), box(g, PALETTE.concrete, 0, 0.3, 0, w * 0.18, 0.05, d * 0.95), box(g, PALETTE.bench, w * 0.2, 0.3, 0, 2, 0.45, 0.6), box(g, PALETTE.bench, -w * 0.2, 0.3, 0, 2, 0.45, 0.6)];
      for (const [x, z] of [[-0.33, -0.33], [0.33, -0.3], [-0.3, 0.33], [0.34, 0.32]] as const) parts.push(...tree(g, x * w, z * d));
      if (upgrades.includes('rain-garden')) parts.push(box(g, PALETTE.water, w * 0.28, 0.3, -d * 0.05, w * 0.22, 0.06, d * 0.28));
      return parts;
    }
    case 'asset.green.urban-park': {
      const parts = [box(g, PALETTE.lawn, 0, 0, 0, w, 0.3, d), box(g, PALETTE.concrete, 0, 0.3, 0, w * 0.9, 0.05, 2.2), box(g, PALETTE.concrete, 0, 0.3, 0, 2.2, 0.05, d * 0.9), box(g, PALETTE.timber, w * 0.22, 0.3, d * 0.2, 8, 3.2, 6), box(g, PALETTE.roof, w * 0.22, 3.5, d * 0.2, 9, 0.4, 7)];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        parts.push(...tree(g, Math.cos(a) * w * 0.4, Math.sin(a) * d * 0.4, 1.2));
      }
      if (upgrades.includes('wetland-edge')) parts.push(box(g, PALETTE.water, -w * 0.25, 0.3, -d * 0.2, w * 0.25, 0.06, d * 0.22));
      return parts;
    }
    case 'asset.energy.solar-canopy': {
      const parts = [box(g, PALETTE.asphalt, 0, 0, 0, w, 0.15, d), ...columns(g, PALETTE.steel, w, d, 3.8, 8, 2), ...solarRows(g, w, d, 4, 3)];
      if (upgrades.includes('ev-charging')) for (let i = 0; i < 4; i++) parts.push(box(g, PALETTE.mint, -w / 2 + 4 + i * ((w - 8) / 3), 0.15, d / 2 - 1, 0.8, 1.6, 0.5));
      return parts;
    }
    case 'asset.water.retention-pond': {
      const parts = [box(g, PALETTE.lawn, 0, 0, 0, w, 0.35, d), box(g, PALETTE.water, 0, 0.36, 0, w * 0.78, 0.04, d * 0.72), box(g, PALETTE.concrete, 0, 0, -d * 0.39, w * 0.82, 0.5, 0.6), box(g, PALETTE.concrete, 0, 0, d * 0.39, w * 0.82, 0.5, 0.6)];
      if (upgrades.includes('deepen')) parts.push(box(g, PALETTE.blue, 0, 0.37, 0, w * 0.5, 0.04, d * 0.4));
      return parts;
    }
    case 'asset.water.barrier':
      return [box(g, PALETTE.concreteDark, 0, 0, 0, w, 1.6, d * 0.7), box(g, PALETTE.blue, 0, 1.6, 0, w, 0.2, d * 0.75)];
    case 'asset.public.community-centre': {
      const parts = [box(g, PALETTE.concrete, 0, 0, 0, w, 0.3, d), box(g, PALETTE.brick, 0, 0.3, -d * 0.08, w * 0.8, 6.5, d * 0.7), box(g, PALETTE.roof, 0, 6.8, -d * 0.08, w * 0.86, 0.5, d * 0.76), box(g, PALETTE.glass, 0, 0.3, d * 0.27, w * 0.4, 3, 0.2)];
      if (upgrades.includes('cooling-centre')) parts.push(box(g, PALETTE.roofCool, 0, 7.3, -d * 0.08, w * 0.6, 0.1, d * 0.5));
      return parts;
    }
    case 'asset.public.kiosk':
      return [box(g, PALETTE.concrete, 0, 0, 0, w, 0.2, d), box(g, PALETTE.timber, 0, 0.2, 0, w * 0.6, 2.8, d * 0.6), box(g, PALETTE.mint, 0, 3, 0, w * 0.85, 0.25, d * 0.85)];
    case 'asset.public.mixed-use': {
      const parts = [box(g, PALETTE.concrete, 0, 0, -0.1, w, 4.5, d - 0.2), box(g, PALETTE.glass, 0, 0.2, d / 2 - 0.05, w * 0.9, 3.2, 0.1), box(g, PALETTE.roof, -w * 0.15, 4.5, -d * 0.1, w * 0.55, 18, d * 0.6), box(g, PALETTE.roof, w * 0.3, 4.5, d * 0.1, w * 0.3, 9, d * 0.5)];
      if (upgrades.includes('green-facade')) parts.push(box(g, PALETTE.green, -w * 0.15, 4.5, -d * 0.1 + d * 0.3 + 0.1, w * 0.55, 18, 0.25));
      return parts;
    }
    default:
      return [box(g, PALETTE.concrete, 0, 0, 0, w, 3, d)];
  }
}

/** Material component → the colour of the base structure's body. */
export const MATERIAL_COLORS: Readonly<Record<string, string>> = {
  'mat-concrete': PALETTE.concrete,
  'mat-recycled': PALETTE.recycled,
  'mat-low-carbon-brick': PALETTE.brick,
  'mat-timber': PALETTE.timber,
};

const ROOF_COLORS: Readonly<Record<string, string>> = {
  'roof-standard': PALETTE.roof,
  'roof-cool': PALETTE.roofCool,
  'roof-green': PALETTE.green,
  'roof-solar-ready': '#9aa3b2',
};

export interface BlueprintModelInput {
  readonly baseId: string;
  readonly footprint: Footprint;
  readonly components: readonly { readonly componentId: string; readonly count: number }[];
}

/** Body height of each workshop base (metres), so roofs and second floors stack correctly. */
const BODY: Readonly<Record<string, { height: number; kind: 'canopy' | 'hall' | 'pergola' | 'tank' }>> = {
  'base-bus-station': { height: 4.2, kind: 'canopy' },
  'base-community-hub': { height: 5.5, kind: 'hall' },
  'base-park-pavilion': { height: 3.4, kind: 'pergola' },
  'base-water-station': { height: 4.6, kind: 'tank' },
};

/**
 * A workshop blueprint's model: the base (coloured by its material) plus one group of parts per
 * component. Components the base does not use are simply not drawn.
 */
export function blueprintModel({ baseId, footprint, components }: BlueprintModelInput): Part[] {
  const ids = new Set(components.map((c) => c.componentId));
  const count = (id: string) => components.find((c) => c.componentId === id)?.count ?? 0;
  const material = [...ids].find((id) => id.startsWith('mat-'));
  const roof = [...ids].find((id) => id.startsWith('roof-'));
  const bodyColor = (material && MATERIAL_COLORS[material]) ?? '#cfd3da';
  const body = BODY[baseId] ?? { height: 4, kind: 'hall' as const };
  // Layout: the engine's footprint is the plot boundary and nothing is drawn outside it. The
  // structure stands in a core; side additions use the yard margin around it (front = +z).
  const platformDepth = ids.has('cap-extended-platform') ? 6 : 0;
  const W = footprint.width;
  const Dm = footprint.depth - platformDepth;
  const zMain = -platformDepth / 2;
  const mx = Math.min(4.5, Math.max(2.6, W * 0.12));
  const mz = Math.min(4.5, Math.max(2.2, Dm * 0.15));
  const w = W - 2 * mx;
  const d = Dm - 2 * mz;
  const front = zMain + d / 2; // core front edge
  const back = zMain - d / 2;
  const frontYard = zMain + d / 2 + mz / 2;
  const backYard = zMain - d / 2 - mz / 2;
  const leftYard = -w / 2 - mx / 2;
  const rightYard = w / 2 + mx / 2;
  const parts: Part[] = [];
  const base = 'base';
  const mat = material ?? base;

  // Plot paving, slab and structure.
  parts.push(box(base, '#aeb4bc', 0, 0, zMain, W, 0.12, Dm));
  parts.push(box(base, PALETTE.concreteDark, 0, 0, zMain, w, 0.4, d));
  const floors = ids.has('cap-second-floor') ? 2 : 1;
  const top = 0.4 + body.height * floors;
  if (body.kind === 'canopy') {
    parts.push(...columns(mat, bodyColor, w, d, body.height, 6).map((p) => ({ ...p, z: p.z + zMain, y: p.y + 0.4 })));
    parts.push(box(mat, bodyColor, 0, 0.4, back + 0.6, w - 2, 2.6, 0.3));
  } else if (body.kind === 'pergola') {
    parts.push(box(base, PALETTE.lawn, 0, 0.12, zMain, W, 0.05, Dm));
    parts.push(...columns(mat, bodyColor, w * 0.7, d * 0.7, body.height, 4).map((p) => ({ ...p, z: p.z + zMain, y: p.y + 0.4 })));
  } else if (body.kind === 'tank') {
    const dia = Math.min(w * 0.5, d * 0.9);
    parts.push(cyl(mat, bodyColor, -w / 2 + dia / 2 + 0.3, 0.4, zMain, dia, body.height));
    parts.push(box(mat, bodyColor, w * 0.28, 0.4, zMain, w * 0.38, body.height * 0.7, d * 0.6));
  } else {
    parts.push(box(mat, bodyColor, 0, 0.4, zMain, w * 0.92, body.height, d * 0.86));
    parts.push(box(base, PALETTE.glass, 0, 0.6, zMain + d * 0.43 + 0.02, w * 0.4, 2.6, 0.12));
  }
  if (floors === 2) {
    const fw = body.kind === 'pergola' ? w * 0.7 : w * 0.92;
    const fd = body.kind === 'canopy' ? d : body.kind === 'pergola' ? d * 0.7 : d * 0.86;
    parts.push(box('cap-second-floor', bodyColor, 0, 0.4 + body.height, zMain, fw, body.height, fd));
    parts.push(box('cap-second-floor', PALETTE.glass, 0, 0.4 + body.height + 1, zMain + fd / 2 + 0.02, fw * 0.8, 1.4, 0.1));
  }

  // Roof.
  const roofW = body.kind === 'pergola' ? w * 0.78 : body.kind === 'tank' ? w * 0.42 : w + 0.4;
  const roofD = body.kind === 'pergola' ? d * 0.78 : body.kind === 'tank' ? d * 0.64 : d + 0.4;
  const roofX = body.kind === 'tank' ? w * 0.28 : 0;
  const roofY = body.kind === 'tank' ? 0.4 + body.height * 0.7 * floors : top;
  if (roof) parts.push(box(roof, ROOF_COLORS[roof] ?? PALETTE.roof, roofX, roofY, zMain, roofW, 0.35, roofD));
  const roofTop = roofY + (roof ? 0.35 : 0);

  // Energy.
  if (ids.has('energy-solar')) parts.push(...solarRows('energy-solar', roofW * 0.9, roofD * 0.9, roofTop + 0.3, 3).map((p) => ({ ...p, x: p.x + roofX, z: p.z + zMain })));
  if (ids.has('energy-battery')) parts.push(box('energy-battery', PALETTE.mint, leftYard, 0, zMain + d / 4, Math.min(1.8, mx - 0.6), 2, Math.min(2.6, d / 2 - 0.4)));
  if (ids.has('energy-led')) for (const s of [-1, 1]) parts.push(cyl('energy-led', PALETTE.steel, s * (W / 2 - 0.6), 0, zMain + Dm / 2 - 0.6, 0.15, 4.5), box('energy-led', '#fff3c4', s * (W / 2 - 0.6), 4.5, zMain + Dm / 2 - 0.6, 0.8, 0.25, 0.4));
  if (ids.has('energy-ev-charging')) for (let i = 0; i < 3; i++) parts.push(box('energy-ev-charging', PALETTE.mint, rightYard, 0, back + 0.6 + (i * Math.max(1, d / 2 - 1.2)) / 2, 0.6, 1.6, 0.5));

  // Water.
  if (ids.has('water-rainwater')) {
    const dia = Math.min(1.6, mz - 0.4);
    parts.push(cyl('water-rainwater', PALETTE.blue, w * 0.4, 0, backYard, dia, 2.2), box('water-rainwater', PALETTE.steel, w * 0.4, 2.2, back - mz / 4, 0.15, 0.15, mz / 2));
  }
  if (ids.has('water-permeable-apron')) parts.push(box('water-permeable-apron', '#b8c4cf', 0, 0.12, frontYard, W, 0.06, mz));
  const tanks = count('water-underground-tank');
  for (let i = 0; i < tanks; i++) parts.push(box('water-underground-tank', PALETTE.water, -w / 4 + (i * w) / 2, -3.2, zMain, w * 0.38, 2.6, d * 0.5));

  // Accessibility.
  if (ids.has('access-ramp')) parts.push(box('access-ramp', PALETTE.lavender, -w / 4, 0.12, frontYard, 2.4, 0.3, mz));
  if (ids.has('access-tactile')) parts.push(box('access-tactile', '#f2d36b', 0, 0.42, front - 0.5, w * 0.8, 0.05, 0.6));
  if (ids.has('access-toilets')) parts.push(box('access-toilets', PALETTE.lavender, leftYard, 0, zMain - d / 4, mx - 0.6, 2.6, Math.min(2.6, d / 2 - 0.4)));
  if (ids.has('access-info')) parts.push(box('access-info', PALETTE.blue, w / 4, 0.4, front - 0.2, 1.4, 2.2, 0.2));

  // Capacity.
  const seats = count('cap-seating');
  for (let i = 0; i < seats; i++) parts.push(box('cap-seating', PALETTE.bench, -w / 4 + i * (w / 2), 0.4, zMain + d * 0.1, w * 0.3, 0.5, 0.7));
  if (ids.has('cap-extended-platform')) parts.push(box('cap-extended-platform', PALETTE.concrete, 0, 0, zMain + Dm / 2 + platformDepth / 2, W, 0.4, platformDepth));

  // Amenities.
  if (ids.has('amenity-water-fountain')) parts.push(cyl('amenity-water-fountain', PALETTE.blue, w / 4 - 2, 0.12, frontYard, 0.6, 1.1));
  if (ids.has('amenity-bike-parking')) for (let i = 0; i < 4; i++) parts.push(box('amenity-bike-parking', PALETTE.steel, W / 2 - 1.6 - i * 1.1, 0.12, frontYard, 0.1, 0.9, Math.min(1.6, mz - 0.4)));
  if (ids.has('amenity-kiosk')) {
    const kw = mx - 0.6;
    parts.push(box('amenity-kiosk', PALETTE.timber, rightYard, 0, front - 1.4, kw, 2.4, 2.2), box('amenity-kiosk', PALETTE.mint, rightYard, 2.4, front - 1.4, mx - 0.2, 0.2, 2.8));
  }
  if (ids.has('amenity-shade-trees')) {
    const scale = Math.min(1, (mz - 0.2) / 3.6);
    // Along the front edge (in view, giving shade where people wait), between ramp, fountain and racks.
    for (const x of [-w * 0.42, w * 0.05, w * 0.25]) parts.push(...tree('amenity-shade-trees', x, frontYard, scale));
  }

  return parts;
}

/**
 * Direction a component's parts move in the exploded view: roofs and roof equipment lift, the
 * second floor lifts less, underground tanks drop, and side additions slide outward.
 */
export function explodeOffset(group: string, parts: readonly Part[]): [number, number, number] {
  if (group === 'base') return [0, 0, 0];
  if (group.startsWith('mat-')) return [0, 2.5, 0];
  if (group === 'cap-second-floor') return [0, 6, 0];
  if (group.startsWith('roof-')) return [0, 10, 0];
  if (group === 'energy-solar') return [0, 15, 0];
  if (group === 'water-underground-tank') return [0, -5, 0];
  let cx = 0;
  let cz = 0;
  for (const p of parts) {
    cx += p.x;
    cz += p.z;
  }
  cx /= Math.max(1, parts.length);
  cz /= Math.max(1, parts.length);
  const len = Math.hypot(cx, cz) || 1;
  return [(cx / len) * 6, 1.5, (cz / len) * 6];
}
