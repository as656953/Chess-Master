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

test.beforeEach(async ({ page }, info) => {
  await mockSites(page);
  // the first-run tour would sit over the report; only the tour test sees it
  if (!info.title.startsWith('tour')) await page.addInitScript(() => localStorage.setItem('cc:tour', 'done'));
});

test('first visit: username → report → Train → a puzzle on the board', async ({ page }) => {
  await openPlayer(page);
  await expect(page.locator('.pm-meta')).toContainText('6 games');
  // the free build has no accounts: no sign-in anywhere, no requests to an account server
  await expect(page.locator('#acct-btn')).toHaveCount(0);
  // ...and no email form that would send nowhere
  await expect(page.locator('.signup')).toHaveCount(0);
  await expect(page.locator('.poster .btn')).toBeVisible();

  await page.locator('a.tab[href="#train"]').click();
  await expect(page.locator('.momentum')).toBeVisible();
  await page.locator('#start-puzzles').click();
  await expect(page.locator('.drill .play-board [data-square]').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#status')).toContainText(/Your move/, { timeout: 15_000 });
});

test('time controls: switch between them, daily hides clock coaching, the choice is remembered', async ({ page }) => {
  // the same six games, two of them turned into a rapid and a daily game
  const mixed = GAMES.trim().split('\n').map((l, i) =>
    i === 0 ? l.replaceAll('"blitz"', '"rapid"') : i === 1 ? l.replaceAll('"blitz"', '"correspondence"') : l).join('\n');
  await page.route('https://lichess.org/api/games/user/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: mixed }));
  await openPlayer(page);
  const bar = page.locator('.tc-bar');
  await expect(bar.locator('.tc-seg')).toHaveText([/Blitz\s*4/, /Rapid\s*1/, /Daily\s*1/, /All\s*6/]);
  await expect(bar.locator('[aria-current="true"]')).toHaveText(/Blitz/);

  await bar.getByText('Rapid').click();
  await expect(page).toHaveURL(/#report\?tc=rapid$/);
  await expect(bar.locator('[aria-current="true"]')).toHaveText(/Rapid/);
  await expect(page.locator('.pm-meta')).toContainText('6 games'); // the header still counts every game

  await bar.getByText('Daily').click();
  await expect(page.locator('.poster h1')).toBeVisible();
  await expect(page.locator('#think')).toHaveCount(0);
  await expect(page.locator('.clock')).toHaveCount(0);

  await bar.getByText('All').click();
  await expect(page.locator('#review-slot')).toContainText('every game together');

  // remembered: the plain Report tab comes back to All
  await page.locator('a.tab[href="#games"]').click();
  await page.locator('a.tab[href="#report"]').click();
  await expect(page.locator('.tc-bar [aria-current="true"]')).toHaveText(/All/);
});

test('games tab: open a game and step through it with the keyboard', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  await expect(page.locator('.glist .grow')).toHaveCount(6);
  await page.locator('.glist .grow').first().click();
  await expect(page.locator('.vw-main')).toBeVisible();
  // time spent on every move, a move-times chart, and the opening's book moves marked
  await expect(page.locator('.mv-b .mv-s').first()).toHaveText(/^\d+(\.\d)?s$|^\d+:\d\d$/);
  await expect(page.locator('.vw-tchart rect[x]').first()).toBeAttached();
  await expect(page.locator('.mv-b[data-ply="0"] .mq')).toHaveAttribute('title', 'Book move');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.mv-b.on')).toHaveAttribute('data-ply', '0');
  await expect(page.locator('#vw-now')).toContainText(/took \d/);
  // clicking the chart jumps to that move
  const chart = page.locator('.vw-tchart');
  const box = (await chart.boundingBox())!;
  await chart.click({ position: { x: box.width * 0.5, y: box.height / 2 } });
  await expect(page.locator('.mv-b.on')).not.toHaveAttribute('data-ply', '0');
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/\?ply=\d+$/);
});

test('viewer coach: review a game, step through its key moments, read the idea', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  await page.locator('.glist .grow').first().click();
  // the game may already be reviewed by the background deep review; if not, review it here
  await expect(page.locator('#vw-review, #km-count').first()).toBeVisible({ timeout: 30_000 });
  const reviewBtn = page.locator('#vw-review');
  if (await reviewBtn.isVisible()) await reviewBtn.click();
  await expect(page.locator('#km-count')).toBeVisible({ timeout: 60_000 });
  // switch to both sides so the game is sure to have moments, then step to the first
  await page.locator('[data-kmf="both"]').click();
  await expect(page.locator('[data-kmf="both"]')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Home');
  await page.locator('[data-km="next"]').click();
  await expect(page.locator('#km-count')).toHaveText(/^Key moment 1 of \d+$/);
  await expect(page.locator('#vw-now .km-why')).toBeVisible();
  // the coach stays quiet when no board fact fits, so look through the moments for one with an idea
  let ideas = 0;
  for (let i = 0; i < 6 && !ideas; i++) {
    ideas = await page.locator('#vw-now .idea').count();
    const next = page.locator('[data-km="next"]');
    if (!ideas && await next.isEnabled()) await next.click();
  }
  expect(ideas).toBeGreaterThan(0);
  // Explain plays the engine line on the board, marked as a variation; Esc goes back to the game
  await page.locator('[data-km="prev"]').click().catch(() => {});
  await page.locator('[data-km="next"]').click().catch(() => {});
  const explain = page.locator('#vw-explain');
  await expect(explain).toBeVisible();
  await explain.click();
  await expect(page.locator('.vw-badge')).toHaveText('Variation');
  await expect(page.locator('.ln-mv.on')).toHaveAttribute('data-step', '0');
  if (await page.locator('.ln-mv').count() > 1) {
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.ln-mv.on')).toHaveAttribute('data-step', '1');
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.vw-badge')).toHaveCount(0);
  await expect(page.locator('#vw-now .now-head')).toBeVisible();
  // the choice is remembered for the next game
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cc:board') ?? '{}').moments)).toBe('both');
});

test('free analysis: live engine lines, play one, back to the game', async ({ page }) => {
  await openPlayer(page);
  await page.locator('a.tab[href="#games"]').click();
  await page.locator('.glist .grow').first().click();
  await expect(page.locator('.vw-main')).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft'); // a position with moves left to play
  await page.locator('#vw-analyze').click();
  await expect(page.locator('#vw-analyze')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.vw-badge')).toHaveText('Analysis');
  await expect(page.locator('.an-line')).toHaveCount(3, { timeout: 30_000 });
  // playing a line's first move adds it to your side line and the engine starts again from there
  const first = (await page.locator('.an-line .mono').first().textContent())!.split(' ')[0];
  await page.locator('.an-line').first().click();
  await expect(page.locator('.ln-mv')).toHaveCount(2);
  await expect(page.locator('.ln-mv.on')).toHaveText(first);
  await expect(page.locator('.an-line').first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.ln-mv.on')).toHaveText('Start');
  await page.keyboard.press('Escape');
  await expect(page.locator('.vw-badge')).toHaveCount(0);
  await expect(page.locator('#vw-analyze')).toHaveAttribute('aria-pressed', 'false');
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
  await expect(page.locator('#pm-btn')).toContainText(PLAYER);
  // the page really came from the service worker, not a lucky network
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await context.setOffline(false);
});

test('runs under the production security policy (vercel.json) with no violations', async ({ page }) => {
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value;
  // add the header to every same-origin response, as Vercel would (documents and the engine worker)
  await page.route('http://localhost:4173/**', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp } });
  });
  const violations: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`Refused to load ${e.blockedURI} (${e.violatedDirective})`));
  });
  await openPlayer(page);
  // the deep review runs Stockfish in its worker: wait until it has produced the moments section or finished
  await expect(page.locator('#review-progress')).toHaveCount(0, { timeout: 90_000 });
  await page.locator('a.tab[href="#train"]').click();
  await page.locator('#start-puzzles').click();
  await expect(page.locator('.drill .play-board [data-square]').first()).toBeVisible({ timeout: 30_000 });
  expect(violations).toEqual([]);
});

