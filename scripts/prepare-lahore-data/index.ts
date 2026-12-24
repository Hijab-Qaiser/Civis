/**
 * Reproducible Lahore data preparation.  Usage:
 *
 *   npm run data:prepare                 # verify source, extract, build regions, write manifest
 *   npm run data:prepare -- --skip-extract   # rebuild regions from the existing extraction
 *
 * Inputs : data/raw/pakistan-261221.osm.pbf (+ .md5)   — see docs/geographic-data.md
 * Tooling: data/work/.venv (pyosmium + pyproj, see requirements.txt); override with CIVIS_PYTHON
 * Outputs: data/lahore/regions/<regionId>.json, data/lahore/checks/<regionId>.source-samples.json,
 *          data/lahore/manifest.json
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { DatasetManifest, ManifestRegion, RegionFile } from '../../packages/engine/src/index.ts';
import { buildRegion, extractBBox } from './build-region.ts';
import { DATASET, EXTRACT_MARGIN_M, REGIONS } from './config.ts';
import { knownGapsFor } from './gaps.ts';
import { parseGeoJsonSeq, type RouteRelation } from './parse.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = path.join(ROOT, 'data/raw');
const WORK = path.join(ROOT, 'data/work/extract');
const OUT = path.join(ROOT, 'data/lahore');

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function pythonExecutable(): string {
  if (process.env['CIVIS_PYTHON']) return process.env['CIVIS_PYTHON'];
  const venv = path.join(ROOT, 'data/work/.venv');
  return process.platform === 'win32' ? path.join(venv, 'Scripts/python.exe') : path.join(venv, 'bin/python');
}

function verifySource(): { file: string; md5: string; sha256: string; downloadedAt: string } {
  const file = path.join(RAW, DATASET.sourceFile);
  const md5File = `${file}.md5`;
  if (!existsSync(file) || !existsSync(md5File)) {
    throw new Error(
      `Missing ${DATASET.sourceFile}. Download it (about 152 MB) with:\n` +
        `  curl -fL -o data/raw/${DATASET.sourceFile} ${DATASET.sourceUrl}\n` +
        `  curl -fL -o data/raw/${DATASET.sourceFile}.md5 ${DATASET.md5Url}`,
    );
  }
  const expected = (readFileSync(md5File, 'utf8').trim().split(/\s+/)[0] ?? '').toLowerCase();
  const buf = readFileSync(file);
  const md5 = createHash('md5').update(buf).digest('hex');
  if (md5 !== expected) throw new Error(`MD5 mismatch for ${DATASET.sourceFile}: expected ${expected}, got ${md5}`);
  return { file, md5, sha256: sha256(buf), downloadedAt: statSync(file).mtime.toISOString() };
}

function runExtraction(sourceFile: string): void {
  mkdirSync(WORK, { recursive: true });
  const boxes = REGIONS.map((r) => ({ regionId: r.regionId, bbox: extractBBox(r, EXTRACT_MARGIN_M) }));
  const boxesFile = path.join(WORK, 'regions.json');
  writeFileSync(boxesFile, JSON.stringify(boxes, null, 2));
  const script = path.join(ROOT, 'scripts/prepare-lahore-data/extract_regions.py');
  console.log(`Extracting ${REGIONS.length} regions with pyosmium (this reads the whole extract)...`);
  const r = spawnSync(pythonExecutable(), ['-I', script, sourceFile, boxesFile, WORK], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`extract_regions.py failed with status ${r.status}`);
}

function main(): void {
  const skipExtract = process.argv.includes('--skip-extract');
  const source = verifySource();
  console.log(`Source verified: ${DATASET.sourceFile} md5=${source.md5}`);
  if (!skipExtract) runExtraction(source.file);
  const sourceInfo = JSON.parse(readFileSync(path.join(WORK, 'source-info.json'), 'utf8')) as {
    osmosis_replication_timestamp: string;
    generator: string;
  };

  mkdirSync(path.join(OUT, 'regions'), { recursive: true });
  mkdirSync(path.join(OUT, 'checks'), { recursive: true });
  const manifestRegions: ManifestRegion[] = [];
  for (const config of REGIONS) {
    const dir = path.join(WORK, config.regionId);
    const features = parseGeoJsonSeq(readFileSync(path.join(dir, 'features.geojsonseq'), 'utf8'));
    const relations = JSON.parse(readFileSync(path.join(dir, 'relations.json'), 'utf8')) as RouteRelation[];
    const t0 = performance.now();
    const { region, samples, warnings } = buildRegion({ config, datasetVersion: DATASET.version, features, relations });
    const ms = performance.now() - t0;
    const json = JSON.stringify(region);
    const buf = Buffer.from(json, 'utf8');
    const file = `regions/${config.regionId}.json`;
    writeFileSync(path.join(OUT, file), buf);
    writeFileSync(
      path.join(OUT, 'checks', `${config.regionId}.source-samples.json`),
      JSON.stringify({ regionId: config.regionId, datasetVersion: DATASET.version, samples }, null, 1),
    );
    const gz = gzipSync(buf, { level: 9 });
    manifestRegions.push({
      regionId: config.regionId,
      name: config.name,
      description: config.description,
      intendedScenario: config.intendedScenario,
      file,
      centerLonLat: config.center,
      sizeM: config.sizeM,
      lonLatBounds: region.bounds.lonLat,
      cornersLonLat: region.bounds.cornersLonLat,
      bytes: buf.length,
      gzipBytes: gz.length,
      sha256: sha256(buf),
      stats: region.stats,
      knownGaps: [...knownGapsFor(region), ...config.manualNotes],
    });
    report(region, buf.length, gz.length, ms, warnings);
  }

  const manifest: DatasetManifest = {
    schemaVersion: 1,
    datasetVersion: DATASET.version,
    source: {
      name: DATASET.sourceName,
      url: DATASET.sourceUrl,
      file: DATASET.sourceFile,
      md5: source.md5,
      sha256: source.sha256,
      osmDataTimestamp: sourceInfo.osmosis_replication_timestamp || null,
      downloadedAt: source.downloadedAt,
    },
    license: {
      name: 'Open Database License (ODbL) v1.0',
      url: 'https://opendatacommons.org/licenses/odbl/1-0/',
      attribution: '© OpenStreetMap contributors',
      attributionUrl: 'https://www.openstreetmap.org/copyright',
    },
    crs: {
      geographic: 'EPSG:4326',
      projected: 'EPSG:32643',
      projDefinition: '+proj=utm +zone=43 +datum=WGS84 +units=m +no_defs +type=crs',
    },
    tooling: {
      extraction: 'pyosmium 4.4.0 (libosmium) via scripts/prepare-lahore-data/extract_regions.py',
      projection: 'proj4js (packages/engine), verified against PROJ 9.5.1 via pyproj 3.7.2',
      polygonClipping: 'polygon-clipping 0.15',
      sourceGenerator: sourceInfo.generator,
    },
    generatedAt: new Date().toISOString(),
    regions: manifestRegions,
    knownGaps: [
      'OpenStreetMap coverage in Lahore is volunteer-mapped and uneven; unmapped buildings, roads or paths are absent, not verified as non-existent.',
      'Most buildings have no height or building:levels tag; their heights are deterministic estimates by building type (flagged heightEstimated).',
      'Road widths are estimated from road class unless width or lanes are tagged (flagged widthEstimated).',
      'Terrain is assumed flat; no elevation data is included.',
      'Areas whose outline lies entirely outside the extract box (e.g. a large land-use polygon enclosing a region) are not included.',
      'Nothing in this dataset is a measured air-quality, traffic, flood or demographic value.',
    ],
  };
  writeFileSync(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`\nWrote data/lahore/manifest.json (${DATASET.version})`);
}

function report(region: RegionFile, bytes: number, gzipBytes: number, ms: number, warnings: string[]): void {
  const s = region.stats;
  console.log(`\n== ${region.regionId} (${region.name}) built in ${ms.toFixed(0)} ms`);
  console.log(`   file ${(bytes / 1024).toFixed(0)} KB, gzip ${(gzipBytes / 1024).toFixed(0)} KB, vertices ${s.vertices}`);
  console.log(
    `   buildings ${s.buildings} (mapped height ${s.buildingsWithMappedHeight}, holes ${s.buildingsWithHoles}, multipart ${s.multipartBuildings}, footprint coverage ${(s.buildingFootprintCoverage * 100).toFixed(1)}%)`,
  );
  console.log(`   roads ${s.roads} (${(s.roadLengthM / 1000).toFixed(1)} km, nodes ${s.roadNodes}, bridges ${s.bridges}, tunnels ${s.tunnels})`);
  console.log(
    `   green ${s.greenAreas}, water ${s.waterAreas}, waterways ${s.waterways}, landuse ${s.landUse}, railways ${s.railways}, pois ${s.pois}, transit routes ${s.transitRoutes}`,
  );
  if (warnings.length > 0) console.log(`   warnings (${warnings.length}): ${warnings.slice(0, 8).join(' | ')}`);
}

main();
