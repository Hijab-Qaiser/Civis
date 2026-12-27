import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a production build (`--mode e2e` only switches on the read-only
 * `window.__civis` test handle), so measured draw calls and triangles are the shipped numbers.
 */
const PORT = 4317;

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
    // Headless Chromium draws WebGL with SwiftShader (software); numbers like draw calls and
    // triangles do not depend on the GPU, frame rate does and is not asserted here.
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] },
    // Decorative motion (traffic, rain, turntables) stays still, so runs are deterministic.
    reducedMotion: 'reduce',
    // Returning player: the quick tour is already done (the onboarding spec starts fresh).
    storageState: {
      cookies: [],
      origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'civis.settings', value: JSON.stringify({ state: { tutorialCompleted: true }, version: 1 }) }] }],
    },
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
