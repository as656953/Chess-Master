import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

/** Navigation and readability (v0.8): ⌘K palette, the report's "On this page", filters in the address. */
const GAMES = readFileSync(new URL('../tests/fixtures/lichess-sample.ndjson', import.meta.url), 'utf8');

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await page.route('https://lichess.org/api/games/user/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: GAMES }));
  await page.addInitScript(() => localStorage.setItem('cc:tour', 'done'));
});

async function openPlayer(page: Page) {
  await page.goto('/');
  await page.locator('.site').getByText('Lichess').click();
  await page.fill('#username', 'EricRosen');
  await page.getByRole('button', { name: 'Analyze my games' }).click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
}

test('palette: Ctrl+K, type an opponent, Enter opens the game', async ({ page }) => {
  await openPlayer(page);
  await page.keyboard.press('Control+k');
  const dlg = page.locator('#pal-dlg');
  await expect(dlg).toBeVisible();
  await expect(page.locator('#pal-in')).toBeFocused();
  // with nothing typed it lists places to go
  await expect(dlg.locator('.pal-opt').first()).toContainText('Go to Today');
  await page.keyboard.type('chess00088');
  await expect(dlg.locator('.pal-group').first()).toHaveText('Games');
  await page.keyboard.press('Enter');
  await expect(dlg).toBeHidden();
  await expect(page.locator('.vw-title')).toContainText('Chess00088');
});

test('palette: "/" opens it, a command runs, nothing found says what to try', async ({ page }) => {
  await openPlayer(page);
  await page.keyboard.press('/');
  await page.keyboard.type('practice');
  await expect(page.locator('#pal-list [aria-selected="true"]')).toContainText(/Train|session/);
  await page.locator('#pal-in').fill('zzzzqqq');
  await expect(page.locator('.pal-empty')).toContainText('Nothing matches');
  await page.locator('#pal-in').fill('scout');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#scout$/);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('palette: the header search button opens it', async ({ page }) => {
    await openPlayer(page);
    await page.locator('#palette-btn').click();
    await expect(page.locator('#pal-dlg')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#pal-dlg')).toBeHidden();
  });
});

test('report: "On this page" links scroll to a section and mark it', async ({ page }) => {
  await openPlayer(page);
  // it appears once the review adds enough sections to need a map
  const toc = page.locator('.toc-band');
  await expect(toc).toBeVisible({ timeout: 90_000 });
  expect(await toc.locator('.toc-a').count()).toBeGreaterThanOrEqual(3);
  const before = page.url();
  await toc.getByText('Points leak').click();
  await expect(page.locator('#sec-points-leak h2')).toBeInViewport();
  await expect(toc.getByText('Points leak')).toHaveAttribute('aria-current', 'true');
  // scrolling in place: the address (the app's router) doesn't change
  expect(page.url()).toBe(before);
});

test('games: filters go into the address, survive a reload, and can be cleared', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  await page.locator('#gfilters').getByText('Losses').click();
  await expect(page).toHaveURL(/#games\?r=L$/);
  const lost = await page.locator('.glist .grow').count();
  await page.locator('select[name="opp"]').selectOption('higher');
  await expect(page).toHaveURL(/#games\?r=L&o=higher$/);
  await page.reload();
  await expect(page.locator('select[name="opp"]')).toHaveValue('higher', { timeout: 30_000 });
  await expect(page.locator('#gfilters input[value="L"]')).toBeChecked();
  await page.locator('select[name="opp"]').selectOption('all');
  await expect(page.locator('.glist .grow')).toHaveCount(lost);
  await page.locator('#gfilters input[name="query"]').fill('no-such-opening');
  await page.locator('#gclear').click();
  await expect(page).toHaveURL(/#games$/);
  await expect(page.locator('.glist .grow')).toHaveCount(6);
});

test('games: a filtered address opened while the list is showing applies its filters (regression)', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  await expect(page.locator('.glist .grow')).toHaveCount(6);
  await page.evaluate(() => { location.hash = '#games?r=L'; });
  await expect(page.locator('#gfilters input[value="L"]')).toBeChecked();
  await expect(page.locator('.glist .res-W')).toHaveCount(0);
});
