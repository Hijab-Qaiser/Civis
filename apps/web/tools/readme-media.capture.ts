/**
 * Records the README media from the real game, driven through its real controls:
 *
 *   npx playwright test --config playwright.media.config.ts   # frames and stills
 *   python tools/encode-media.py                              # GIFs in docs/screenshots
 *
 * The page clock is stepped by hand, one GIF frame at a time, so motion is smooth however slowly
 * the 3D view is drawn. The only thing added to the picture is a pointer that follows the mouse.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startScenario, waitForScene } from '../e2e/helpers.ts';

const FPS = 12;
// Not in test-results: every Playwright run empties that folder.
const FRAMES = join('node_modules', '.cache', 'media-frames');
const STILLS = join('..', '..', 'docs', 'screenshots');
// One folder per worker, so parallel workers never read a half-written save.
const SAVES = join('test-results', 'winning-saves', `media-${process.env.TEST_PARALLEL_INDEX ?? 0}`);

test.beforeAll(() => {
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('tsx/cli'), 'tools/winning-saves.ts', SAVES], { stdio: 'inherit' });
});

const ease = (t: number) => t * t * (3 - 2 * t);

class Recorder {
  private n = 0;
  private at = { x: 720, y: 530 };
  private readonly dir: string;
  constructor(private readonly page: Page, name: string) {
    this.dir = join(FRAMES, name);
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(this.dir, { recursive: true });
  }
  /** Freezes the page clock and shows the pointer. */
  async start({ pointer = true } = {}) {
    await this.page.clock.pauseAt(await this.page.evaluate(() => Date.now() + 10_000));
    if (!pointer) return;
    await this.page.evaluate(() => {
      const el = document.createElement('div');
      el.id = 'media-pointer';
      el.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;width:24px;height:24px';
      el.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 2l15 11.5-6.8.9L8.6 21z" fill="#fff" stroke="#14171f" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      document.body.appendChild(el);
    });
    await this.pointTo(this.at.x, this.at.y);
  }
  private async pointTo(x: number, y: number) {
    this.at = { x, y };
    await this.page.mouse.move(x, y);
    await this.page.evaluate((p) => {
      const el = document.getElementById('media-pointer');
      if (el) el.style.transform = `translate(${p.x - 4}px, ${p.y - 2}px)`;
    }, this.at);
  }
  async frame() {
    await this.page.clock.runFor(Math.round(1000 / FPS));
    await this.page.screenshot({ path: join(this.dir, `${String(this.n++).padStart(4, '0')}.png`) });
  }
  async hold(seconds: number) {
    for (let i = 0; i < Math.round(seconds * FPS); i++) await this.frame();
  }
  async moveTo(target: Locator, seconds = 0.5) {
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    const from = { ...this.at };
    const to = { x: box.x + Math.min(box.width / 2, 90), y: box.y + box.height / 2 };
    const steps = Math.max(1, Math.round(seconds * FPS));
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps);
      await this.pointTo(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
      await this.frame();
    }
  }
  async click(target: Locator, hold = 0.6) {
    await this.moveTo(target);
    await this.page.mouse.down();
    await this.page.mouse.up();
    await this.hold(hold);
  }
}

const fullMotion = { reducedMotion: 'no-preference' } as const;

async function importWin(page: Page, scenarioId: string) {
  await page.goto('./#/settings');
  await page.locator('input[type="file"]').setInputFiles(join(SAVES, `${scenarioId}.json`));
  await expect(page).toHaveURL(/#\/play$/);
  await waitForScene(page);
}

test('hero: a finished Clean Air city', async ({ page }) => {
  await page.emulateMedia(fullMotion);
  await page.clock.install();
  await importWin(page, 'clean-air');
  await page.waitForTimeout(7000); // the "Game imported" message leaves
  const rec = new Recorder(page, 'hero');
  await rec.start({ pointer: false });
  // One slow left-and-right drag that ends where it began, so the GIF loops.
  const x0 = 720;
  await page.mouse.move(x0, 470);
  await page.mouse.down();
  const frames = 7 * FPS;
  const at = (i: number) => x0 + 150 * Math.sin((i / frames) * 2 * Math.PI);
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(at(i - 6), 470);
    await page.clock.runFor(83);
  }
  for (let i = 0; i < frames; i++) {
    await page.mouse.move(at(i), 470);
    await rec.frame();
  }
  await page.mouse.up();
});

