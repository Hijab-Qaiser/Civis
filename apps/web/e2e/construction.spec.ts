/**
 * F3: construction, turns, objectives and undo through the real interface, in all three regions.
 * Engine state is only read (via the test handle) to confirm what the interface did.
 */
import { expect, test, type Page } from '@playwright/test';
import './civis-window.ts';

interface Item {
  id: string;
  name: string;
  definitionId: string;
  upgrades: string[];
  builtTurn: number;
  placement: { mode: string; position: { x: number; z: number } | null; rotationDeg: number; targetFeatureId: string | null };
}
interface State {
  turn: number;
  status: string;
  regionId: string;
  budget: { balance: number };
  infrastructure: Item[];
}

const state = (page: Page) => page.evaluate(() => window.__civis!.state() as unknown) as Promise<State>;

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

async function startSandbox(page: Page, regionLabel: string) {
  await page.goto('./#/scenarios');
  await page.getByRole('radiogroup', { name: 'Sandbox region' }).getByRole('radio', { name: regionLabel }).click();
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await expect(page).toHaveURL(/#\/play$/);
  await waitForScene(page);
}

/** Opens Build, picks an item and places it at the first build site that the engine accepts. */
async function buildAtSite(page: Page, category: string, item: string) {
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Build' }).click();
  const menu = page.getByRole('region', { name: 'Build' });
  await menu.getByRole('tab', { name: category }).click();
  await menu.getByRole('button', { name: new RegExp(`^${item}`) }).click();
  const card = page.getByRole('region', { name: `Placing ${item}` });
  await expect(card).toBeVisible();
  const select = card.getByRole('combobox', { name: 'Go to a build site' });
  const options = await select.locator('option').allTextContents();
  for (const option of options.slice(1)) {
    await select.selectOption({ label: option });
    const build = card.getByRole('button', { name: /^Build · / });
    try {
      await expect(build).toBeEnabled({ timeout: 1500 });
      await build.click();
      return option;
    } catch {
      // That site does not fit this item (the card lists the engine's reasons); try the next.
    }
  }
  throw new Error(`No build site accepted ${item}`);
}

test('build, preview, undo and redo, inspect, upgrade, move and remove a park; end a turn', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startScenario(page, /^Start Gridlock/);
  const before = await state(page);
  expect(before.infrastructure).toHaveLength(0);

  await buildAtSite(page, 'Green', 'Pocket park');
  await expect.poll(async () => (await state(page)).infrastructure.length).toBe(1);
  const afterBuild = await state(page);
  expect(afterBuild.budget.balance).toBeLessThan(before.budget.balance);
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('f3-placed.png') });

  // Undo and redo with the on-screen buttons.
  await page.keyboard.press('Escape');
  const history = page.getByRole('navigation', { name: 'Panels' }).getByRole('group', { name: 'History' });
  await history.getByRole('button', { name: /^Undo/ }).click();
  await expect.poll(async () => (await state(page)).infrastructure.length).toBe(0);
  await history.getByRole('button', { name: /^Redo/ }).click();
  await expect.poll(async () => (await state(page)).infrastructure.length).toBe(1);

  // Click the park on the map to inspect it.
  const park = (await state(page)).infrastructure[0]!;
  const pos = await page.evaluate((p) => window.__civis!.scene!.worldToScreen(p.x, p.z, 0.4), park.placement.position!);
  expect(pos).not.toBeNull();
  await page.locator('canvas').click({ position: { x: pos!.x, y: pos!.y } });
  const inspector = page.getByRole('region', { name: 'Selected infrastructure' });
  await expect(inspector.getByRole('heading', { name: 'Pocket park' })).toBeVisible();
  await expect(inspector.getByText(/Effectiveness/)).toBeVisible();

  // Upgrade.
  await inspector.getByRole('button', { name: /PC$/ }).first().click();
  await expect.poll(async () => (await state(page)).infrastructure[0]!.upgrades.length).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('f3-inspect.png') });

  // Rotate (free in the build turn).
  const balance = (await state(page)).budget.balance;
  await inspector.getByRole('button', { name: '15°' }).last().click();
  await expect.poll(async () => (await state(page)).infrastructure[0]!.placement.rotationDeg).toBe(15);
  expect((await state(page)).budget.balance).toBe(balance);

  // Move with the keyboard: start Move, nudge, Enter.
  await inspector.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Placing Pocket park' })).toBeVisible();
  await page.getByRole('region', { name: /^3D map of/ }).focus();
  // Start the move cursor where the park is, then nudge it 5 m and confirm.
  await page.getByRole('region', { name: 'Placing Pocket park' }).getByRole('combobox', { name: 'Go to a build site' }).selectOption({ index: 1 });
  await page.getByRole('region', { name: /^3D map of/ }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect.poll(async () => {
    const p = (await state(page)).infrastructure[0]!.placement.position!;
    return Math.hypot(p.x - park.placement.position!.x, p.z - park.placement.position!.z) > 0.1;
  }).toBe(true);

  // Remove: built this turn, so the full investment comes back.
  const pos2 = (await state(page)).infrastructure[0]!.placement.position!;
  await page.waitForTimeout(400);
  const s2 = await page.evaluate((p) => window.__civis!.scene!.worldToScreen(p.x, p.z, 0.4), pos2);
  await page.locator('canvas').click({ position: { x: s2!.x, y: s2!.y } });
  await inspector.getByRole('button', { name: 'Remove' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove Pocket park?' });
  await expect(dialog.getByText(/full .* invested is refunded/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect.poll(async () => (await state(page)).infrastructure.length).toBe(0);
  expect((await state(page)).budget.balance).toBe(before.budget.balance);

  // End the turn: income arrives and the summary appears.
  await page.getByRole('button', { name: 'End turn' }).first().click();
  const summary = page.getByRole('dialog', { name: 'Turn 1 complete' });
  await expect(summary).toBeVisible();
  await expect(summary.getByText('Income', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('f3-turn.png') });
  await summary.getByRole('button', { name: 'Continue' }).click();
  expect((await state(page)).turn).toBe(1);

  // Objectives panel shows engine progress.
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Goals' }).click();
  await expect(page.getByRole('region', { name: 'Objectives' }).getByText('Required').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a road retrofit chosen from the map features list (keyboard path)', async ({ page }) => {
  await startScenario(page, /^Start Gridlock/);
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Build' }).click();
  const menu = page.getByRole('region', { name: 'Build' });
  await menu.getByRole('tab', { name: 'Transport' }).click();
  await menu.getByRole('button', { name: /^Bus priority lane/ }).click();
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Map features' }).click();
  const list = page.getByRole('region', { name: 'Map features' });
  await list.getByRole('textbox', { name: 'Search map features' }).fill('Ferozepur');
  await list.getByRole('button').first().click();
  const card = page.getByRole('region', { name: 'Placing Bus priority lane' });
  const build = card.getByRole('button', { name: /^Build · / });
  // Priced by the road's mapped length.
  await expect(card.getByText(/^\d[\d,]* m$/)).toBeVisible();
  await build.click();
  await expect.poll(async () => (await state(page)).infrastructure.filter((i) => i.placement.mode === 'road-retrofit').length).toBe(1);
});

for (const region of [
  { id: 'kalma-chowk', label: 'Kalma Chowk' },
  { id: 'gulberg-liberty', label: 'Gulberg – Liberty Market' },
  { id: 'lakshmi-chowk', label: 'Lakshmi Chowk' },
]) {
  test(`sandbox in ${region.label}: renders within budget and accepts a build`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await startSandbox(page, region.label);
    expect((await state(page)).regionId).toBe(region.id);
    await page.waitForTimeout(600);
    const info = await page.evaluate(() => window.__civis!.scene!.renderInfo());
    console.log(`[render] ${region.label}: ${info.calls} draw calls, ${info.triangles} triangles`);
    expect(info.calls).toBeLessThanOrEqual(150);
    expect(info.triangles).toBeLessThanOrEqual(300_000);
    await page.screenshot({ path: testInfo.outputPath(`f3-${region.id}-overview.png`) });
    await buildAtSite(page, 'Public', 'Public amenity kiosk');
    await expect.poll(async () => (await state(page)).infrastructure.length).toBe(1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.screenshot({ path: testInfo.outputPath(`f3-${region.id}.png`) });
    expect(errors).toEqual([]);
  });
}
