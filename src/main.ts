import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './styles.css';
import './report/report.css';
import './review/review.css';
import './train/feedback.css';
import './account/account.css';
import './wrapped/wrapped.css';
import type { Game, Source } from './types';
import { deepReview, history, loadGames, pickForReview, recentPlayers, rememberPlayer, forgetPlayer, LICHESS_MAX, type Loaded, type Review } from './pipeline';
import { isStale } from './players';
import { renderReport, reviewProgressHtml, header } from './report/render';
import { installToc } from './report/toc';
import { fillCompare, revealTc, tcView, type ReviewEntry } from './report/tc-view';
import { gamesFor, hashTab, viewFor } from './report/timecontrol';
import { renderTrain, ensureDeck, refreshDueBadge } from './train/view';
import { leaveTrain } from './train/drills';
import { leaveViewer, renderViewer } from './review/viewer';
import { parseGamesRoute } from './review/route';
import { applyBoardPrefs, bindSettings } from './review/settings';
import { createBrowserEngine } from './engine/browser';
import type { UciEngine } from './engine/uci';
import { UserNotFoundError, SiteError, checkUsername } from './ingest/common';
import { esc, int } from './report/format';
import { parseTrainRoute } from './report/actions';
import { bindPage, pageFor, renderPage, type PageId } from './pages';
import { initObservability } from './observe';
import { ACCOUNTS, currentAccount, initAccounts, onAccount } from './account/session';
import { installSync } from './account/sync';
import { accountPageFor, renderAccountPage, type AccountPage } from './account/views';
import { cardLines, parseShareHash, shareChallenge, shareReport } from './report/share';
import { pickHabits, headline } from './report/habits';
import { leaveWrapped, renderWrapped, wrappedBanner } from './wrapped/view';
import { buildWrapped, wrappedSeason } from './wrapped/stats';
import { renderGames, shownQuery } from './review/games-view';
import { checkOpponents, knownFlags } from './fairplay/lookup';
import { fairPlaySummary } from './fairplay/status';
import { fairPlayNote } from './fairplay/view';
import { showFlaggedGames } from './review/games-view';
import { bindPlayerMenu, fillFooter, installShortcuts, isAppRoute, notFoundPage, siteHeader } from './shell';
import { installPalette } from './palette/view';
import { renderLanding } from './landing';
import { endTour, maybeTour } from './tour/tour';
import { DEMO_NAME, DEMO_SITE, demoBanner, inDemoSession, isDemo, loadDemo, setDemoSession } from './demo/demo';
import { renderToday } from './today/view';
import { renderScout } from './scout/view';
import { bindUpsell } from './account/upsell';
import { track } from './observe';
import { readVisit, touchVisit } from './today/visit';
import { markActiveDay } from './train/state';
import { mainRating } from './train/view';

const app = document.getElementById('app') as HTMLElement;
let engine: UciEngine | null = null;
let runId = 0;
/** the player whose report is on screen, for tab switches; reviews by time control */
let current: { site: Source; name: string; games: Game[]; reviews: Map<string, ReviewEntry>; flagged: Set<string> } | null = null;
/** the time control whose review the screen is showing (null on Games and on "All") */
let shownTc: string | null = null;
/** the time control whose review the screen needs (Games uses the main one); any other review stops to free the engine */
let wantedTc: string | null = null;
const reviewsRunning = new Map<string, Promise<void>>();

const getEngine = () => (engine ??= createBrowserEngine());

/** About / Privacy, over whatever was on screen; "Back" returns to it. */
function showPage(id: PageId) {
  leaveTrain();
  leaveViewer();
  leaveWrapped();
  gamesShown = '';
  app.innerHTML = `${siteHeader()}<main>${renderPage(id)}</main>`;
  bindPage(id, app, () => { current = null; });
  window.scrollTo({ top: 0 });
  app.querySelector('[data-back]')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (current) { history_replace('report'); show(current.site, current.name, current.games); } else landing();
  });
}

