/**
 * A deliberately plain static file host for checking the production build: files only, no
 * single-page fallback, an optional sub-path, and a Content-Security-Policy like the one
 * Embarko documents (own origin, https: and data:, plus blob: for images, media, fetch and
 * workers). Inline and eval scripts are refused here, so the check is at least that strict.
 *
 *   npx tsx tools/static-server.ts <folder> <port> [base-path]
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const [dir = 'dist', port = '4320', base = '/'] = process.argv.slice(2);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8',
};
const CSP = "default-src 'self' https: data:; script-src 'self' https:; style-src 'self' https: 'unsafe-inline'; img-src 'self' https: data: blob:; connect-src 'self' https: data: blob:; worker-src 'self' blob:; object-src 'none'";

createServer(async (req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
  const rel = path.startsWith(base) ? normalize(path.slice(base.length) || 'index.html') : null;
  try {
    if (rel === null || rel.startsWith(`..${sep}`)) throw new Error('outside');
    const body = await readFile(join(dir, rel));
    const ext = extname(rel);
    const zip = /\.(html|js|css|json|svg|md)$/.test(ext) && /gzip/.test(req.headers['accept-encoding'] ?? '');
    res.writeHead(200, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', ...(zip ? { 'Content-Encoding': 'gzip' } : {}) });
    res.end(zip ? gzipSync(body) : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}).listen(Number(port), () => console.log(`http://localhost:${port}${base}`));
