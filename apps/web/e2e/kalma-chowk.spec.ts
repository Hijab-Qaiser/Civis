/**
 * F2: Kalma Chowk end to end. Starts the Gridlock challenge through the real interface, checks
 * the 3D city renders from the mapped data, picks a real building by clicking it and measures the
 * renderer's draw calls and triangles.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import './civis-window.ts';

interface Building {
  id: string;
  name?: string | null;
  buildingType: string;
  height: number;
  heightSource: string;
  polygons: number[][][];
}

const REGION = JSON.parse(readFileSync(fileURLToPath(new URL('../../../data/lahore/regions/kalma-chowk.json', import.meta.url)), 'utf8')) as { buildings: Building[] };

function pointInRing(x: number, z: number, ring: number[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i] as number, zi = ring[i + 1] as number, xj = ring[j] as number, zj = ring[j + 1] as number;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** A point on the roof of each building that lies inside its footprint (and not in a courtyard). */
function roofPoints() {
  return [...REGION.buildings]
    .sort((a, b) => b.height - a.height)
    .flatMap((b) => {
      const poly = b.polygons[0];
      const outer = poly?.[0];
      if (!poly || !outer) return [];
      let x = 0, z = 0;
      for (let i = 0; i < outer.length; i += 2) {
        x += outer[i] as number;
        z += outer[i + 1] as number;
      }
      x /= outer.length / 2;
      z /= outer.length / 2;
      const inside = pointInRing(x, z, outer) && poly.slice(1).every((hole) => !pointInRing(x, z, hole));
      return inside ? [{ id: b.id, x, z, y: b.height }] : [];
    });
}

async function startGridlock(page: Page) {
  await page.goto('./#/scenarios');
  const start = page.getByRole('button', { name: /^Start Gridlock/ });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page).toHaveURL(/#\/play$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Gridlock' })).toBeVisible();
}

async function waitForScene(page: Page) {
  await page.waitForFunction(() => {
    const s = window.__civis?.scene;
    return !!s && s.renderInfo().calls > 0;
  });
}

test('Kalma Chowk renders from mapped data, a building can be inspected and the render budget holds', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await startGridlock(page);
  await expect(page.getByText('Kalma Chowk, Lahore · Standard')).toBeAttached();
  await expect(page.getByRole('link', { name: '© OpenStreetMap contributors' })).toBeVisible();
  await waitForScene(page);
  await page.waitForTimeout(600);

  const info = await page.evaluate(() => window.__civis!.scene!.renderInfo());
  testInfo.annotations.push({ type: 'render', description: `draw calls ${info.calls}, triangles ${info.triangles}, geometries ${info.geometries}` });
  console.log(`[render] Kalma Chowk aerial: ${info.calls} draw calls, ${info.triangles} triangles, ${info.geometries} geometries`);
  expect(info.calls).toBeLessThanOrEqual(150);
  expect(info.triangles).toBeLessThanOrEqual(300_000);
  await page.screenshot({ path: testInfo.outputPath('kalma-aerial.png') });

  // Click the roof of the tallest building that is on screen and clear of the panels.
  const canvas = page.locator('canvas');
  const box = (await canvas.boundingBox())!;
  const target = await page.evaluate(
    ({ points, safe }) => {
      for (const p of points) {
        const s = window.__civis!.scene!.worldToScreen(p.x, p.z, p.y + 0.05);
        if (s && s.x > safe.left && s.x < safe.right && s.y > safe.top && s.y < safe.bottom) return { id: p.id, ...s };
      }
      return null;
    },
    { points: roofPoints(), safe: { left: 420, right: box.width - 420, top: 160, bottom: box.height - 120 } },
  );
  expect(target, 'a building roof is visible in the aerial view').not.toBeNull();
  await canvas.click({ position: { x: target!.x, y: target!.y } });

  await expect.poll(() => page.evaluate(() => window.__civis!.selection())).toEqual({ id: target!.id, kind: 'building' });
  const inspector = page.getByRole('region', { name: 'Selected map feature' });
  await expect(inspector).toBeVisible();
  const b = REGION.buildings.find((x) => x.id === target!.id)!;
  await expect(inspector.getByText(b.heightSource === 'estimated' ? /^Estimated:/ : /^Mapped (height|levels)/)).toBeVisible();
  await expect(inspector.getByRole('link', { name: /View on OpenStreetMap/ })).toHaveAttribute('href', new RegExp(`openstreetmap\\.org/(way|relation)/${b.id.replace(/^osm:[wr]/, '')}$`));
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('kalma-inspect.png') });

  // Street view, measured too.
  await page.getByRole('button', { name: 'Switch to street view' }).click();
  await page.waitForTimeout(1200);
  const street = await page.evaluate(() => window.__civis!.scene!.renderInfo());
  console.log(`[render] Kalma Chowk street: ${street.calls} draw calls, ${street.triangles} triangles`);
  expect(street.calls).toBeLessThanOrEqual(150);
  await page.screenshot({ path: testInfo.outputPath('kalma-street.png') });

  expect(errors).toEqual([]);
});

test('the map features list finds a named place and the keyboard moves the camera', async ({ page }) => {
  await startGridlock(page);
  await waitForScene(page);

  await page.getByRole('button', { name: 'Map features' }).click();
  const list = page.getByRole('region', { name: 'Map features' });
  await list.getByRole('textbox', { name: 'Search map features' }).fill('Century Tower');
  await list.getByRole('button', { name: /Century Tower/ }).click();
  await expect.poll(() => page.evaluate(() => window.__civis!.selection())).toEqual({ id: 'osm:w341012982', kind: 'building' });
  await expect(page.getByRole('region', { name: 'Selected map feature' }).getByRole('heading', { name: 'Century Tower' })).toBeVisible();

  const map = page.getByRole('region', { name: '3D map of Kalma Chowk' });
  await map.focus();
  // A map point that is on screen now (the camera has flown to Century Tower).
  const probe = await page.evaluate(() => {
    for (let r = 0; r <= 1200; r += 40)
      for (let a = 0; a < 360; a += 30) {
        const x = Math.cos((a * Math.PI) / 180) * r;
        const z = Math.sin((a * Math.PI) / 180) * r;
        if (window.__civis!.scene!.worldToScreen(x, z)) return { x, z };
      }
    return null;
  });
  expect(probe).not.toBeNull();
  const before = await page.evaluate((p) => window.__civis!.scene!.worldToScreen(p.x, p.z), probe!);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('e');
  await page.waitForTimeout(900);
  const after = await page.evaluate((p) => window.__civis!.scene!.worldToScreen(p.x, p.z), probe!);
  expect(before).not.toBeNull();
  expect(after).not.toEqual(before);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__civis!.selection())).toBeNull();
});