/** Scout an opponent, over whatever was on screen; "Back" returns to it. */
function showScout() {
  leaveTrain();
  leaveViewer();
  leaveWrapped();
  gamesShown = '';
  app.innerHTML = `${siteHeader()}<main id="scout-root"></main>`;
  window.scrollTo({ top: 0 });
  renderScout(document.getElementById('scout-root') as HTMLElement, current?.site ?? readPrefs().site, () => {
    if (current) { history_replace('report'); show(current.site, current.name, current.games); } else landing();
  });
}

/** Account and Pricing, over whatever was on screen; "Back" returns to it. */
let leaveAccount: (() => void) | null = null;
function showAccount(page: AccountPage) {
  leaveTrain();
  leaveViewer();
  leaveWrapped();
  gamesShown = '';
  leaveAccount?.();
  window.scrollTo({ top: 0 });
  leaveAccount = renderAccountPage(app, page, () => {
    leaveAccount?.();
    leaveAccount = null;
    if (current) { history_replace('report'); show(current.site, current.name, current.games); return; }
    // opened straight on this page (a magic-link sign-in lands here): go back to the last player, like a fresh visit
    history_replace('');
    void boot();
  });
}

window.addEventListener('hashchange', () => {
  // the tour belongs to the report: leaving it counts as seen
  if (hashTab(location.hash) !== '#report' && location.hash !== '') endTour();
  const acct = ACCOUNTS ? accountPageFor(location.hash) : null;
  if (acct) { showAccount(acct); return; }
  leaveAccount?.();
  leaveAccount = null;
  const page = pageFor(location.hash);
  if (page) { showPage(page); return; }
  const shared = parseShareHash(location.hash);
  if (shared) {
    history_replace(shared.wrapped ? 'wrapped' : 'report');
    writePrefs(shared);
    void start(shared.site, shared.name, false);
    return;
  }
  if (location.hash === '#demo') { void startDemo(); return; }
  if (location.hash === '#scout') { showScout(); return; }
  if (!isAppRoute(location.hash)) { notFound(); return; }
  if (current) { show(current.site, current.name, current.games); return; }
  // no player on screen yet (the app was opened on Account, About…): a report/train/games link resumes the last one
  if (/^#(report|train|games|wrapped|today)/.test(location.hash)) void boot();
  else landing();
});

/** An address the app doesn't know: say so, with a way back, instead of silently showing something else. */
function notFound() {
  leaveTrain();
  leaveViewer();
  leaveWrapped();
  gamesShown = '';
  app.innerHTML = `${siteHeader()}<main>${notFoundPage(!!current)}</main>`;
  window.scrollTo({ top: 0 });
}

/** The start screen. `notFound` offers the other site when a username wasn't found. */
function landing(error = '', missing?: { site: Source; name: string }) {
  leaveTrain();
  leaveViewer();
  leaveWrapped();
  current = null;
  stopEngine();
  endTour();
  setDemoSession(false);
  if (location.hash) history_replace('');
  const last = readPrefs();
  renderLanding(app, {
    error, notFound: missing, last, season: wrappedSeason(),
    onOpen: (site, name, opts) => {
      if (opts?.wrapped) history_replace('wrapped');
      open(site, name);
    },
    recent: async () => (await recentPlayers(last)).filter((p) => validName(p.name)),
    onForget: async (p) => {
      await forgetPlayer(p.site, p.name);
      if (readPrefs().name.toLowerCase() === p.name.toLowerCase()) writePrefs({ site: p.site, name: '' });
    },
  });
}

/** Open a player chosen on the start screen. */
function open(site: Source, name: string) {
  writePrefs({ site, name });
  setPicking(false);
  setDemoSession(false);
  void start(site, name, false);
}

/** The example report: bundled games and review, nothing fetched from a chess site. */
async function startDemo() {
  const id = ++runId;
  leaveTrain();
  leaveViewer();
  leaveWrapped();
  setDemoSession(true);
  if (!current || !isDemo(current.site, current.name)) {
    app.innerHTML = `${siteHeader()}<main class="band"><div class="wrap narrow"><h2>Opening the example report</h2>
      <div class="progress" role="status" aria-live="polite"><div class="track"><i style="width:40%"></i></div><p class="small mut">Real games from one chess.com player, names removed.</p></div></div></main>`;
  }
  let games: Game[];
  try {
    games = current && isDemo(current.site, current.name) ? current.games : await loadDemo();
  } catch (e) {
    if (id !== runId) return;
    console.error('Example report unavailable', e);
    landing('The example report couldn’t load. Check your connection and try again.');
    return;
  }
  if (id !== runId) return;
  if (!isAppRoute(location.hash) || location.hash === '#demo' || location.hash === '') history_replace('report');
  void show(DEMO_SITE, DEMO_NAME, games);
}

function validName(name: string): boolean {
  try { checkUsername(name); return true; } catch { return false; }
}

function loading(name: string, site: Source) {
  const siteName = site === 'lichess' ? 'Lichess' : 'chess.com';
  app.innerHTML = `<main class="band"><div class="wrap narrow">
    <h2>Reading ${esc(name)}'s games from ${siteName}</h2>
    <ol class="steps" data-phase="fetch">
      <li data-step="fetch"><span class="step-dot" aria-hidden="true"></span><span><strong>Download your games</strong><span class="small mut">${site === 'lichess' ? 'Lichess sends about 20 games a second, so a first visit takes up to a minute.' : 'Month by month, straight from chess.com. Usually under 15 seconds.'}</span></span></li>
      <li><span class="step-dot" aria-hidden="true"></span><span><strong>Find the habits costing you points</strong><span class="small mut">Clock, openings and streaks, from your whole history.</span></span></li>
      <li><span class="step-dot" aria-hidden="true"></span><span><strong>Check recent games with Stockfish</strong><span class="small mut">Runs in this browser while you read your report.</span></span></li>
    </ol>
    <div class="progress" role="status" aria-live="polite"><div class="track"><i id="fetch-bar" style="width:3%"></i></div>
    <p class="small mut" id="fetch-text">Looking up player</p></div>
    <p class="small mut">Next time this is instant: your games are saved in this browser, and only new ones are downloaded.</p>
    <button type="button" class="ghost" id="cancel">Cancel</button>
  </div></main>`;
  document.getElementById('cancel')?.addEventListener('click', () => { setPicking(true); landing(); });
}

async function start(site: Source, name: string, refresh: boolean) {
  const id = ++runId;
  loading(name, site);
  let loaded: Loaded;
  try {
    loaded = await loadGames(site, name, {
      refresh,
      onProgress: (p) => {
        if (id !== runId) return;
        const bar = document.getElementById('fetch-bar');
        const text = document.getElementById('fetch-text');
        if (bar) bar.style.width = `${p.done === null ? Math.min(97, 3 + (p.games / LICHESS_MAX) * 94) : Math.max(3, p.done * 100)}%`;
        if (text) text.textContent = `${p.label} · ${p.games.toLocaleString('en-US')} games`;
      },
    });
  } catch (e) {
    if (id !== runId) return;
    console.error('Fetching games failed', e);
    const msg = e instanceof UserNotFoundError || e instanceof SiteError ? e.message
      : 'Couldn’t reach the site. Check your connection and try again.';
    landing(msg, e instanceof UserNotFoundError ? { site, name } : undefined);
    return;
  }
  if (id !== runId) return;
  if (!loaded.games.length) {
    landing(`No finished standard games found for ${name}.`);
    return;
  }
  void rememberPlayer(site, name, loaded);
  const seen = await touchVisit(site, name).catch((e) => { console.warn('Visit time unavailable', e); return null; });
  if (id !== runId) return;
  // a new visit by a returning player opens on Today; a first visit (and a reload) opens on the report
  if (seen?.returning && (location.hash === '' || location.hash === '#')) history_replace('today');
  const shown = show(site, name, loaded.games);
  void fairPlayCheck(id, site, name, loaded.games, false);
  await shown;
  // shown from this browser's cache: now quietly ask the site for anything played since
  if (id === runId && loaded.fromCache && isStale(loaded.fetchedAt)) await topUp(id, site, name, loaded.games.length);
  // the opponents' account check goes last, so it never runs alongside a game download from the same site
  if (id === runId && current) void fairPlayCheck(id, site, name, current.games, true);
}

/** One deep review per time control at a time: a second request for the same one waits for the first. */
function ensureReview(id: number, site: Source, name: string, games: Game[], tc: string, mainTc: string): Promise<void> {
  const k = `${id}:${tc}:${games.length}`;
  const running = reviewsRunning.get(k);
  if (running) return running;
  const p = runReview(id, site, name, games, tc, mainTc).then((stopped) => {
    reviewsRunning.delete(k);
    // stopped because the player switched away and has already switched back: carry on (finished games are saved)
    if (stopped && id === runId && wantedTc === tc && current?.name === name) return show(site, name, current.games);
  });
  reviewsRunning.set(k, p);
  return p;
}

/**
 * Deep review of one time control (incremental: only games not reviewed before go to the engine), then the Train
 * deck. Resolves true if it stopped early because another time control (or player) took over the engine.
 */
async function runReview(id: number, site: Source, name: string, games: Game[], tc: string, mainTc: string): Promise<boolean> {
  const onScreen = () => id === runId && shownTc === tc && current?.name === name;
  const pick = pickForReview(games, tc);
  if (!pick.length) {
    current?.reviews.set(tc, { review: null, games: games.length });
    if (onScreen()) noReviewNote();
    return false;
  }
  try {
    const review = await deepReview(site, name, pick, getEngine(), (p) => {
      if (!onScreen()) return;
      const el = document.getElementById('review-progress');
      if (!el) return;
      const { pct, text } = reviewProgressHtml(p);
      document.getElementById('review-steps')?.setAttribute('data-phase', p.phase);
      (el.querySelector('i') as HTMLElement).style.width = `${pct}%`;
      (el.querySelector('p') as HTMLElement).textContent = text;
    }, () => id !== runId || wantedTc !== tc, { timeClass: tc, main: tc === mainTc });
    if (!review) return true;
    if (id !== runId || current?.name !== name) return false;
    current.reviews.set(tc, { review, games: games.length });
    if (onScreen()) void show(site, name, current.games);
    // get the Train deck ready in the background so the tab opens instantly
    const h = history(gamesFor(games, tc));
    const r = h.monthly.map((m) => m.ratings[tc]).filter(Boolean).at(-1) ?? 1200;
    ensureDeck(site, name, review, getEngine, r, tc).catch((e) => console.warn('Background deck build failed', e));
    return false;
  } catch (e) {
    console.error('Deep review failed', e);
    const slot = document.getElementById('review-slot');
    if (slot && onScreen()) slot.innerHTML = '<div class="wrap"><p class="err">The engine couldn’t finish in this browser. The history report above is still complete.</p></div>';
    return false;
  }
}

function noReviewNote() {
  const slot = document.getElementById('review-slot');
  if (slot) slot.innerHTML = '<div class="wrap"><p class="mut">Not enough recent games with moves in this time control to run a deep review.</p></div>';
}

/** Background refresh for a cached player: fetch only new games, re-review only those, then say so. */
async function topUp(id: number, site: Source, name: string, before: number) {
  let loaded: Loaded;
  try {
    loaded = await loadGames(site, name, { refresh: true, onProgress: () => {} });
  } catch (e) {
    console.warn('Background refresh failed; showing saved games', e);
    return;
  }
  if (id !== runId) return;
  void rememberPlayer(site, name, loaded);
  const added = loaded.games.length - before;
  if (added <= 0) return;
  if (current?.name !== name) return;
  toast(`${int(added)} new ${added === 1 ? 'game' : 'games'} since your last visit. Updating your report…`);
  await show(site, name, loaded.games);
  if (id === runId) toast('Report updated with your latest games.');
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 6000);
}

