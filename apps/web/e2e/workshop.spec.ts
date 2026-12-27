/**
 * F4: the Infrastructure Workshop through the real interface: design, assemble (buttons and
 * drag-and-drop), exploded view, save, and place the saved design in the city. Plus the
 * simulator and Workshop on a phone-sized screen.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import './civis-window.ts';

interface Blueprint {
  id: string;
  name: string;
  baseId: string;
  version: number;
  components: { componentId: string; count: number }[];
}
interface State {
  regionId: string;
  budget: { balance: number; unlimited: boolean; spentConstruction: number };
  blueprints: Blueprint[];
  infrastructure: { id: string; definitionId: string; origin: string; blueprint: { blueprintId: string; version: number } | null }[];
}

const state = (page: Page) => page.evaluate(() => window.__civis!.state() as unknown) as Promise<State>;

async function waitForScene(page: Page) {
  await page.waitForFunction(() => {
    const s = window.__civis?.scene;
    return !!s && s.renderInfo().calls > 0;
  });
}

async function startSandbox(page: Page, regionLabel: string) {
  await page.goto('./#/scenarios');
  await page.getByRole('radiogroup', { name: 'Sandbox region' }).getByRole('radio', { name: regionLabel }).click();
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await expect(page).toHaveURL(/#\/play$/);
  await waitForScene(page);
}

/** Uses the placement card's build-site picker until the engine accepts the item. */
async function placeAtFirstSite(card: Locator) {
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
      // Not accepted at this site; try the next one.
    }
  }
  throw new Error('No build site accepted the item');
}