test('build: place an urban park and end the turn', async ({ page }) => {
  await page.emulateMedia(fullMotion);
  await page.clock.install();
  await startScenario(page, /^Start Clean Air/);
  await page.waitForTimeout(1500);
  const rec = new Recorder(page, 'build');
  await rec.start();
  await rec.hold(0.5);
  await rec.click(page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Build' }));
  const menu = page.getByRole('region', { name: 'Build' });
  await rec.click(menu.getByRole('tab', { name: 'Green' }), 0.4);
  await rec.click(menu.getByRole('button', { name: /^Urban park/ }), 0.5);
  const card = page.getByRole('region', { name: 'Placing Urban park' });
  const select = card.getByRole('combobox', { name: 'Go to a build site' });
  const build = card.getByRole('button', { name: /^Build · / });
  await rec.moveTo(select);
  for (const option of (await select.locator('option').allTextContents()).slice(1)) {
    await select.selectOption({ label: option });
    await page.clock.runFor(100);
    if (await build.isEnabled()) break;
  }
  await expect(build).toBeEnabled();
  await rec.hold(1.8);
  await rec.click(build, 1.4);
  await rec.click(card.getByRole('button', { name: 'Done' }), 0.8);
  await rec.click(page.getByRole('button', { name: 'End turn' }).first(), 2.4);
});

test('workshop: assemble and explode a bus station', async ({ page }) => {
  await page.emulateMedia(fullMotion);
  await page.clock.install();
  await startScenario(page, /^Start Gridlock/);
  await page.getByRole('link', { name: /Workshop/ }).first().click();
  await page.getByRole('listitem').filter({ hasText: 'Bus station base' }).getByRole('button', { name: 'Design from this base' }).click();
  await page.waitForTimeout(1500);
  const parts = page.getByRole('region', { name: 'Components' });
  const rec = new Recorder(page, 'workshop');
  await rec.start();
  await rec.hold(0.4);
  for (const name of ['Add Low-carbon brick', 'Add Cool reflective roof', 'Add Solar panels', 'Add Accessibility ramp', 'Add Shade trees']) {
    await rec.click(parts.getByRole('button', { name }), 0.6);
  }
  await expect(page.getByText('Complete: this design can be built.')).toBeVisible();
  await rec.click(page.getByRole('button', { name: 'Exploded view' }), 1.8);
  await page.screenshot({ path: join(STILLS, 'workshop.png') });
  await rec.click(page.getByRole('button', { name: 'Assemble' }), 1.4);
});

test('overlays: flood, build areas and transport in Lakshmi Chowk', async ({ page }) => {
  await page.emulateMedia(fullMotion);
  await page.clock.install();
  await importWin(page, 'floodproof');
  await page.waitForTimeout(7000);
  const bar = page.getByRole('radiogroup', { name: 'Analysis overlay' });
  const rec = new Recorder(page, 'overlays');
  await rec.start();
  for (const name of ['Flood', 'Coverage', 'Build areas', 'Transport']) await rec.click(bar.getByRole('radio', { name }), 1.7);
});

test('still: impact dashboard of a won game', async ({ page }) => {
  await importWin(page, 'clean-air');
  await page.getByRole('button', { name: 'End turn' }).first().click();
  await page.getByRole('dialog', { name: 'Challenge complete' }).getByRole('link', { name: 'View the report' }).click();
  await page.getByRole('link', { name: 'Impact' }).click();
  await expect(page.getByRole('heading', { name: 'Impact dashboard' })).toBeVisible();
  await page.waitForTimeout(8000); // messages leave
  await page.screenshot({ path: join(STILLS, 'impact.png') });
});
