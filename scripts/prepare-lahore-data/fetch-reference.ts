/**
 * Fetch independent landmark coordinates from Wikidata (CC0) for each region, once, at
 * development time. Usage: npm run data:reference
 *
 * Output: data/lahore/reference/wikidata-landmarks.json. The integration tests compare these
 * coordinates with the positions of the OSM features that link to the same Wikidata item
 * (`wikidata=Q…` tag). Wikidata coordinates are mostly sourced from Wikipedia/GeoNames, so they
 * are an independent (if approximate) check of the projected OSM geometry.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatasetManifest } from '../../packages/engine/src/index.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENDPOINT = 'https://query.wikidata.org/sparql';
/** Search margin around each region square, in degrees (~500 m). */
const MARGIN_DEG = 0.005;

interface Binding {
  item: { value: string };
  itemLabel?: { value: string };
  coord: { value: string };
}

async function query(west: number, south: number, east: number, north: number): Promise<Binding[]> {
  const sparql = `SELECT ?item ?itemLabel ?coord WHERE {
  SERVICE wikibase:box {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(${west} ${south})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(${east} ${north})"^^geo:wktLiteral .
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;
  const res = await fetch(`${ENDPOINT}?format=json&query=${encodeURIComponent(sparql)}`, {
    headers: { 'User-Agent': 'CivisDataPrep/0.1 (educational urban-planning game; one-off reference fetch)', Accept: 'application/sparql-results+json' },
  });
  if (!res.ok) throw new Error(`Wikidata query failed: ${res.status} ${res.statusText}`);
  const body = (await res.json()) as { results: { bindings: Binding[] } };
  return body.results.bindings;
}

async function main(): Promise<void> {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'data/lahore/manifest.json'), 'utf8')) as DatasetManifest;
  const regions: Record<string, { qid: string; label: string; lonLat: [number, number] }[]> = {};
  for (const r of manifest.regions) {
    const b = r.lonLatBounds;
    const rows = await query(b.west - MARGIN_DEG, b.south - MARGIN_DEG, b.east + MARGIN_DEG, b.north + MARGIN_DEG);
    regions[r.regionId] = rows
      .map((row) => {
        const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(row.coord.value);
        return {
          qid: row.item.value.replace('http://www.wikidata.org/entity/', ''),
          label: row.itemLabel?.value ?? '',
          lonLat: [Number(m?.[1]), Number(m?.[2])] as [number, number],
        };
      })
      .filter((x) => Number.isFinite(x.lonLat[0]) && Number.isFinite(x.lonLat[1]))
      .sort((a, b) => a.qid.localeCompare(b.qid));
    console.log(`${r.regionId}: ${regions[r.regionId]?.length ?? 0} Wikidata items`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  mkdirSync(path.join(ROOT, 'data/lahore/reference'), { recursive: true });
  writeFileSync(
    path.join(ROOT, 'data/lahore/reference/wikidata-landmarks.json'),
    `${JSON.stringify({ source: 'Wikidata (https://www.wikidata.org), CC0 1.0', fetchedAt: new Date().toISOString(), marginDeg: MARGIN_DEG, regions }, null, 1)}\n`,
  );
}

await main();
