import '@fontsource-variable/archivo/standard.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './styles.css';
import './report/report.css';
import './review/review.css';
import './train/feedback.css';
import './account/account.css';
import type { Game, Source } from './types';
import { deepReview, history, loadGames, pickForReview, recentPlayers, rememberPlayer, forgetPlayer, LICHESS_MAX, type Loaded, type Review } from './pipeline';
import { isStale, timeAgo, type PlayerEntry } from './players';
import { renderReport, reviewProgressHtml, header, SITE_NAME } from './report/render';
import { renderTrain, ensureDeck, refreshDueBadge } from './train/view';
import { leaveTrain } from './train/drills';
import { leaveViewer, renderViewer } from './review/viewer';
import { renderGames } from './review/games-view';
import { parseGamesRoute } from './review/route';
import { applyBoardPrefs, bindSettings } from './review/settings';
import { boardHtml } from './report/board';
import { createBrowserEngine } from './engine/browser';
import type { UciEngine } from './engine/uci';
import { UserNotFoundError, SiteError, checkUsername } from './ingest/common';
import { esc, int } from './report/format';
import { parseTrainRoute } from './report/actions';
import { pageFor, renderPage, type PageId } from './pages';
import { initObservability } from './observe';
import { ACCOUNTS, currentAccount, initAccounts, onAccount } from './account/session';
import { installSync } from './account/sync';
import { accountPageFor, renderAccountPage, type AccountPage } from './account/views';
import { cardLines, parseShareHash, shareReport } from './report/share';
import { pickHabits, headline } from './report/habits';

const app = document.getElementById('app') as HTMLElement;
let engine: UciEngine | null = null;
let runId = 0;
/** the player whose report is on screen, for tab switches */
let current: { site: Source; name: string; games: Game[]; review: Review | null } | null = null;

const getEngine = () => (engine ??= createBrowserEngine());

/** About / Privacy, over whatever was on screen; "Back" returns to it. */
function showPage(id: PageId) {
  leaveTrain();
  leaveViewer();
  gamesShown = '';
  app.innerHTML = `<main>${renderPage(id)}</main>`;
  window.scrollTo({ top: 0 });
  app.querySelector('[data-back]')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (current) { history_replace('report'); show(current.site, current.name, current.games, current.review); } else landing();
  });
}

/** Account and Pricing, over whatever was on screen; "Back" returns to it. */
let leaveAccount: (() => void) | null = null;
function showAccount(page: AccountPage) {
  leaveTrain();
  leaveViewer();
  gamesShown = '';
  leaveAccount?.();
  window.scrollTo({ top: 0 });
  leaveAccount = renderAccountPage(app, page, () => {
    leaveAccount?.();
    leaveAccount = null;
    if (current) { history_replace('report'); show(current.site, current.name, current.games, current.review); return; }
    // opened straight on this page (a magic-link sign-in lands here): go back to the last player, like a fresh visit
    history_replace('');
    void boot();
  });
}

window.addEventListener('hashchange', () => {
  const acct = ACCOUNTS ? accountPageFor(location.hash) : null;
  if (acct) { showAccount(acct); return; }
  leaveAccount?.();
  leaveAccount = null;
  const page = pageFor(location.hash);
  if (page) { showPage(page); return; }
  const shared = parseShareHash(location.hash);
  if (shared) {
    history_replace('report');
    writePrefs(shared);
    void start(shared.site, shared.name, false);
    return;
  }
  if (current) { show(current.site, current.name, current.games, current.review); return; }
  // no player on screen yet (the app was opened on Account, About…): a report/train/games link resumes the last one
  if (/^#(report|train|games)/.test(location.hash)) void boot();
});

const DEMO_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 8';

function landing(error = '') {
  leaveTrain();
  leaveViewer();
  current = null;
  stopEngine();
  if (location.hash) history_replace('');
  const last = readPrefs();
  app.innerHTML = `
  <main class="band landing"><div class="wrap hero">
    <div>
      <h1>Find the habits that cost you games.</h1>
      <p class="lead">Type your username. We read your whole game history, check your recent games with Stockfish right here in your browser, and show you the three things worth fixing, with your own positions.</p>
      <form id="go" class="go" novalidate>
        <fieldset class="site"><legend class="sr">Site</legend>
          <label><input type="radio" name="site" value="chesscom" ${last.site !== 'lichess' ? 'checked' : ''}><span>chess.com</span></label>
          <label><input type="radio" name="site" value="lichess" ${last.site === 'lichess' ? 'checked' : ''}><span>Lichess</span></label>
        </fieldset>
        <label for="username" class="sr">Username</label>
        <div class="row"><input id="username" name="username" autocomplete="username" spellcheck="false" autocapitalize="off" required placeholder="Your username" value="${esc(last.name)}"><button type="submit">Analyze my games</button></div>
        <p class="err" role="alert">${esc(error)}</p>
      </form>
      <div id="recent" class="recent"></div>
      ${ACCOUNTS ? '<p class="small"><a href="#account">Sign in</a> to keep your training in sync across devices (Pro).</p>' : ''}
      <p class="small mut">Free. No sign-up. Your games are public on chess.com and Lichess; nothing is stored anywhere but this browser.</p>
    </div>
    <div class="demo">${boardHtml(DEMO_FEN, 'white', { played: ['d2', 'f1'], best: ['e3', 'e4'] }, 'Example position')}</div>
  </div></main>`;
  const form = document.getElementById('go') as HTMLFormElement;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const site: Source = fd.get('site') === 'lichess' ? 'lichess' : 'chesscom';
    const name = String(fd.get('username') ?? '').trim();
    try {
      checkUsername(name);
    } catch (err) {
      (form.querySelector('.err') as HTMLElement).textContent = (err as Error).message;
      return;
    }
    open(site, name);
  });
  (document.getElementById('username') as HTMLInputElement).focus();
  void fillRecent(last);
}