test('year in chess: a banner on the report, swipeable cards, and a link that opens them', async ({ page }) => {
  // twelve 2026 games (each sample game twice, under a second id), seen in Wrapped season
  const twice = GAMES.trim().split('\n').flatMap((l) => [l, l.replace(/^\{"id":"([^"]+)"/, '{"id":"$1x"')]).join('\n');
  await page.route('https://lichess.org/api/games/user/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: twice }));
  await page.clock.setFixedTime(new Date(2026, 11, 28, 12));
  await openPlayer(page);

  await page.locator('.wr-go').click();
  await expect(page).toHaveURL(/#wrapped$/);
  const first = page.locator('.wcard').first();
  await expect(first).toContainText('Your 2026 in chess');
  await expect(first.locator('.wc-big')).toHaveText('12');
  await expect(page.locator('#wr-prev')).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#wr-count')).toHaveText(/Card 2 of \d+/);
  await expect(page.locator('#wr-prev')).toBeEnabled();
  await expect(page.locator('a.tab[aria-current="page"]')).toHaveCount(0);

  // a shared link opens that player's year
  await page.goto('/#p/lichess/EricRosen/wrapped');
  await expect(page).toHaveURL(/#wrapped$/);
  await expect(page.locator('.wcard').first()).toBeVisible({ timeout: 30_000 });
});

test('app shell: player menu, keyboard tab switching, shortcuts overlay, page not found', async ({ page }) => {
  await openPlayer(page);
  // the brand leads home; the session's actions live behind the player's name
  await expect(page.locator('.topbar .brand')).toHaveAttribute('href', '#report');
  await expect(page.locator('#refresh')).toBeHidden();
  await page.locator('#pm-btn').click();
  await expect(page.locator('#pm-btn')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#refresh')).toBeVisible();
  await page.locator('#settings-btn').click();
  await expect(page.locator('#pm-list')).toBeHidden();
  await expect(page.locator('#settings-pop')).toBeVisible();
  await page.locator('#pm-btn').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#pm-list')).toBeHidden();

  // g then t / g / r switches tabs
  await page.locator('.poster h1').click();
  await page.keyboard.press('g');
  await page.keyboard.press('t');
  await expect(page).toHaveURL(/#train$/);
  await expect(page.locator('a.tab[href="#train"]')).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('g');
  await page.keyboard.press('r');
  await expect(page.locator('.poster h1')).toBeVisible();

  await page.keyboard.press('?');
  await expect(page.locator('#keys-dlg')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#keys-dlg')).toBeHidden();

  // an unknown address says so, with a way back
  await page.evaluate(() => { location.hash = '#no-such-page'; });
  await expect(page.locator('h1')).toHaveText('That page doesn’t exist.');
  await page.getByRole('link', { name: 'Back to your report' }).click();
  await expect(page.locator('.poster h1')).toBeVisible();
});

test('phones: tabs sit in a bottom bar; in a game, the move bar takes its place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlayer(page);
  const tabs = page.locator('.topbar .tabs');
  await expect(tabs).toBeVisible();
  const box = await tabs.boundingBox();
  expect(box && box.y + box.height).toBeGreaterThan(800);
  await page.locator('a.tab[href="#games"]').click();
  await page.locator('.grow').first().click();
  const bar = page.locator('.vw-nav');
  await expect(bar).toBeVisible();
  await expect(tabs).toBeHidden();
  const b = await bar.boundingBox();
  expect(b && b.y + b.height).toBeGreaterThan(800);
  // flip and settings live in the "More" menu on phones
  await expect(page.locator('#vw-flip')).toBeHidden();
  await page.locator('#vw-more').click();
  await page.locator('[data-more="vw-set"]').click();
  await expect(page.locator('#vw-set-box')).toBeVisible();
});

test('fair play: an opponent Lichess marked gets a note, a toggle out of the stats, and a badge in Games', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://lichess.org/api/users', async (r) => {
    asked.push(r.request().postData() ?? '');
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
      { id: 'chess00088', username: 'Chess00088', tosViolation: true },
      { id: 'bstreet', username: 'bstreet', disabled: true },
    ]) });
  });
  await openPlayer(page);
  const note = page.locator('#fair-play');
  await expect(note).toBeVisible({ timeout: 120_000 });
  expect(asked).toHaveLength(1);
  expect(asked[0].split(',')).toContain('chess00088');
  await expect(note).toContainText('1 game was against an account Lichess later marked for breaking its terms of service, including 1 loss');
  // a closed account alone is not a verdict: only one game is counted
  await expect(page.locator('.wrap:has(#fair-play) .figs .n').first()).toHaveText('83.3%');
  await page.locator('#fp-toggle').click();
  await expect(page.locator('#fp-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wrap:has(#fair-play) .figs .n').first()).toHaveText('100%');
  await expect(page.locator('#fair-play')).toContainText('It is left out of your record');

  await page.locator('.fp-see').click();
  await expect(page.locator('.grow')).toHaveCount(1);
  await expect(page.locator('.grow .fp-tag')).toHaveText('Marked by Lichess');
  await expect(page.locator('.gflag input')).toBeChecked();
});

