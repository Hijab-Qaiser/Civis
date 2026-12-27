/**
 * F5–F7: analysis overlays, the impact dashboard, saving and resuming, finishing a challenge,
 * the report and its card, the landing page, onboarding and the phone layout.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import './civis-window.ts';

const SHOTS = process.env.CIVIS_SHOTS ?? join('test-results', 'shots');
mkdirSync(SHOTS, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

interface State {
  turn: number;
  status: string;
  scenarioId: string | null;
  difficulty: string;
  infrastructure: unknown[];
}
const state = (page: Page) => page.evaluate(() => window.__civis!.state() as unknown) as Promise<State>;
const calls = (page: Page) => page.evaluate(() => window.__civis!.scene!.renderInfo().calls);

async function waitForScene(page: Page) {
  await page.waitForFunction(() => {
    const s = window.__civis?.scene;
    return !!s && s.renderInfo().calls > 0;
  });
}

async function startScenario(page: Page, name: RegExp) {
  await page.goto('./#/scenarios');
  await page.getByRole('button', { name }).click();
  await expect(page).toHaveURL(/#\/play$/);
  await waitForScene(page);
}

test('landing: the live city follows the scroll through each challenge, to the Workshop and credits', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Reimagine Lahore.' })).toBeVisible();
  await expect(page.getByText('Small decisions. Better cities.').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Play Civis' }).first()).toBeVisible();
  const site = page.getByRole('navigation', { name: 'Site' });
  for (const name of ['Challenges', 'How to Play', 'Settings']) await expect(site.getByText(name)).toBeVisible();
  const regions = page.getByRole('radiogroup', { name: 'Neighbourhood on show' });
  await expect(regions.getByRole('radio')).toHaveCount(3);
  await expect(regions.getByRole('radio', { checked: true })).toHaveCount(1);
  const stage = page.locator('[data-stage]');
  await expect(stage).toHaveAttribute('data-stage', 'gulberg-liberty');
  await page.waitForTimeout(1500);
  await shot(page, '01-landing-hero');
  // Each chapter brings its own real neighbourhood on stage.
  for (const [headline, regionId] of [
    ['Make Lahore breathe.', 'gulberg-liberty'],
    ['Prepare for the monsoon.', 'lakshmi-chowk'],
    ['Keep Lahore moving.', 'kalma-chowk'],
  ] as const) {
    await page.getByRole('heading', { name: headline }).evaluate((h) => h.closest('section')!.scrollIntoView());
    await expect(stage).toHaveAttribute('data-stage', regionId);
    await expect(page.getByRole('heading', { name: headline })).toBeInViewport();
  }
  await page.waitForTimeout(800);
  await shot(page, '02-landing-chapter');
  await page.getByRole('img', { name: 'A bus station from the Workshop, shown part by part' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { name: 'Design it your way.' })).toBeVisible();
  await expect(page.getByText('Designed and developed by Hijab Qaiser')).toBeVisible();
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' }).first()).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
});

test('scenario selection shows each real neighbourhood, with the details on request', async ({ page }) => {
  await page.goto('./#/scenarios');
  for (const name of ['Clean Air', 'Floodproof', 'Gridlock']) {
    const card = page.getByRole('article', { name });
    const picture = card.getByRole('img', { name: /^3D model of the mapped streets and buildings of .+, Lahore$/ });
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(600);
    await expect(card.getByText('Ground coverage')).toBeHidden();
    await card.getByText('Goals and details').click();
    await expect(card.getByText('Ground coverage')).toBeVisible();
    await expect(card.getByText(/^\d+% mapped$/)).toBeVisible();
  }
  await page.waitForTimeout(500);
  await shot(page, '03-scenario-selection');
});

test('analysis overlays draw from engine data with a legend and text alternative', async ({ page }) => {
  await startScenario(page, /Start Floodproof/);
  const bar = page.getByRole('radiogroup', { name: 'Analysis overlay' });
  const base = await calls(page);
  await bar.getByRole('radio', { name: 'Flood' }).click();
  const legend = page.getByRole('region', { name: 'Flood hotspots legend' });
  await expect(legend).toBeVisible();
  await expect(legend.getByText('Simulated')).toBeVisible();
  await expect(legend.getByRole('list', { name: 'Simulated hotspots' }).getByRole('listitem').first()).toBeVisible();
  await page.waitForTimeout(400);
  expect(await calls(page)).toBeGreaterThan(base);
  await shot(page, '04-overlay-flood');
  for (const [chip, title] of [
    ['Coverage', 'Intervention coverage'],
    ['Build areas', 'Where you can build'],
    ['Transport', 'Transport network'],
  ] as const) {
    await bar.getByRole('radio', { name: chip }).click();
    await expect(page.getByRole('region', { name: `${title} legend` })).toBeVisible();
  }
  await shot(page, '05-overlay-transport');
  await page.getByRole('button', { name: 'Hide the overlay' }).click();
  await expect(bar.getByRole('radio', { checked: true })).toHaveCount(0);
});

test('save, reload and continue from the landing page', async ({ page }) => {
  await startScenario(page, /Start Clean Air/);
  await page.getByRole('button', { name: 'End turn' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Game menu' }).click();
  await page.getByRole('button', { name: 'Save the game' }).click();
  await expect(page.getByText('Game saved in this browser')).toBeVisible();
  const before = await state(page);
  await page.goto('./');
  await page.reload();
  const cont = page.getByRole('button', { name: /^Continue/ });
  await expect(cont).toContainText('Clean Air');
  await cont.click();
  await expect(page).toHaveURL(/#\/play$/);
  await waitForScene(page);
  const after = await state(page);
  expect(after).toMatchObject({ scenarioId: 'clean-air', turn: before.turn });
  // Reloading the city itself offers to continue in place.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No city in progress' })).toBeVisible();
  await page.getByRole('button', { name: /^Continue Clean Air/ }).click();
  await waitForScene(page);
  expect((await state(page)).turn).toBe(before.turn);
});

test('finish a challenge: dashboard, report, records and the downloadable card', async ({ page }) => {
  await page.goto('./#/scenarios');
  const card = page.getByRole('article', { name: 'Gridlock' });
  await card.getByRole('radio', { name: 'Beginner' }).click();
  await card.getByRole('button', { name: /Start Gridlock/ }).click();
  await waitForScene(page);
  for (let i = 0; i < 40; i++) {
    const s = await state(page);
    if (s.status !== 'active') break;
    await page.getByRole('button', { name: 'End turn' }).first().click();
    const dialog = page.getByRole('dialog');
    const done = dialog.getByRole('link', { name: 'View the report' });
    if (await done.isVisible().catch(() => false)) break;
    await dialog.getByRole('button', { name: 'Continue' }).click();
  }
  expect((await state(page)).status).not.toBe('active');
  await shot(page, '06-challenge-ended');
  await page.getByRole('dialog').getByRole('link', { name: 'View the report' }).click();
  await expect(page).toHaveURL(/#\/report$/);
  await expect(page.getByRole('img', { name: /City score \d+ out of 100/ })).toBeVisible();
  // The live city snapshot taken on the way out of the map is used as the report picture.
  await expect(page.locator('main img[alt^="Your city in"]')).toBeVisible();
  await page.waitForTimeout(1300);
  await shot(page, '07-report');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download card' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^civis-gridlock-.+\.png$/);
  const file = join(SHOTS, '08-share-card.png');
  await download.saveAs(file);
  const png = readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);

  await page.getByRole('link', { name: 'Impact' }).click();
  await expect(page.getByRole('heading', { name: 'Impact', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Scores' }).getByRole('figure')).toHaveCount(8);
  await page.waitForTimeout(300);
  await shot(page, '09-impact-dashboard');
  await page.getByRole('button', { name: 'Show table' }).click();
  await expect(page.getByRole('table')).toBeVisible();

  // Progression: the scenario card remembers the best score.
  await page.goto('./#/scenarios');
  const gridlock = page.getByRole('article', { name: 'Gridlock' });
  await gridlock.getByRole('radio', { name: 'Beginner' }).click();
  await expect(gridlock.getByText(/Best score \d+/)).toBeVisible();
});

test.describe('new player', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the quick tour starts once, points at real controls and can be finished', async ({ page }) => {
    await startScenario(page, /Start Clean Air/);
    const tour = page.getByRole('dialog', { name: 'Look around' });
    await expect(tour).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, '10-onboarding');
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('dialog', { name: 'Read the impact' })).toBeVisible();
    await page.getByRole('button', { name: 'Start playing' }).click();
    await expect(page.getByRole('dialog', { name: /Look around|Read the impact/ })).toHaveCount(0);
    // A later game does not start the tour again; the help button replays it.
    await startScenario(page, /Start Gridlock/);
    await expect(page.getByRole('dialog', { name: 'Look around' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Game menu' }).click();
    await page.getByRole('button', { name: 'Quick tour' }).click();
    await expect(page.getByRole('dialog', { name: 'Look around' })).toBeVisible();
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('landing and city work at phone size with a dock, overlays and the game menu', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('link', { name: 'Play Civis' })).toBeVisible();
    await page.waitForTimeout(1200);
    await shot(page, '11-phone-landing');
    await startScenario(page, /Start Floodproof/);
    const dock = page.getByRole('navigation', { name: 'Game controls' });
    await expect(dock).toBeVisible();
    await page.getByRole('radiogroup', { name: 'Analysis overlay' }).getByRole('radio', { name: 'Flood' }).click();
    await expect(page.getByRole('region', { name: 'Flood hotspots legend' })).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, '12-phone-city-overlay');
    await page.getByRole('button', { name: 'Game menu' }).click();
    await expect(page.getByRole('button', { name: 'Save the game' })).toBeVisible();
    await page.getByRole('button', { name: 'Save the game' }).click();
    await expect(page.getByText('Game saved in this browser')).toBeVisible();
    // Touch targets in the dock are at least 44 px.
    for (const b of await dock.getByRole('button').all()) {
      const box = await b.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('link', { name: 'Infrastructure Workshop' })).toBeVisible();
    await page.getByRole('button', { name: 'Game menu' }).click();
    await page.getByRole('link', { name: 'Impact dashboard' }).click();
    await expect(page.getByRole('heading', { name: 'Impact', exact: true })).toBeVisible();
    await shot(page, '13-phone-impact');
  });
});
