import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

/** Six real public Lichess games (committed fixture), served in place of the Lichess API. */
const GAMES = readFileSync(new URL('../tests/fixtures/lichess-sample.ndjson', import.meta.url), 'utf8');
const PLAYER = 'EricRosen';

async function mockSites(page: Page) {
  // nothing may reach a real chess site during a test (registered first: later routes take priority)
  await page.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await page.route('https://lichess.org/api/games/user/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: GAMES }));
}

async function openPlayer(page: Page) {
  await page.goto('/');
  await page.locator('.site').getByText('Lichess').click();
  await page.fill('#username', PLAYER);
  await page.getByRole('button', { name: 'Analyze my games' }).click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => { await mockSites(page); });

test('first visit: username → report → Train → a puzzle on the board', async ({ page }) => {
  await openPlayer(page);
  await expect(page.locator('.who')).toContainText('6 games');
  await expect(page.locator('.poster .btn')).toBeVisible();

  await page.locator('a.tab[href="#train"]').click();
  await expect(page.locator('.momentum')).toBeVisible();
  await page.locator('#start-puzzles').click();
  await expect(page.locator('.drill .play-board [data-square]').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#status')).toContainText(/Your move/, { timeout: 15_000 });
});

test('games tab: open a game and step through it with the keyboard', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  await expect(page.locator('.glist .grow')).toHaveCount(6);
  await page.locator('.glist .grow').first().click();
  await expect(page.locator('.vw-main')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.mv-b.on')).toHaveAttribute('data-ply', '0');
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/\?ply=\d+$/);
});

test('works offline once loaded: reload with no network opens the saved player', async ({ page, context }) => {
  await openPlayer(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // let the new service worker take control of this page before going offline
  await page.reload();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.who')).toContainText(PLAYER);
  // the page really came from the service worker, not a lucky network
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await context.setOffline(false);
});
