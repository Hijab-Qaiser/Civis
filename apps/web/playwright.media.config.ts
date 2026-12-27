import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/**
 * Not a test: records the README's GIF frames and stills from the real game (see
 * tools/readme-media.capture.ts). Run: npx playwright test --config playwright.media.config.ts
 */
export default defineConfig({
  ...base,
  testDir: './tools',
  testMatch: 'readme-media.capture.ts',
  outputDir: './test-results/media-run',
  timeout: 900_000,
  fullyParallel: true,
  workers: 4,
  projects: [{ name: 'media', use: { ...(base.projects?.[0]?.use ?? {}), viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, channel: 'chromium', trace: 'off', launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist'] } } }],
});