/** Which Games view is on screen ('list' or a game id), so a background re-render can leave it alone. */
let gamesShown = '';

/** Draw the current tab. Returns the deep review it started (or is waiting on), so a load can wait for it. */
function show(site: Source, name: string, games: Game[]): Promise<void> | undefined {
  const onTrain = hashTab(location.hash) === '#train' || location.hash.startsWith('#train/');
  const route = parseTrainRoute(location.hash);
  const gamesRoute = parseGamesRoute(location.hash);
  const samePlayer = current?.site === site && current?.name === name;
  const sameView = samePlayer && onTrain;
  current = { site, name, games, reviews: samePlayer && current ? current.reviews : new Map(), flagged: samePlayer && current ? current.flagged : new Set() };
  const id = runId;
  if (location.hash === '#today') {
    const all = history(games);
    const mainTc = all.mainTimeClass;
    shownTc = null;
    wantedTc = mainTc;
    const main = current.reviews.get(mainTc);
    const pending = main?.games === games.length ? undefined : ensureReview(id, site, name, games, mainTc, mainTc);
    leaveTrain();
    leaveViewer();
    leaveWrapped();
    gamesShown = '';
    app.innerHTML = `<main>${header({ site, name, h: all }, 'today')}<div id="today-root"></div></main>`;
    bindHeader(site, name);
    window.scrollTo({ top: 0 });
    if (!samePlayer || !document.getElementById('today-root')) track('today_viewed');
    void readVisit(site, name).then((visit) => renderToday({
      site, name, h: all, games, visit,
      review: current?.name === name ? current.reviews.get(mainTc)?.review ?? null : null,
      root: document.getElementById('today-root') as HTMLElement,
      isCurrent: () => id === runId && location.hash === '#today' && current?.name === name,
    })).catch((e) => console.error('Today screen failed', e));
    return pending;
  }
  if (location.hash === '#wrapped') {
    const all = history(games);
    const mainTc = all.mainTimeClass;
    shownTc = null;
    wantedTc = mainTc;
    const main = current.reviews.get(mainTc);
    const pending = main?.games === games.length ? undefined : ensureReview(id, site, name, games, mainTc, mainTc);
    // a background refresh mustn't jump someone back to the first card
    if (samePlayer && document.querySelector('.wr-track, .wrapped-empty')) return pending;
    leaveTrain();
    leaveViewer();
    gamesShown = '';
    app.innerHTML = `<main>${header({ site, name, h: all }, 'wrapped')}<div id="wrapped-root"></div></main>`;
    bindHeader(site, name);
    window.scrollTo({ top: 0 });
    renderWrapped({ site, name, games, year: wrappedSeason() ?? new Date().getFullYear() - 1, root: document.getElementById('wrapped-root') as HTMLElement, toast });
    return pending;
  }
  if (gamesRoute) {
    const all = history(games);
    const mainTc = all.mainTimeClass;
    shownTc = null;
    wantedTc = mainTc;
    const main = current.reviews.get(mainTc);
    const pending = main?.games === games.length ? undefined : ensureReview(id, site, name, games, mainTc, mainTc);
    // a review finishing in the background mustn't yank someone out of the game they're stepping through;
    // navigating to another game or to the list (a different key) always renders
    const key = gamesRoute.view === 'list' ? 'list' : gamesRoute.id;
    // a filtered address (#games?r=L) that differs from the list on screen must render; our own replaceState doesn't
    const sameList = gamesRoute.view !== 'list' || (gamesRoute.query ?? '') === (shownQuery() ?? '');
    if (samePlayer && key === gamesShown && sameList && document.querySelector('.vw-main, .drill, .glist')) return pending;
    gamesShown = key;
    leaveTrain();
    leaveViewer();
    leaveWrapped();
    app.innerHTML = `<main>${header({ site, name, h: all }, 'games')}<div id="games-root"></div></main>`;
    bindHeader(site, name);
    const gctx = {
      site, name, h: all, games,
      get review() { return current?.name === name ? current.reviews.get(mainTc)?.review ?? null : null; },
      engine: getEngine, root: document.getElementById('games-root') as HTMLElement,
      isCurrent: () => id === runId && location.hash.startsWith('#games') && current?.name === name,
      flagged: () => (current?.name === name ? current.flagged : new Set<string>()),
    };
    const game = gamesRoute.view === 'game' ? games.find((g) => g.id === gamesRoute.id) : undefined;
    if (game && gamesRoute.view === 'game') {
      void renderViewer(gctx, game, gamesRoute.ply, () => { location.hash = '#games'; });
      void markActiveDay(site, name, mainRating(all)).catch((e) => console.warn('Streak day not saved', e));
    }
    else void renderGames(gctx);
    return pending;
  }
  const fp = fairPlaySummary(games, current.flagged);
  const excluded = fp.games > 0 && readExclude(site, name);
  const v = tcView(site, name, games, onTrain ? 'train' : 'report', current.reviews, excluded ? fp.ids : undefined);
  shownTc = v.reviewTc;
  wantedTc = v.reviewTc;
  const pending = v.reviewTc && v.entry?.games !== games.length ? ensureReview(id, site, name, games, v.reviewTc, v.mainTc) : undefined;
  const view = viewFor(v.tc, v.h, v.entry?.review ?? null);
  if (onTrain) {
    // a habit's deep link runs once: the address goes back to #train, so a reload shows Train home
    if (route) window.history.replaceState(null, '', '#train');
    // don't interrupt a drill in progress when the review finishes in the background
    if (!route && sameView && document.querySelector('.drill')) return pending;
    leaveTrain();
    leaveViewer();
    leaveWrapped();
    gamesShown = '';
    app.innerHTML = `<main>${header({ site, name, h: v.all }, 'train')}${v.bar}<div id="train-root"></div></main>`;
    bindHeader(site, name);
    revealTc();
    const reviewTc = v.reviewTc;
    void renderTrain({
      site, name, h: view.h, games,
      get review() {
        const e = current?.name === name && reviewTc ? current.reviews.get(reviewTc) : undefined;
        return viewFor(v.tc, v.h, e?.review ?? null).review;
      },
      engine: getEngine, root: document.getElementById('train-root') as HTMLElement,
      isCurrent: () => id === runId && hashTab(location.hash) === '#train' && current?.name === name,
    }, route);
    return pending;
  }
  leaveTrain(); // leaving Train mid-drill: destroy its board / sparring engine
  leaveViewer();
  leaveWrapped();
  gamesShown = '';
  const scrollY = window.scrollY;
  const season = wrappedSeason();
  const banner = season && buildWrapped(games, season) ? wrappedBanner(season) : '';
  const fairPlay = fairPlayNote(site, fp, excluded);
  app.innerHTML = `<main>${renderReport({ site, name, h: view.h, hAll: v.all, review: view.review, tc: v.tc, tcBar: v.bar, banner, fairPlay })}</main>`;
  installToc(app);
  if (view.review || samePlayer) window.scrollTo({ top: scrollY });
  if (v.entry && v.entry.review === null && v.entry.games === games.length) noReviewNote();
  bindHeader(site, name);
  bindJumps();
  bindShare(site, name, view.h, view.review);
  bindFairPlay(site, name);
  bindUpsell();
  if (!samePlayer) track('report_viewed');
  revealTc();
  void fillCompare(() => id === runId, site, name, games, v.tc, current.reviews);
  maybeTour();
  return pending;
}

