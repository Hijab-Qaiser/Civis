import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { civisMapData } from './build/civis-map-data.ts';

const repoRoot = resolve(import.meta.dirname, '../..');

/**
 * Link previews need absolute URLs. When VITE_SITE_URL is set at build time (the deployed address,
 * e.g. https://example.org/civis/), og:image becomes absolute and og:url is added; otherwise the
 * relative path is kept and previews may show no image.
 */
function socialMeta(siteUrl: string | undefined): Plugin {
  return {
    name: 'civis-social-meta',
    transformIndexHtml(html) {
      if (!siteUrl) return html;
      const base = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;
      return html
        .replace('content="./social-preview.png"', `content="${base}social-preview.png"`)
        .replace('<meta name="twitter:card"', `<meta property="og:url" content="${base}" />\n    <meta name="twitter:image" content="${base}social-preview.png" />\n    <meta name="twitter:card"`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Relative base: the static build works from any folder or sub-path of a host.
  base: './',
  plugins: [react(), tailwindcss(), civisMapData(resolve(repoRoot, 'data/lahore')), socialMeta(loadEnv(mode, import.meta.dirname, 'VITE_').VITE_SITE_URL)],
  server: { port: 5173, strictPort: false },
  preview: { port: 4173, strictPort: false },
  build: {
    target: 'es2022',
    // Source maps would be most of the upload; the source is public anyway.
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
}));
