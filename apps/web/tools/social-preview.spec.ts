/** Renders public/social-preview.png from the live landing page (see playwright.social.config.ts). */
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('social preview image', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('canvas').first()).toBeVisible();
  // Let the region load and the canvas fade in.
  await page.waitForTimeout(4000);
  await page.addStyleTag({
    content: `
      main > header, main > section:not(:first-of-type), main > footer, main > section:first-of-type .rise-in-3,
      [role="radiogroup"][aria-label="Region shown in the preview"], button[aria-label*="rotating view"] { display: none !important; }
      main > section:first-of-type { min-height: 630px !important; padding-top: 0 !important; padding-bottom: 0 !important; align-items: center !important; }
      .social-foot { position: fixed; left: 56px; bottom: 28px; font: 500 13px 'Inter Variable', system-ui, sans-serif; color: #9198ab; }
    `,
  });
  await page.evaluate(() => {
    const foot = document.createElement('div');
    foot.className = 'social-foot';
    foot.textContent = 'Educational simulator · Map data © OpenStreetMap contributors · Designed and developed by Hijab Qaiser';
    document.body.appendChild(foot);
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(process.cwd(), 'public', 'social-preview.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
});