/** The report's Share button: a card image in the report's look, plus a link that opens this report. */
function bindShare(site: Source, name: string, h: ReturnType<typeof history>, review: Review | null) {
  document.getElementById('challenge')?.addEventListener('click', async () => {
    const msg = await shareChallenge(headline(pickHabits(h, review?.patterns ?? null, 3, review?.think ?? null)));
    if (msg) toast(msg);
  });
  const btn = document.getElementById('share') as HTMLButtonElement | null;
  btn?.addEventListener('click', async () => {
    const tt = h.timeTrouble[h.mainTimeClass];
    const clock = tt && tt.hitUnder10s >= 10;
    const habits = pickHabits(h, review?.patterns ?? null, 3, review?.think ?? null);
    btn.disabled = true;
    try {
      const msg = await shareReport(cardLines({
        name, site, timeClass: h.mainTimeClass, games: clock ? tt.games : h.total, headline: headline(habits),
        low: clock ? tt.scoreWhenLow : null, notLow: clock ? tt.scoreWhenNot : null,
      }), site, name);
      if (msg) toast(msg);
    } catch (e) {
      console.error('Sharing failed', e);
      toast('Couldn’t make the card in this browser. You can still copy the address bar link.');
    } finally {
      btn.disabled = false;
    }
  });
}