/** Open a player chosen on the start screen. */
function open(site: Source, name: string) {
  writePrefs({ site, name });
  setPicking(false);
  void start(site, name, false);
}

/** "Continue" cards for players already saved in this browser. */
async function fillRecent(last: Prefs) {
  const list = (await recentPlayers(last)).filter((p) => validName(p.name));
  const slot = document.getElementById('recent');
  if (!slot?.isConnected || !list.length) return;
  slot.innerHTML = `<h2 class="recent-h">Continue where you left off</h2>
    <ul class="players">${list.map((p, i) => playerCard(p, i)).join('')}</ul>`;
  slot.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => b.addEventListener('click', () => {
    const p = list[Number(b.dataset.open)];
    open(p.site, p.name);
  }));
  slot.querySelectorAll<HTMLButtonElement>('[data-rm]').forEach((b) => b.addEventListener('click', async () => {
    const p = list[Number(b.dataset.rm)];
    if (!confirm(`Remove ${p.name} from this browser? Their saved games, review and training progress will be deleted.`)) return;
    await forgetPlayer(p.site, p.name);
    if (readPrefs().name.toLowerCase() === p.name.toLowerCase()) writePrefs({ site: p.site, name: '' });
    slot.innerHTML = '';
    void fillRecent(readPrefs());
  }));
}

function playerCard(p: PlayerEntry, i: number): string {
  return `<li class="player">
    <button type="button" class="player-open" data-open="${i}">
      <strong>${esc(p.name)}</strong>
      <span class="small mut">${SITE_NAME[p.site]} · ${int(p.games)} games · updated ${timeAgo(p.fetchedAt)}</span>
    </button>
    <button type="button" class="ghost player-rm" data-rm="${i}" aria-label="Remove ${esc(p.name)} and their saved data">Remove</button>
  </li>`;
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
    landing(msg);
    return;
  }
  if (id !== runId) return;
  if (!loaded.games.length) {
    landing(`No finished standard games found for ${name}.`);
    return;
  }
  void rememberPlayer(site, name, loaded);
  show(site, name, loaded.games, null);
  await runReview(id, site, name, loaded.games);
  // shown from this browser's cache: now quietly ask the site for anything played since
  if (id === runId && loaded.fromCache && isStale(loaded.fetchedAt)) await topUp(id, site, name, loaded.games.length);
}

