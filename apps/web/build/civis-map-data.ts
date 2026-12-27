/**
 * Serves the OpenStreetMap-derived Lahore dataset to the app without copying it into the source
 * tree. Dev and preview: a middleware answers `<base>data/lahore/...`. Build: the same files are
 * emitted into `dist/data/lahore/`, together with the dataset's ODbL licence notice.
 *
 * Only the manifest, the region files it lists and LICENSE.md are exposed. Nothing else under
 * `data/` (checks, references, samples, raw extracts) is served or bundled.
 */
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

const URL_PREFIX = 'data/lahore/';

export function civisMapData(dataDir: string): Plugin {
  const manifestPath = resolve(dataDir, 'manifest.json');
  const allowedFiles = (): string[] => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { regions: { file: string }[] };
    return ['manifest.json', 'LICENSE.md', ...manifest.regions.map((r) => r.file)];
  };
  let base = '/';

  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? '').split('?')[0] ?? '';
    const prefix = `${base}${URL_PREFIX}`;
    if (!url.startsWith(prefix)) return next();
    const rel = decodeURIComponent(url.slice(prefix.length));
    if (!allowedFiles().includes(rel)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    res.setHeader('Content-Type', rel.endsWith('.json') ? 'application/json' : 'text/markdown; charset=utf-8');
    res.end(readFileSync(resolve(dataDir, rel)));
  };

  return {
    name: 'civis-map-data',
    configResolved(config) {
      base = config.base.startsWith('/') ? config.base : '/';
    },
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    generateBundle() {
      for (const rel of allowedFiles()) {
        this.emitFile({ type: 'asset', fileName: `${URL_PREFIX}${rel}`, source: readFileSync(resolve(dataDir, rel)) });
      }
    },
  };
}