/** The fair-play note: leave those games out of the numbers (or count them again), or list them. */
function bindFairPlay(site: Source, name: string) {
  document.getElementById('fp-toggle')?.addEventListener('click', () => {
    writeExclude(site, name, !readExclude(site, name));
    if (current) show(current.site, current.name, current.games);
    document.getElementById('fair-play')?.scrollIntoView({ block: 'center' });
  });
  document.querySelector('.fp-see')?.addEventListener('click', () => showFlaggedGames());
}

/**
 * Official fair-play verdicts on this player's opponents: what this browser already knows first (no network),
 * then a background check of anyone new or stale. Redraws Report or the Games list only if the answer changed.
 */
async function fairPlayCheck(id: number, site: Source, name: string, games: Game[], network: boolean) {
  const live = () => id === runId && current?.site === site && current.name === name;
  const apply = (flags: Set<string>) => {
    if (!live() || !current) return;
    const before = current.flagged;
    if (flags.size === before.size && [...flags].every((f) => before.has(f))) return;
    current.flagged = flags;
    // never redraw over a game being stepped through, a drill, or the year in chess
    const h = location.hash;
    if (document.querySelector('.drill, .vw-main, .wr-track')) return;
    if (h === '' || h.startsWith('#report') || h === '#games' || h.startsWith('#games?')) { gamesShown = ''; show(current.site, current.name, current.games); }
  };
  try {
    apply(await knownFlags(site, games));
    if (!network || !navigator.onLine) return;
    apply(await checkOpponents(site, games, { isCurrent: live }));
  } catch (e) {
    console.warn('Fair-play check unavailable', e);
  }
}

