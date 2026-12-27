/** The shipped files on a plain static host: sub-path, no fallback rule, a host-set CSP. */
import { expect, test } from '@playwright/test';

test('the production build plays, saves and reloads from a sub-path under a host CSP', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  page.on('request', (r) => !/^(http:\/\/localhost:4320\/some\/folder\/|data:|blob:)/.test(r.url()) && problems.push(`outside request: ${r.url()}`));

  await page.goto('./');
  await expect(page.locator('canvas').first()).toBeVisible();
  // The test handle must not ship.
  expect(await page.evaluate(() => '__civis' in window)).toBe(false);

  await page.getByRole('link', { name: 'Play Civis' }).first().click();
  await page.getByRole('button', { name: /^Start Floodproof/ }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Skip tour' }).click();
  await page.getByRole('button', { name: 'End turn' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();

  // Every screen opens directly from its own address, without a server rule.
  await page.reload();
  await page.getByRole('button', { name: /^Continue Floodproof/ }).click();
  await expect(page.locator('canvas')).toBeVisible();
  for (const route of ['workshop', 'impact', 'report', 'settings']) {
    await page.goto(`./#/${route}`);
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.getByText('No city in progress')).toHaveCount(0);
  }
  expect(problems).toEqual([]);
});

test('map data ships with its licence and nothing extra', async ({ request }) => {
  const manifest = await request.get('./data/lahore/manifest.json');
  expect(manifest.ok()).toBe(true);
  for (const r of ((await manifest.json()) as { regions: { file: string }[] }).regions) expect((await request.get(`./data/lahore/${r.file}`)).ok()).toBe(true);
  expect(await (await request.get('./data/lahore/LICENSE.md')).text()).toContain('Open Database License');
  expect((await request.get('./data/lahore/samples/kalma-chowk.render-sample.json')).status()).toBe(404);
});
