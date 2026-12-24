/**
 * Parsers for the extraction output: GeoJSON Text Sequences (RFC 8142) from extract_regions.py.
 */

export type Position = [number, number];

export interface OsmGeoJsonFeature {
  readonly type: 'Feature';
  readonly geometry:
    | { readonly type: 'Point'; readonly coordinates: Position }
    | { readonly type: 'LineString'; readonly coordinates: Position[] }
    | { readonly type: 'Polygon'; readonly coordinates: Position[][] }
    | { readonly type: 'MultiPolygon'; readonly coordinates: Position[][][] }
    | { readonly type: 'MultiLineString'; readonly coordinates: Position[][] };
  /** OSM tags plus osmium attributes prefixed with "@" (@type, @id, @way_nodes). */
  readonly properties: Readonly<Record<string, unknown>>;
}

/** Parse a GeoJSON Text Sequence (one feature per line, optionally prefixed by RS). */
export function parseGeoJsonSeq(text: string): OsmGeoJsonFeature[] {
  const out: OsmGeoJsonFeature[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\x1e/, '').trim();
    if (line.length === 0) continue;
    const f = JSON.parse(line) as OsmGeoJsonFeature;
    if (f.type === 'Feature' && f.geometry) out.push(f);
  }
  return out;
}

/** Split feature properties into string tags and osmium attributes. */
export function splitProperties(props: Readonly<Record<string, unknown>>): {
  tags: Record<string, string>;
  osmType: 'node' | 'way' | 'relation';
  osmId: number;
  wayNodes: number[] | null;
} {
  const tags: Record<string, string> = {};
  for (const [k, v] of Object.entries(props)) {
    if (!k.startsWith('@') && typeof v === 'string') tags[k] = v;
  }
  const t = props['@type'];
  const osmType = t === 'node' || t === 'way' || t === 'relation' ? t : null;
  const osmId = Number(props['@id']);
  if (osmType === null || !Number.isSafeInteger(osmId)) {
    throw new Error(`Feature is missing @type/@id attributes: ${JSON.stringify(props).slice(0, 200)}`);
  }
  const wn = props['@way_nodes'];
  const wayNodes = Array.isArray(wn) ? wn.map((n) => Number(n)) : null;
  return { tags, osmType, osmId, wayNodes };
}

export interface RouteMember {
  readonly type: 'node' | 'way' | 'relation';
  readonly id: number;
  readonly role: string;
}

/** A route relation as written by extract_regions.py (relations.json). */
export interface RouteRelation {
  readonly id: number;
  readonly tags: Readonly<Record<string, string>>;
  readonly members: readonly RouteMember[];
}