const excludeKey = (site: Source, name: string) => `cc:fpx:${site}:${name.toLowerCase()}`;

function readExclude(site: Source, name: string): boolean {
  try { return localStorage.getItem(excludeKey(site, name)) === '1'; } catch { return false; }
}

function writeExclude(site: Source, name: string, on: boolean) {
  try { if (on) localStorage.setItem(excludeKey(site, name), '1'); else localStorage.removeItem(excludeKey(site, name)); } catch { /* private mode: not remembered */ }
}

/** In-page links ("See all fixes") scroll instead of changing the hash, which would re-render the report. */
function bindJumps() {
  document.querySelectorAll<HTMLAnchorElement>('a[data-jump]').forEach((a) => a.addEventListener('click', (e) => {
    const target = document.getElementById(a.dataset.jump ?? '');
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }));
}

function bindHeader(site: Source, name: string) {
  const acct = currentAccount();
  const btn0 = document.getElementById('acct-btn');
  if (btn0) { btn0.textContent = !acct.user ? 'Sign in' : acct.pro ? 'Pro' : 'Account'; btn0.classList.toggle('is-pro', acct.pro); }
  void refreshDueBadge(site, name).catch((e) => console.warn('Due count unavailable', e));
  bindPlayerMenu();
  const btn = document.getElementById('settings-btn');
  const pop = document.getElementById('settings-pop') as HTMLFormElement | null;
  if (btn && pop) {
    btn.addEventListener('click', () => {
      pop.hidden = !pop.hidden;
      btn.setAttribute('aria-expanded', String(!pop.hidden));
      if (!pop.hidden) pop.querySelector<HTMLElement>('input, select, button')?.focus();
    });
    pop.addEventListener('submit', (e) => e.preventDefault());
    // new pieces or coordinates: draw the current screen again (colours apply on their own)
    bindSettings(pop, () => {
      if (!current || document.querySelector('.drill')) return;
      gamesShown = ''; // a settings change is a deliberate redraw, not a background refresh
      show(current.site, current.name, current.games);
    });
  }
  if (isDemo(site, name)) markDemo();
  else document.getElementById('refresh')?.addEventListener('click', () => void start(site, name, true));
  document.getElementById('restart')?.addEventListener('click', () => { setPicking(true); history_replace(''); landing(); });
}

