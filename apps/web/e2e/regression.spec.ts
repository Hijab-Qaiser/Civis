/**
 * F8: a whole game in every region: start, build, lose the tab without saving, continue, then win
 * the challenge and read the report. The winning positions come from the engine's scripted player
 * (tools/winning-saves.ts) and are opened through the real Import button.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { buildAtSite, gameState, shot, startScenario, waitForScene } from './helpers.ts';

const SAVES = join('test-results', 'winning-saves');
test.beforeAll(() => {
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('tsx/cli'), 'tools/winning-saves.ts', SAVES], { stdio: 'inherit' });
});

const GAMES = [
  { scenarioId: 'clean-air', name: 'Clean Air', regionId: 'gulberg-liberty' },
  { scenarioId: 'floodproof', name: 'Floodproof', regionId: 'lakshmi-chowk' },
  { scenarioId: 'gridlock', name: 'Gridlock', regionId: 'kalma-chowk' },
] as const;

for (const game of GAMES) {
  test(`${game.name}: autosave survives a reload at every step, and the challenge can be won`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const reloadAndContinue = async () => {
      await page.reload();
      await page.getByRole('button', { name: new RegExp(`^Continue ${game.name}`) }).click();
      await waitForScene(page);
    };

    await startScenario(page, new RegExp(`^Start ${game.name}`));
    expect(await gameState(page)).toMatchObject({ regionId: game.regionId, turn: 0 });
    // A new game with nothing done yet, never saved by hand.
    await reloadAndContinue();
    expect(await gameState(page)).toMatchObject({ scenarioId: game.scenarioId, turn: 0 });

    // Construction in the middle of a turn.
    await buildAtSite(page, 'Green', 'Pocket park');
    await expect.poll(async () => (await gameState(page)).infrastructure.length).toBe(1);
    const built = await gameState(page);
    await reloadAndContinue();
    expect(await gameState(page)).toEqual(built);
    await page.waitForTimeout(500);
    await shot(page, `20-${game.scenarioId}-city`);

    // Win from the last turn of a scripted game.
    await page.goto('./#/settings');
    await page.locator('input[type="file"]').setInputFiles(join(SAVES, `${game.scenarioId}.json`));
    await expect(page).toHaveURL(/#\/play$/);
    await waitForScene(page);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => window.__civis!.scene!.renderInfo());
    console.log(`[render] ${game.name}, finished city: ${info.calls} draw calls, ${info.triangles} triangles`);
    expect(info.calls).toBeLessThanOrEqual(150);
    expect(info.triangles).toBeLessThanOrEqual(300_000);
    await shot(page, `21-${game.scenarioId}-finished-city`);
    await page.getByRole('button', { name: 'End turn' }).first().click();
    const won = page.getByRole('dialog', { name: 'Challenge complete' });
    await expect(won).toBeVisible();
    await won.getByRole('link', { name: 'View the report' }).click();
    await expect(page.getByRole('img', { name: /City score \d+ out of 100/ })).toBeVisible();
    // The finished city and the same view without what was built are two different pictures.
    await expect(page.getByRole('slider', { name: 'Compare before and after' })).toBeVisible();
    const [after, before] = await page.locator('main figure img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src));
    expect(before).toMatch(/^data:image\/jpeg/);
    expect(before).not.toBe(after);
    await expect(page.getByRole('img', { name: /^Your report card/ })).toBeVisible();
    await shot(page, `22-${game.scenarioId}-report`);

    // The city from before the import was set aside, not overwritten.
    await page.goto('./#/settings');
    await page.getByRole('button', { name: new RegExp(`^Continue ${game.name}.*previous city`) }).click();
    await expect(page).toHaveURL(/#\/play$/);
    expect(await gameState(page)).toEqual(built);
    expect(errors).toEqual([]);
  });
}