/** Deep review (incremental: only games not reviewed before go to the engine), then the Train deck. */
async function runReview(id: number, site: Source, name: string, games: Game[]) {
  const h = history(games);
  const pick = pickForReview(games, h);
  if (!pick.length) {
    const slot = document.getElementById('review-slot');
    if (slot) slot.innerHTML = '<div class="wrap"><p class="mut">Not enough recent games with moves to run a deep review.</p></div>';
    return;
  }
  try {
    const review = await deepReview(site, name, pick, getEngine(), (p) => {
      if (id !== runId) return;
      const el = document.getElementById('review-progress');
      if (!el) return;
      const { pct, text } = reviewProgressHtml(p);
      document.getElementById('review-steps')?.setAttribute('data-phase', p.phase);
      (el.querySelector('i') as HTMLElement).style.width = `${pct}%`;
      (el.querySelector('p') as HTMLElement).textContent = text;
    }, () => id !== runId);
    if (review && id === runId) {
      show(site, name, games, review);
      // get the Train deck ready in the background so the tab opens instantly
      const r = h.monthly.map((m) => m.ratings[h.mainTimeClass]).filter(Boolean).at(-1) ?? 1200;
      ensureDeck(site, name, review, getEngine, r).catch((e) => console.warn('Background deck build failed', e));
    }
  } catch (e) {
    console.error('Deep review failed', e);
    const slot = document.getElementById('review-slot');
    if (slot && id === runId) slot.innerHTML = '<div class="wrap"><p class="err">The engine couldn’t finish in this browser. The history report above is still complete.</p></div>';
  }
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
  if (current) current = { ...current, games: loaded.games };
  toast(`${int(added)} new ${added === 1 ? 'game' : 'games'} since your last visit. Updating your report…`);
  await runReview(id, site, name, loaded.games);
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

function show(site: Source, name: string, games: Game[], review: Review | null) {
  const onTrain = location.hash === '#train' || location.hash.startsWith('#train/');
  const route = parseTrainRoute(location.hash);
  const gamesRoute = parseGamesRoute(location.hash);
  const samePlayer = current?.site === site && current?.name === name;
  const sameView = samePlayer && onTrain;
  current = { site, name, games, review };
  const h = history(games);
  const id = runId;
  if (gamesRoute) {
    // a review finishing in the background mustn't yank someone out of the game they're stepping through;
    // navigating to another game or to the list (a different key) always renders
    const key = gamesRoute.view === 'list' ? 'list' : gamesRoute.id;
    if (samePlayer && key === gamesShown && document.querySelector('.vw-main, .drill, .glist')) return;
    gamesShown = key;
    leaveTrain();
    leaveViewer();
    app.innerHTML = `<main>${header({ site, name, h }, 'games')}<div id="games-root"></div></main>`;
    bindHeader(site, name);
    const gctx = {
      site, name, h, games,
      get review() { return current?.name === name ? current.review : review; },
      engine: getEngine, root: document.getElementById('games-root') as HTMLElement,
      isCurrent: () => id === runId && location.hash.startsWith('#games') && current?.name === name,
    };
    const game = gamesRoute.view === 'game' ? games.find((g) => g.id === gamesRoute.id) : undefined;
    if (game && gamesRoute.view === 'game') void renderViewer(gctx, game, gamesRoute.ply, () => { location.hash = '#games'; });
    else void renderGames(gctx);
    return;
  }
  if (onTrain) {
    // a habit's deep link runs once: the address goes back to #train, so a reload shows Train home
    if (route) window.history.replaceState(null, '', '#train');
    // don't interrupt a drill in progress when the review finishes in the background
    if (!route && sameView && document.querySelector('.drill')) return;
    leaveTrain();
    leaveViewer();
    gamesShown = '';
    app.innerHTML = `<main>${header({ site, name, h }, 'train')}<div id="train-root"></div></main>`;
    bindHeader(site, name);
    void renderTrain({
      site, name, h, games,
      get review() { return current?.name === name ? current.review : review; },
      engine: getEngine, root: document.getElementById('train-root') as HTMLElement,
      isCurrent: () => id === runId && location.hash === '#train' && current?.name === name,
    }, route);
    return;
  }
  leaveTrain(); // leaving Train mid-drill: destroy its board / sparring engine
  leaveViewer();
  gamesShown = '';
  const scrollY = window.scrollY;
  app.innerHTML = `<main>${renderReport({ site, name, h, review })}</main>`;
  if (review) window.scrollTo({ top: scrollY });
  bindHeader(site, name);
  bindSignup();
  bindJumps();
  bindShare(site, name, h, review);
}

/** The report's Share button: a card image in the report's look, plus a link that opens this report. */
function bindShare(site: Source, name: string, h: ReturnType<typeof history>, review: Review | null) {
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
  const btn = document.getElementById('settings-btn');
  const pop = document.getElementById('settings-pop') as HTMLFormElement | null;
  if (btn && pop) {
    btn.addEventListener('click', () => { pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', String(!pop.hidden)); });
    pop.addEventListener('submit', (e) => e.preventDefault());
    // new pieces or coordinates: draw the current screen again (colours apply on their own)
    bindSettings(pop, () => {
      if (!current || document.querySelector('.drill')) return;
      gamesShown = ''; // a settings change is a deliberate redraw, not a background refresh
      show(current.site, current.name, current.games, current.review);
    });
  }
  document.getElementById('refresh')?.addEventListener('click', () => void start(site, name, true));
  document.getElementById('restart')?.addEventListener('click', () => { setPicking(true); history_replace(''); landing(); });
}

function history_replace(hash: string) {
  window.history.replaceState(null, '', hash ? `#${hash}` : location.pathname);
}

function bindSignup() {
  const form = document.getElementById('signup') as HTMLFormElement | null;
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('email') as HTMLInputElement;
    const msg = document.getElementById('signup-msg') as HTMLElement;
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      msg.textContent = 'That email doesn’t look right.';
      return;
    }
    saveSignup(email);
    msg.textContent = 'Saved on this device. (Preview build: sign-ups are not sent anywhere yet.)';
    form.reset();
  });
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

/** Integration point for the real sign-up endpoint (chosen at deploy time). */
function saveSignup(email: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem('cc:signups') ?? '[]');
    if (!list.includes(email)) list.push(email);
    localStorage.setItem('cc:signups', JSON.stringify(list));
  } catch (e) {
    console.warn('Could not save sign-up locally', e);
  }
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
    history_replace('report');
    writePrefs(shared);
    setPicking(false);
    void start(shared.site, shared.name, false);
    return;
  }
  const last = readPrefs();
  if ((location.hash === '#report' || location.hash.startsWith('#train') || location.hash.startsWith('#games')) && validName(last.name)) {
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
  if (location.hash !== '#train' || document.querySelector('.drill')) return;
  show(current.site, current.name, current.games, current.review);
});

applyBoardPrefs();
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