/** The example report: a banner under the header, and nothing that would ask a chess site about it. */
function markDemo() {
  document.getElementById('refresh')?.remove();
  document.getElementById('share')?.remove();
  document.getElementById('challenge')?.remove();
  document.querySelector('header.top')?.insertAdjacentHTML('afterend', demoBanner());
  document.getElementById('demo-own')?.addEventListener('click', () => { setPicking(true); landing(); });
}

function history_replace(hash: string) {
  window.history.replaceState(null, '', hash ? `#${hash}` : location.pathname);
}

function stopEngine() {
  runId++;
  engine?.terminate();
  engine = null;
}

interface Prefs { site: Source; name: string }

function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem('cc:last') ?? '{}');
    return { site: p.site === 'lichess' ? 'lichess' : 'chesscom', name: typeof p.name === 'string' ? p.name : '' };
  } catch {
    return { site: 'chesscom', name: '' };
  }
}

function writePrefs(p: Prefs) {
  try { localStorage.setItem('cc:last', JSON.stringify(p)); } catch { /* private mode: nothing to remember */ }
}

/** Set when the user asked for the start screen, so a reload this session doesn't jump back into a report. */
function setPicking(on: boolean) {
  try { if (on) sessionStorage.setItem('cc:pick', '1'); else sessionStorage.removeItem('cc:pick'); } catch { /* storage unavailable */ }
}