test('landing: the example report opens without a username and never asks a chess site', async ({ page }) => {
  const chessRequests: string[] = [];
  page.on('request', (r) => { if (/chess\.com|lichess\.org/.test(r.url())) chessRequests.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('#lp-get-h')).toHaveText('What you get in two minutes');
  await expect(page.locator('.lp-step')).toHaveCount(3);
  await page.locator('#see-demo').click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.demo-band')).toContainText('Example report.');
  await expect(page.locator('.pm-meta')).toContainText('300 games');
  await expect(page.locator('#share')).toHaveCount(0);
  await expect(page.locator('#refresh')).toHaveCount(0);

  await page.locator('a.tab[href="#games"]').click();
  await expect(page.locator('.demo-band')).toBeVisible();
  await expect(page.locator('.grow').first()).toContainText('Opponent');
  // example games carry no link back to the real game
  await page.goto('/#games/demo-0300');
  await expect(page.locator('.vw-title')).toContainText('vs Opponent', { timeout: 30_000 });
  await expect(page.locator('.demo-band')).toBeVisible();
  await expect(page.locator('main a[target="_blank"]')).toHaveCount(0);
  // a reload stays on the example
  await page.reload();
  await expect(page.locator('.demo-band')).toBeVisible({ timeout: 30_000 });
  // and it never joins "Continue where you left off"
  await page.locator('#demo-own').click();
  await expect(page.locator('#username')).toBeFocused();
  await expect(page.locator('#recent .player')).toHaveCount(0);
  expect(chessRequests).toEqual([]);
});

test('landing: a pasted profile link fills the username and picks the site', async ({ page }) => {
  await page.goto('/');
  await page.fill('#username', `https://lichess.org/@/${PLAYER}`);
  await expect(page.locator('#username')).toHaveValue(PLAYER);
  await expect(page.locator('input[name="site"][value="lichess"]')).toBeChecked();
  await expect(page.locator('#go-note')).toContainText('Lichess link');
  await page.getByRole('button', { name: 'Analyze my games' }).first().click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
});

test('landing: a username not found on one site offers the other', async ({ page }) => {
  await page.goto('/');
  await page.locator('.site').getByText('chess.com').click();
  await page.fill('#username', PLAYER);
  await page.getByRole('button', { name: 'Analyze my games' }).first().click();
  const other = page.locator('#try-other');
  await expect(other).toHaveText('Try Lichess instead', { timeout: 30_000 });
  await other.click();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.pm-meta')).toContainText('Lichess');
});

test('tour: three tips on the first report, then never again', async ({ page }) => {
  await openPlayer(page);
  const tour = page.locator('.tour');
  await expect(tour).toContainText('1 of 3');
  await expect(tour).toContainText('Your biggest leak');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('2 of 3');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('Come back to Train');
  await tour.getByRole('button', { name: 'Got it' }).click();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.tour')).toHaveCount(0);
});

test('today: a returning visit opens on Today, with the session, the last game and the streak', async ({ page, context }) => {
  await openPlayer(page);
  // a reload in the same tab stays on the report
  await page.reload();
  await expect(page.locator('.poster h1')).toBeVisible({ timeout: 30_000 });
  // a new tab is a new visit
  const next = await context.newPage();
  await mockSites(next);
  await next.addInitScript(() => localStorage.setItem('cc:tour', 'done'));
  await next.goto('/');
  await expect(next).toHaveURL(/#today$/, { timeout: 30_000 });
  await expect(next.locator('a.tab[href="#today"]')).toHaveAttribute('aria-current', 'page');
  await expect(next.locator('h1')).toHaveText('Today');
  await expect(next.locator('.momentum')).toBeVisible();
  await expect(next.getByText('Since your last visit')).toBeVisible();
  await expect(next.locator('#today-go')).toBeVisible();
  // one tap into the last game counts toward the streak
  await next.getByRole('link', { name: 'Step through it' }).click();
  await expect(next.locator('.vw-title')).toBeVisible({ timeout: 30_000 });
  await next.locator('a.tab[href="#today"]').click();
  await expect(next.locator('.streak').first()).toContainText('1');
  await next.close();
});

test('scout: an opponent’s openings, losses and clock from their public games', async ({ page }) => {
  // twelve games: each fixture game twice, under new ids and later times
  const twelve = GAMES.trim().split('\n').flatMap((l, i) => [l, l.replace(/"id":"(\w+)"/, `"id":"$1x${i}"`).replace(/"lastMoveAt":(\d+)/, (_, t) => `"lastMoveAt":${Number(t) + 86_400_000}`)]).join('\n');
  await page.route('https://lichess.org/api/games/user/**', (r) => r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: twelve }));
  await page.goto('/#scout');
  await expect(page.locator('h1')).toHaveText('Scout an opponent');
  await page.locator('.scout-form .site').getByText('Lichess').click();
  await page.fill('#scout-name', `https://lichess.org/@/${PLAYER}`);
  await page.getByRole('button', { name: 'Scout them' }).click();
  await expect(page.locator('#scout-out h2')).toHaveText(`${PLAYER} on Lichess`, { timeout: 30_000 });
  await expect(page.getByText('How to prepare')).toBeVisible();
  await expect(page.locator('.scout-tips li').first()).toBeVisible();
  // the free build has no Pro, so no meter and no upsell
  await expect(page.locator('#scout-upsell')).toHaveCount(0);
});

test('growth: challenge a friend copies an invitation to the start page', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined }); });
  await openPlayer(page);
  await page.locator('#challenge').click();
  await expect(page.locator('#toast')).toContainText('Challenge copied');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^My biggest chess leak: “.+”\. Find yours, free, from your own games: http:\/\/localhost:\d+\/$/);
});

test('guides: static pages a search engine can read, each leading into the app', async ({ page }) => {
  await page.goto('/learn/');
  await expect(page.locator('h1')).toHaveText('Chess Coach guides');
  await page.getByRole('link', { name: 'Why you keep losing on time, and how to stop' }).click();
  await expect(page.locator('h1')).toHaveText('Why you keep losing on time, and how to stop');
  await page.getByRole('link', { name: 'See my clock habits' }).click();
  await expect(page.locator('#username')).toBeVisible();
});
