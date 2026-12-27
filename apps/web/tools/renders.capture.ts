/**
 * Not a test: renders the still pictures used by the site from the live 3D scenes, so every picture
 * shows the real mapped regions and the game's own models. Needs a running build:
 *
 *   npx tsx tools/renders.capture.ts http://localhost:4173/
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const url = process.argv[2] ?? 'http://localhost:4173/';
const only = process.argv[3];
const OUT = join('src', 'assets', 'renders');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });

/** Encodes a screenshot as WebP in the browser itself, so no image library is needed. */
async function save(page: Page, name: string, width: number, quality: number, clip?: { x: number; y: number; width: number; height: number }) {
  const png = (await page.screenshot(clip ? { clip } : {})).toString('base64');
  const webp = await page.evaluate(
    async ([data, w, q]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data as string}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w as number;
      c.height = Math.round((img.height * c.width) / img.width);
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', q as number).split(',')[1]!;
    },
    [png, width, quality] as const,
  );
  const bytes = Buffer.from(webp, 'base64');
  writeFileSync(join(OUT, `${name}.webp`), bytes);
  console.log(name, `${Math.round(bytes.length / 1024)} kB`);
}

async function open(width: number, height: number) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' });
  await context.addInitScript(() => localStorage.setItem('civis.settings', JSON.stringify({ state: { tutorialCompleted: true, graphicsQuality: 'high' }, version: 1 })));
  return context.newPage();
}

/** The landing stage alone, without type or shading. */
async function stage(width: number, height: number, shots: readonly [chapter: number, region: string, name: string, w: number, q: number, clip?: { x: number; y: number; width: number; height: number }][]) {
  const page = await open(width, height);
  await page.goto(url);
  await page.locator('[data-stage]:not([data-stage="loading"])').waitFor();
  await page.addStyleTag({ content: 'header, section, footer, [data-stage] > [aria-hidden], .sticky > .absolute:not([data-stage]) { visibility: hidden !important }' });
  for (const [chapter, region, name, w, q, clip] of shots) {
    await page.evaluate((c) => window.scrollTo(0, c * innerHeight), chapter);
    await page.locator(`[data-stage="${region}"]`).waitFor();
    await page.waitForTimeout(1800);
    await save(page, name, w, q, clip);
  }
  await page.close();
}

/** Each Workshop base on its own, as the Workshop first shows it. */
async function bases() {
  const page = await open(640, 800);
  await page.goto(`${url}#/scenarios`);
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await page.waitForURL(/#\/play$/);
  for (const [name, id] of [['bus station', 'bus-station'], ['community hub', 'community-hub'], ['park pavilion', 'park-pavilion'], ['stormwater station', 'water-station']] as const) {
    await page.goto(`${url}#/workshop`);
    await page.getByRole('button', { name: `Design a ${name}` }).click();
    await page.addStyleTag({ content: '[data-studio] { position: fixed !important; inset: 0 !important; height: auto !important; z-index: 99 } [data-studio] .panel { display: none }' });
    await page.waitForTimeout(1500);
    await save(page, `base-${id}`, 640, 0.8);
    await page.reload();
    await page.getByRole('button', { name: /^Continue/ }).click();
  }
  await page.close();
}

const jobs: Record<string, () => Promise<void>> = {
  scenarios: () =>
    stage(900, 1360, [
      [1, 'gulberg-liberty', 'clean-air', 880, 0.8, { x: 0, y: 0, width: 900, height: 1125 }],
      [2, 'lakshmi-chowk', 'floodproof', 880, 0.8, { x: 0, y: 0, width: 900, height: 1125 }],
      [3, 'kalma-chowk', 'gridlock', 880, 0.8, { x: 0, y: 0, width: 900, height: 1125 }],
    ]),
  bases,
  heroWide: () => stage(1440, 900, [[0, 'gulberg-liberty', 'hero-wide', 1280, 0.6]]),
  heroTall: () => stage(390, 844, [[0, 'gulberg-liberty', 'hero-tall', 585, 0.6]]),
};
await Promise.all(Object.entries(jobs).filter(([k]) => !only || k === only).map(([, run]) => run()));
await browser.close();
