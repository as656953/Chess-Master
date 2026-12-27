import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

/** The habit loop (v0.8): rating goal on Today, personal records in Games and the viewer. */
const GAMES = readFileSync(new URL('../tests/fixtures/lichess-sample.ndjson', import.meta.url), 'utf8');

async function mock(page: Page) {
  await page.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await page.route('https://lichess.org/api/games/user/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: GAMES }));
  await page.addInitScript(() => localStorage.setItem('cc:tour', 'done'));
}

async function openPlayer(page: Page) {
  await mock(page);
  await page.goto('/');
  await page.locator('.site').getByText('Lichess').click();
  await page.fill('#username', 'EricRosen');
  await page.getByRole('button', { name: 'Analyze my games' }).click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
}

test('today: set a rating goal, see an honest projection, change it', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#today"]').click();
  const form = page.locator('#goal-form');
  await expect(form).toBeVisible();
  // a nonsense target is refused with a reason
  await form.locator('input[name="target"]').fill('9');
  await form.getByRole('button', { name: 'Set goal' }).click();
  await expect(form.locator('.goal-err')).toHaveText(/between 100 and 3500/);
  await form.locator('input[name="target"]').fill('3400');
  await form.locator('select[name="months"]').selectOption('1');
  await form.getByRole('button', { name: 'Set goal' }).click();
  await expect(page.getByRole('heading', { name: /^Goal: 3400 blitz by / })).toBeVisible();
  // six games don't make a trend, so it says so instead of guessing
  await expect(page.locator('.today-grid')).toContainText(/Play a few more games|not by|At your current pace/);
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Goal: 3400/ })).toBeVisible({ timeout: 30_000 });
  await page.locator('#goal-edit').click();
  await expect(page.locator('#goal-form')).toBeVisible();
});

test('games: personal records get a quiet PR tag, in the list and the game', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  const tag = page.locator('.glist .pr-tag').first();
  await expect(tag).toBeVisible({ timeout: 30_000 });
  await expect(tag).toHaveAttribute('title', /Peak blitz rating|win streak|upset|Fastest win|accuracy/);
  await tag.locator('xpath=ancestor::a').click();
  await expect(page.locator('#vw-pr .pr-tag')).toBeVisible({ timeout: 30_000 });
});

test('privacy: download my data as valid JSON, then delete everything in this browser', async ({ page }) => {
  await openPlayer(page);
  await page.goto('/#privacy');
  await expect(page.locator('#your-data')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#data-export').click()]);
  expect(dl.suggestedFilename()).toMatch(/^chess-coach-data-\d{4}-\d\d-\d\d\.json$/);
  const data = JSON.parse(readFileSync((await dl.path())!, 'utf8'));
  expect(data.app).toBe('chess-coach');
  expect(Object.keys(data.kv).length).toBeGreaterThan(0);
  page.once('dialog', (d) => void d.accept());
  await page.locator('#data-delete').click();
  await expect(page.locator('#data-msg')).toHaveText(/Deleted/);
  // the start screen no longer offers to continue as the saved player
  await page.goto('/');
  await expect(page.locator('#username')).toBeVisible();
  await expect(page.getByText('EricRosen')).toHaveCount(0);
});
