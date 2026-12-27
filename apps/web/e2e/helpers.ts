import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import './civis-window.ts';

const SHOTS = process.env.CIVIS_SHOTS ?? join('test-results', 'shots');
mkdirSync(SHOTS, { recursive: true });
export const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

export interface GameView {
  turn: number;
  status: string;
  regionId: string;
  scenarioId: string | null;
  budget: { balance: number };
  infrastructure: { id: string }[];
}
export const gameState = (page: Page) => page.evaluate(() => window.__civis!.state() as unknown) as Promise<GameView>;

export async function waitForScene(page: Page) {
  await page.waitForFunction(() => {
    const s = window.__civis?.scene;
    return !!s && s.renderInfo().calls > 0;
  });
}

export async function startScenario(page: Page, name: RegExp) {
  await page.goto('./#/scenarios');
  await page.getByRole('button', { name }).click();
  await expect(page).toHaveURL(/#\/play$/);
  await waitForScene(page);
}

/** Opens Build, picks an item and builds it at the first site the engine accepts. */
export async function buildAtSite(page: Page, category: string, item: string) {
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: 'Build' }).click();
  const menu = page.getByRole('region', { name: 'Build' });
  await menu.getByRole('tab', { name: category }).click();
  await menu.getByRole('button', { name: new RegExp(`^${item}`) }).click();
  const card = page.getByRole('region', { name: `Placing ${item}` });
  const select = card.getByRole('combobox', { name: 'Go to a build site' });
  for (const option of (await select.locator('option').allTextContents()).slice(1)) {
    await select.selectOption({ label: option });
    const build = card.getByRole('button', { name: /^Build · / });
    try {
      await expect(build).toBeEnabled({ timeout: 1500 });
    } catch {
      continue; // That site does not fit this item; try the next.
    }
    await build.click();
    return;
  }
  throw new Error(`No build site accepted ${item}`);
}
