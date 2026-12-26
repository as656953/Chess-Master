/**
 * Screenshots of the example report for the landing page, so they can be retaken whenever the UI changes.
 *   npm run build && node tools/landing-shots.ts
 * Needs public/demo/store.json (node tools/build-demo-store.ts) so nothing waits on the engine.
 * Writes public/landing/{report,moment,drill}.jpg at 1120×760; run `npm run build` again afterwards.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
const OUT = 'public/landing';
const SIZE = { width: 1120, height: 760 };

async function ready() {
  for (let i = 0; i < 30; i++) {
    if ((await fetch(BASE).catch(() => null))?.ok) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('The preview server did not start');
}

async function shot(page: Page, name: string) {
  // the example banner and the toast are about this visit, not the product
  await page.addStyleTag({ content: '.demo-band, .toast, .tour { display: none !important; } * { caret-color: transparent !important; }' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82 });
  console.log(`${OUT}/${name}.jpg`);
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  await ready();
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
  await page.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await page.addInitScript(() => localStorage.setItem('cc:tour', 'done'));

  await page.goto(`${BASE}/#demo`);
  await page.locator('.poster h1').waitFor({ timeout: 60_000 });
  await page.locator('#review-progress').waitFor({ state: 'detached', timeout: 120_000 }).catch(() => {});
  await page.locator('.poster-band').evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 8 }));
  await shot(page, 'report');

  // the newest game with key moments, opened on its first one
  await page.goto(`${BASE}/#games`);
  await page.locator('.glist').waitFor({ timeout: 30_000 });
  const href = await page.evaluate(async () => {
    for (let n = 300; n > 250; n--) {
      const id = `demo-${String(n).padStart(4, '0')}`;
      location.hash = `#games/${id}`;
      await new Promise((r) => setTimeout(r, 1200));
      if (document.querySelector('.vw-tab[aria-selected="true"]')?.textContent?.match(/moment/i)) return location.hash;
    }
    return null;
  });
  if (!href) throw new Error('No reviewed game with key moments found');
  await page.locator('[data-km="next"]').first().click().catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, 'moment');

  await page.goto(`${BASE}/#train`);
  await page.locator('#start-daily:not([disabled])').click({ timeout: 60_000 });
  await page.locator('.drill .play-board [data-square]').first().waitFor({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await shot(page, 'drill');
  await browser.close();
} finally {
  server.kill();
}
