import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chess.js';

/** Board parity (v0.8): drawing, saved lines, guess the move, getting a game out. Same fixture as smoke.spec.ts. */
const GAMES = readFileSync(new URL('../tests/fixtures/lichess-sample.ndjson', import.meta.url), 'utf8');

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await page.route('https://lichess.org/api/games/user/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: GAMES }));
  await page.addInitScript(() => localStorage.setItem('cc:tour', 'done'));
});

async function openGame(page: Page) {
  await page.goto('/');
  await page.locator('.site').getByText('Lichess').click();
  await page.fill('#username', 'EricRosen');
  await page.getByRole('button', { name: 'Analyze my games' }).click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  await page.locator('a.tab[href="#games"]').click();
  await page.locator('.glist .grow').first().click();
  await expect(page.locator('.vw-main')).toBeVisible();
}

async function center(page: Page, square: string) {
  const sq = page.locator(`#vw-board [data-square="${square}"]`).first();
  await sq.scrollIntoViewIfNeeded();
  const b = (await sq.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function rightDrag(page: Page, from: string, to: string) {
  const a = await center(page, from), b = await center(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up({ button: 'right' });
}

test('arrows and circles: right-drag draws, kept per move, a click clears', async ({ page }) => {
  await openGame(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await rightDrag(page, 'g1', 'f3');
  const arrows = page.locator('#vw-board .ann-arrow:not(.ann-preview)');
  await expect(arrows).toHaveCount(1);
  await expect(page.locator('#vw-board .ann-g')).toHaveCount(1);
  // a right-click without moving circles the square
  await rightDrag(page, 'd5', 'd5');
  await expect(page.locator('#vw-board .marker.ann-circle')).toHaveCount(1);
  // the marks belong to this move: step away and back
  await page.keyboard.press('ArrowRight');
  await expect(arrows).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(arrows).toHaveCount(1);
  // drawing the same arrow again removes it
  await rightDrag(page, 'g1', 'f3');
  await expect(arrows).toHaveCount(0);
  // Shift picks red; a plain click clears everything
  await page.keyboard.down('Shift');
  await rightDrag(page, 'b1', 'c3');
  await page.keyboard.up('Shift');
  await expect(page.locator('#vw-board .ann-arrow.ann-r')).toHaveCount(1);
  const c = await center(page, 'h4');
  await page.mouse.click(c.x, c.y);
  await expect(page.locator('#vw-board .ann-arrow, #vw-board .marker.ann-circle')).toHaveCount(0);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('Draw mode: a tap circles a square on a phone', async ({ page }) => {
    await openGame(page);
    const draw = page.locator('#vw-draw');
    await expect(draw).toBeVisible();
    await draw.click();
    await expect(draw).toHaveAttribute('aria-pressed', 'true');
    const p = await center(page, 'e4');
    await page.touchscreen.tap(p.x, p.y);
    await expect(page.locator('#vw-board .marker.ann-circle')).toHaveCount(1);
  });
});

test('more menu: copy the PGN, download it, open the position on Lichess', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openGame(page);
  await page.keyboard.press('ArrowRight');
  await page.locator('#vw-more').click();
  await page.locator('[data-act="pgn"]').click();
  await expect(page.locator('.vw-status')).toHaveText('PGN copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('1.');
  await page.locator('#vw-more').click();
  await expect(page.locator('#vw-lichess')).toHaveAttribute('href', /^https:\/\/lichess\.org\/analysis\/standard\/[^ ]+_b_/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="download"]').click()]);
  expect(dl.suggestedFilename()).toMatch(/^\d{4}-\d\d-\d\d-vs-.+\.pgn$/);
});

test('guess the move: hides what comes next, a wrong try says so, the game move moves on', async ({ page }) => {
  await openGame(page);
  await page.keyboard.press('Home');
  const san = (await page.locator('.mv-b[data-ply="0"] .mono').textContent())!;
  const m = new Chess().move(san);
  await page.locator('#vw-more').click();
  await page.locator('#vw-guess').click();
  await expect(page.locator('#vw-now')).toContainText('What came next in the game?');
  await expect(page.locator('.mv-b[data-ply="0"]')).toBeHidden();
  // a legal move that wasn't played
  const wrong = new Chess().moves({ verbose: true }).find((x) => x.from !== m.from || x.to !== m.to)!;
  await page.mouse.click((await center(page, wrong.from)).x, (await center(page, wrong.from)).y);
  await page.mouse.click((await center(page, wrong.to)).x, (await center(page, wrong.to)).y);
  await expect(page.locator('#vw-guess-msg')).toHaveText(/Not the game move/);
  // after the board resets, the real move
  await page.waitForTimeout(900);
  await page.mouse.click((await center(page, m.from)).x, (await center(page, m.from)).y);
  await page.mouse.click((await center(page, m.to)).x, (await center(page, m.to)).y);
  await expect(page.locator('.mv-b.on')).toHaveAttribute('data-ply', '0');
});

test('saved lines: an analysis line shows under its move, survives a reload, reopens and deletes', async ({ page }) => {
  await openGame(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.locator('#vw-analyze').click();
  await expect(page.locator('.an-line')).toHaveCount(3, { timeout: 30_000 });
  await page.locator('.an-line').first().click();
  await expect(page.locator('.ln-mv')).toHaveCount(2);
  await page.keyboard.press('Escape');
  const row = page.locator('.mv-var');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('2.');
  await page.reload();
  await expect(page.locator('.vw-main')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.mv-var')).toHaveCount(1);
  await page.locator('.mv-var-b').click();
  await expect(page.locator('.vw-badge')).toHaveText('Analysis');
  await expect(page.locator('.ln-mv')).toHaveCount(2);
  await page.locator('.mv-var-x').click();
  await expect(page.locator('.mv-var')).toHaveCount(0);
});
