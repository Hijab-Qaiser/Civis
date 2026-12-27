/**
 * F8: automated WCAG 2.2 A and AA checks (axe) on every screen, at desktop and phone size. Axe finds
 * only part of what the criteria ask for; docs/testing.md lists what was checked by hand.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { startScenario } from './helpers.ts';

async function audit(page: Page, screen: string, within?: string) {
  await page.waitForTimeout(400);
  const axe = new AxeBuilder({ page });
  if (within) axe.include(within);
  const r = await axe.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const found = r.violations.flatMap((v) => v.nodes.map((n) => `${screen} · ${v.id}: ${n.target.join(' ')} · ${(n.any[0] ?? n.all[0] ?? n.none[0])?.message ?? v.help}`));
  expect.soft(found, screen).toEqual([]);
}

for (const [size, options] of [
  ['desktop', {}],
  ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
] as const) {
  test.describe(size, () => {
    test.use(options);

    test(`${size}: pages outside the city`, async ({ page }) => {
      await page.goto('./');
      await expect(page.getByRole('link', { name: 'Play Civis' })).toBeVisible();
      await audit(page, 'home');
      await page.goto('./#/scenarios');
      await expect(page.getByRole('button', { name: /^Start Gridlock/ })).toBeEnabled();
      await audit(page, 'scenarios');
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      await audit(page, 'scenarios, expanded');
      await page.goto('./#/play');
      await expect(page.getByRole('heading', { name: 'No city in progress' })).toBeVisible();
      await audit(page, 'no game');
    });

    test(`${size}: the city and its panels`, async ({ page }) => {
      await startScenario(page, /^Start Floodproof/);
      await audit(page, 'city');
      await page.getByRole('radiogroup', { name: 'Analysis overlay' }).getByRole('radio', { name: 'Flood' }).click();
      await audit(page, 'flood overlay');
      const panels = page.getByRole('navigation', { name: size === 'desktop' ? 'Panels' : 'Game controls' });
      for (const panel of ['Build', 'Goals']) {
        await panels.getByRole('button', { name: panel }).first().click();
        await audit(page, panel);
      }
      await page.getByRole('button', { name: 'Game menu' }).first().click();
      // Only the menu: it lies over the bar behind it until it closes.
      await audit(page, 'game menu', '[aria-label="Game menu"] + .panel');
    });

    test(`${size}: the turn summary and the screens about the current game`, async ({ page }) => {
      await startScenario(page, /^Start Floodproof/);
      await page.getByRole('button', { name: 'End turn' }).first().click();
      await audit(page, 'turn summary');
      await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
      await page.goto('./#/workshop');
      await page.getByRole('button', { name: 'Design a bus station' }).click();
      await audit(page, 'workshop editor');
      for (const route of ['workshop', 'impact', 'report', 'settings']) {
        await page.goto(`./#/${route}`);
        await expect(page.locator('main h1').first()).toBeVisible();
        await audit(page, route);
        // The same screen with everything expanded.
        await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
        await audit(page, `${route}, expanded`);
      }
    });
  });
}