function isPicking(): boolean {
  try { return sessionStorage.getItem('cc:pick') === '1'; } catch { return false; }
}

/** Returning visitors go straight to their last report, from this browser's cache. */
async function boot() {
  const acct = ACCOUNTS ? accountPageFor(location.hash) : null;
  if (acct) { showAccount(acct); return; }
  const page = pageFor(location.hash);
  if (page) { showPage(page); return; }
  // a shared report link opens that player's report (their games are public)
  const shared = parseShareHash(location.hash);
  if (shared) {
    history_replace(shared.wrapped ? 'wrapped' : 'report');
    writePrefs(shared);
    setPicking(false);
    void start(shared.site, shared.name, false);
    return;
  }
  if (location.hash === '#demo') { void startDemo(); return; }
  if (location.hash === '#scout') { showScout(); return; }
  if (!isAppRoute(location.hash)) { notFound(); return; }
  // reloaded (or came back from About) while looking at the example report
  if (location.hash && inDemoSession()) { void startDemo(); return; }
  const last = readPrefs();
  if ((hashTab(location.hash) === '#report' || location.hash === '#wrapped' || location.hash === '#today' || location.hash.startsWith('#train') || location.hash.startsWith('#games')) && validName(last.name)) {
    void start(last.site, last.name, false);
    return;
  }
  if (!isPicking()) {
    const p = (await recentPlayers(last)).find((x) => validName(x.name));
    if (p) {
      writePrefs({ site: p.site, name: p.name });
      void start(p.site, p.name, false);
      return;
    }
  }
  landing();
}

// synced progress can arrive after Train home was drawn: redraw it (never in the middle of a drill)
window.addEventListener('cc:train-merged', (e) => {
  const { site, name } = (e as CustomEvent<{ site: Source; name: string }>).detail;
  if (!current || current.site !== site || current.name.toLowerCase() !== name.toLowerCase()) return;
  if (hashTab(location.hash) !== '#train' || document.querySelector('.drill')) return;
  show(current.site, current.name, current.games);
});

applyBoardPrefs();
fillFooter();
installShortcuts();
installPalette(() => (current ? { games: current.games } : null));
initObservability();
installSync();
void initAccounts();
// the header's account button follows sign-in and plan
onAccount((a) => {
  for (const el of document.querySelectorAll<HTMLAnchorElement>('#acct-btn')) {
    el.textContent = !a.user ? 'Sign in' : a.pro ? 'Pro' : 'Account';
    el.classList.toggle('is-pro', a.pro);
  }
});
void boot();
