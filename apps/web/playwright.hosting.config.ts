import { defineConfig, devices } from '@playwright/test';

/** Checks the real production build (`npm run build` first) on a plain static host, in a sub-path. */
export default defineConfig({
  testDir: './e2e-hosting',
  outputDir: './test-results/hosting',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    baseURL: 'http://localhost:4320/some/folder/',
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] },
    reducedMotion: 'reduce',
  },
  webServer: { command: 'npx tsx tools/static-server.ts dist 4320 /some/folder/', url: 'http://localhost:4320/some/folder/', reuseExistingServer: false },
});
