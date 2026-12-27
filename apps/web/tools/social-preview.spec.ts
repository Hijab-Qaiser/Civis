/** Renders public/social-preview.png from the live landing page (see playwright.social.config.ts). */
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('social preview image', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('[data-stage="gulberg-liberty"]')).toBeAttached();
  await page.addStyleTag({
    content: `
      nav[aria-label="Site"], section[aria-label="Civis"] a, section[aria-label="Civis"] button, [role="radiogroup"],
      button[aria-label="Pause the moving view"], a[href*="openstreetmap.org"] { display: none !important; }
      .social-foot { position: fixed; z-index: 50; left: 48px; bottom: 32px; font: 400 14px 'Instrument Sans Variable', system-ui, sans-serif; color: #bab1a5; }
    `,
  });
  await page.evaluate(() => {
    const foot = document.createElement('div');
    foot.className = 'social-foot';
    foot.textContent = 'Educational simulator · Map data © OpenStreetMap contributors · Designed and developed by Hijab Qaiser';
    document.body.appendChild(foot);
  });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(process.cwd(), 'public', 'social-preview.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
});