test('design a bus station, explode it, save it and build it in the city', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startSandbox(page, 'Kalma Chowk');

  await page.getByRole('link', { name: /Workshop/ }).first().click();
  await expect(page).toHaveURL(/#\/workshop$/);
  await page.getByRole('button', { name: 'Design a bus station' }).click();

  const parts = page.getByRole('region', { name: 'Components' });
  const category = (name: string) => parts.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
  const issues = page.getByRole('list', { name: 'Design issues' });
  await expect(issues).toContainText('needs a material component');
  await expect(page.getByRole('button', { name: 'Place in city' })).toBeDisabled();

  // Assemble with buttons; single-choice categories switch rather than stack.
  await parts.getByRole('button', { name: 'Add Standard reinforced concrete' }).click();
  await parts.getByRole('button', { name: 'Switch to Low-carbon brick' }).click();
  await category('Roof');
  await parts.getByRole('button', { name: 'Add Cool reflective roof' }).click();
  await category('Energy');
  await parts.getByRole('button', { name: 'Add Solar panels' }).click();
  await category('Access');
  await parts.getByRole('button', { name: 'Add Accessibility ramp' }).click();
  await expect(page.getByRole('region', { name: 'Design statistics' }).getByText('Ready to build')).toBeVisible();

  // Drag a component from the palette onto the 3D stage.
  const stage = page.getByRole('img', { name: /3D model/ });
  await category('Extras');
  await parts.getByText('Shade trees', { exact: true }).dragTo(stage);
  await expect(parts.getByRole('button', { name: 'Remove Shade trees' })).toBeVisible();

  // An incompatible component is refused with the engine's reason (green roof vs solar panels).
  await category('Roof');
  await expect(parts.getByText('Green roof', { exact: true })).toBeVisible();
  await expect(parts.getByRole('button', { name: 'Switch to Green roof' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Exploded view' }).click();
  await expect(page.getByRole('button', { name: 'Assemble' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(900);
  await page.screenshot({ path: testInfo.outputPath('f4-workshop-exploded.png') });
  await page.getByRole('button', { name: 'Assemble' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: testInfo.outputPath('f4-workshop-assembled.png') });

  const name = page.getByRole('textbox', { name: 'Design name' });
  await name.fill('Kalma solar bus stop');
  await page.getByRole('button', { name: 'Save design' }).click();
  await expect.poll(async () => (await state(page)).blueprints.length).toBe(1);
  const saved = (await state(page)).blueprints[0]!;
  expect(saved.name).toBe('Kalma solar bus stop');
  expect(saved.baseId).toBe('base-bus-station');
  expect(saved.components.map((c) => c.componentId).sort()).toEqual(['access-ramp', 'amenity-shade-trees', 'energy-solar', 'mat-low-carbon-brick', 'roof-cool']);

  // Edit and save again: the version increases.
  await category('Energy');
  await parts.getByRole('button', { name: 'Add LED lighting and controls' }).click();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Save design' }).click();
  await expect.poll(async () => (await state(page)).blueprints[0]!.version).toBe(2);

  // Place it in the city.
  const spentBefore = (await state(page)).budget.spentConstruction;
  await page.getByRole('button', { name: 'Place in city' }).click();
  await expect(page).toHaveURL(/#\/play$/);
  const card = page.getByRole('region', { name: 'Placing Kalma solar bus stop' });
  await expect(card).toBeVisible();
  await placeAtFirstSite(card);
  await expect.poll(async () => (await state(page)).infrastructure.length).toBe(1);
  const after = await state(page);
  expect(after.infrastructure[0]!.origin).toBe('blueprint');
  expect(after.infrastructure[0]!.blueprint).toMatchObject({ blueprintId: saved.id, version: 2 });
  // Charged at the design's engine cost (the sandbox budget itself is unlimited and never reduced).
  expect(after.budget.spentConstruction).toBeGreaterThan(spentBefore);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.screenshot({ path: testInfo.outputPath('f4-blueprint-built.png') });

  // The design is listed in the Build menu's Designs tab too.
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Build', exact: true }).click();
  await page.getByRole('region', { name: 'Build' }).getByRole('tab', { name: 'Designs' }).click();
  await expect(page.getByRole('region', { name: 'Build' })).toContainText('Kalma solar bus stop');

  // Duplicate and delete from the Workshop.
  // The Workshop reopens the design last edited; "All designs" returns to the list.
  await page.getByRole('link', { name: /Workshop/ }).first().click();
  await expect(page.getByRole('textbox', { name: 'Design name' })).toHaveValue('Kalma solar bus stop');
  await page.getByRole('button', { name: 'All designs' }).click();
  await page.getByRole('button', { name: /Kalma solar bus stop/ }).click();
  await page.getByRole('button', { name: 'Duplicate this design' }).click();
  await expect.poll(async () => (await state(page)).blueprints.length).toBe(2);
  await page.getByRole('button', { name: 'Delete this design' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect.poll(async () => (await state(page)).blueprints.length).toBe(1);
  // What was built from it is unaffected.
  expect((await state(page)).infrastructure).toHaveLength(1);

  expect(errors).toEqual([]);
});

test.describe('phone-sized screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('build from the dock and design in the Workshop', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await startSandbox(page, 'Gulberg');
    const dock = page.getByRole('navigation', { name: 'Game controls' });
    await expect(dock).toBeVisible();
    // One End turn (in the dock), and the Workshop is reachable from the top bar.
    await expect(page.getByRole('button', { name: /End turn/ })).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath('f4-mobile-map.png') });

    await dock.getByRole('button', { name: 'Build' }).click();
    const menu = page.getByRole('region', { name: 'Build' });
    await menu.getByRole('tab', { name: 'Green' }).click();
    await menu.getByRole('button', { name: /^Pocket park/ }).click();
    const card = page.getByRole('region', { name: 'Placing Pocket park' });
    await expect(card).toBeVisible();
    await placeAtFirstSite(card);
    await expect.poll(async () => (await state(page)).infrastructure.length).toBe(1);
    await page.screenshot({ path: testInfo.outputPath('f4-mobile-placed.png') });
    await card.getByRole('button', { name: 'Done' }).click();

    await page.getByRole('link', { name: 'Infrastructure Workshop' }).click();
    await expect(page).toHaveURL(/#\/workshop$/);
    await page.getByRole('button', { name: 'Design a park pavilion' }).click();
    const parts = page.getByRole('region', { name: 'Components' });
    await parts.getByRole('button', { name: 'Add Engineered timber' }).click();
    await parts.getByRole('tab', { name: /^Extras/ }).click();
    await parts.getByRole('button', { name: 'Add Shade trees' }).click();
    await page.getByRole('button', { name: /^Stats/ }).click();
    await expect(page.getByRole('region', { name: 'Design statistics' })).toBeVisible();
    await page.waitForTimeout(900);
    await page.screenshot({ path: testInfo.outputPath('f4-mobile-workshop.png') });

    // Nothing overflows the screen horizontally.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
});
