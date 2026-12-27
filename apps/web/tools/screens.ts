/**
 * Photographs every major screen at desktop and phone size and counts the words a player sees.
 *
 *   npx tsx tools/screens.ts <base-url> <output folder> <folder with winning-saves>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const [url = 'http://localhost:4332/', out = 'test-results/screens', saves = 'test-results/winning-saves'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });

/** Words in text that is actually painted (not screen-reader text, closed details or hidden panels). */
const countWords = (page: Page) =>
  page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let words = 0;
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const el = n.parentElement;
      if (!el || !n.textContent?.trim() || el.closest('script,style,noscript,option')) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1.5 || r.height <= 1.5 || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      words += n.textContent.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    }
    return words;
  });

const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const words: Record<string, number> = {};
const errors: string[] = [];

async function run(size: 'desktop' | 'phone') {
  const phone = size === 'phone';
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 2 : 1, hasTouch: phone, isMobile: phone, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    if (!localStorage.getItem('civis.settings')) localStorage.setItem('civis.settings', JSON.stringify({ state: { tutorialCompleted: true, graphicsQuality: 'high' }, version: 1 }));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
  const shot = async (name: string, fullPage = false) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${size}-${name}.png`), fullPage });
    words[`${size}-${name}`] = await countWords(page);
  };
  const go = async (route: string) => {
    await page.goto(`${url}#${route}`);
    await page.waitForTimeout(500);
  };
  const press = async (name: string | RegExp) => page.getByRole('button', { name }).locator('visible=true').first().click();

  await go('/');
  await page.locator('canvas').first().waitFor();
  await page.waitForTimeout(2500);
  await shot('01-landing');
  // Scroll through so that content shown on scroll is present in the full-page picture.
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(1200);
  await shot('02-landing-end');
  await go('/scenarios');
  await page.waitForTimeout(2500);
  await shot('03-scenarios', true);
  await go('/settings');
  await shot('10-settings', true);
  await page.locator('input[type="file"]').setInputFiles(join(saves, 'clean-air.json'));
  await page.waitForURL(/#\/play$/);
  await page.locator('canvas').waitFor();
  await page.waitForTimeout(2500);
  await shot('04-city');
  await press('Build');
  await shot('05-build');
  await page.getByRole('tab', { name: 'Green' }).click();
  await press(/^Pocket park/);
  await page.waitForTimeout(500);
  await shot('06-placing');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await press('Goals');
  await shot('07-goals');
  await go('/workshop');
  await page.waitForTimeout(800);
  await shot('08a-workshop-start');
  const base = page.getByRole('button', { name: /Bus station/i }).first();
  if (await base.isVisible().catch(() => false)) await base.click();
  await page.waitForTimeout(1800);
  await shot('08-workshop');
  await go('/play');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'End turn' }).locator('visible=true').first().click();
  await shot('09-turn-summary');
  await page.getByRole('dialog').getByRole('link').last().click();
  await page.waitForTimeout(1200);
  await shot('11-report', true);
  await go('/impact');
  await shot('12-impact', true);
  await context.close();
}
await Promise.all([run('desktop'), run('phone')]);
writeFileSync(join(out, 'words.json'), JSON.stringify(words, null, 2));
console.log(words, errors);
await browser.close();
