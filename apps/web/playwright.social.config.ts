import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/**
 * Not a test: renders public/social-preview.png (1200×630) from the real landing page, with the
 * live 3D miniature of a mapped Lahore region. Run: npx playwright test --config playwright.social.config.ts
 */
export default defineConfig({
  ...base,
  testDir: './tools',
  projects: [{ name: 'social', use: { ...(base.projects?.[0]?.use ?? {}), viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 } }],
});
