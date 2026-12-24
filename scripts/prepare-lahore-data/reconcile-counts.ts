/**
 * Diagnostic: reconcile the pipeline's building counts with the independent coverage scan
 * (coverage_scan.py) and summarise building-height tags. Usage:
 *
 *   npx tsx scripts/prepare-lahore-data/reconcile-counts.ts
 *
 * The scan counts building *ways* whose *first node* lies inside the region's lon/lat
 * envelope. The pipeline keeps every building (way or multipolygon relation) whose cleaned
 * footprint touches the UTM-aligned region square. This script classifies every difference.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  boundsContainPoint,
  createLocalProjection,
  parseHeightValue,
  parseLevelsValue,
  type DatasetManifest,
  type RegionFile,
} from '../../packages/engine/src/index.ts';
import { parseGeoJsonSeq, splitProperties } from './parse.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'data/lahore/manifest.json'), 'utf8')) as DatasetManifest;

for (const m of manifest.regions) {
  const region = JSON.parse(readFileSync(path.join(ROOT, 'data/lahore', m.file), 'utf8')) as RegionFile;
  const proj = createLocalProjection(region.crs.originProjected);
  const features = parseGeoJsonSeq(readFileSync(path.join(ROOT, 'data/work/extract', m.regionId, 'features.geojsonseq'), 'utf8'));
  const env = m.lonLatBounds;
  const pipeline = new Set(region.buildings.map((b) => b.id));

  const scanSet = new Set<string>();
  const firstNodeOutsideSquare: string[] = [];
  for (const f of features) {
    const { tags, osmType, osmId } = splitProperties(f.properties);
    if (osmType !== 'way' || tags['building'] === undefined || tags['building'] === 'no') continue;
    if (f.geometry.type !== 'MultiPolygon' && f.geometry.type !== 'Polygon') continue;
    const outer = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0]?.[0];
    const first = outer?.[0];
    if (!first) continue;
    const id = `osm:w${osmId}`;
    if (first[0] >= env.west && first[0] <= env.east && first[1] >= env.south && first[1] <= env.north) {
      scanSet.add(id);
      const p = proj.toLocal([first[0], first[1]]);
      if (!boundsContainPoint(region.bounds.local, p.x, p.z)) firstNodeOutsideSquare.push(id);
    }
  }

  const onlyPipeline = [...pipeline].filter((id) => !scanSet.has(id));
  const onlyScan = [...scanSet].filter((id) => !pipeline.has(id));
  const relations = onlyPipeline.filter((id) => id.startsWith('osm:r'));
  const edgeWays = onlyPipeline.filter((id) => id.startsWith('osm:w'));
  console.log(`\n== ${m.regionId}: pipeline ${pipeline.size}, scan-rule ${scanSet.size}`);
  console.log(`   in pipeline only: ${onlyPipeline.length} = ${relations.length} multipolygon relations (scan counts ways only) + ${edgeWays.length} edge-crossing ways whose first node is outside the envelope`);
  console.log(`   in scan only: ${onlyScan.length} (first node inside the lon/lat envelope but footprint not touching the grid-aligned square: ${onlyScan.filter((id) => firstNodeOutsideSquare.includes(id)).length})`);
  for (const id of onlyScan) console.log(`     ${id}`);

  // Height-tag statistics straight from the source tags (not the pipeline's interpretation).
  let heightTag = 0;
  let levelsTag = 0;
  let validHeight = 0;
  let validLevels = 0;
  const levelValues = new Map<string, number>();
  for (const f of features) {
    const { tags, osmType, osmId } = splitProperties(f.properties);
    const id = `osm:${osmType[0]}${osmId}`;
    if (!pipeline.has(id) || f.geometry.type === 'LineString' || f.geometry.type === 'Point') continue;
    if (tags['height'] !== undefined) {
      heightTag++;
      if (parseHeightValue(tags['height']) !== null) validHeight++;
    }
    if (tags['building:levels'] !== undefined) {
      levelsTag++;
      if (parseLevelsValue(tags['building:levels']) !== null) validLevels++;
      levelValues.set(tags['building:levels'], (levelValues.get(tags['building:levels']) ?? 0) + 1);
    }
  }
  const bySource = region.buildings.reduce<Record<string, number>>((acc, b) => ((acc[b.heightSource] = (acc[b.heightSource] ?? 0) + 1), acc), {});
  console.log(`   height tags: ${heightTag} (valid ${validHeight}); building:levels tags: ${levelsTag} (valid ${validLevels})`);
  console.log(`   building:levels values: ${JSON.stringify(Object.fromEntries([...levelValues].sort()))}`);
  console.log(`   pipeline heightSource: ${JSON.stringify(bySource)}`);
}
