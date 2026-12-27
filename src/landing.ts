/**
 * The start screen for someone without a player open: the username form first (still the one primary action),
 * then what they'd get, how it works and the common questions, with an example report for anyone not ready to
 * type a username.
 */
import type { Source } from './types';
import { checkUsername } from './ingest/common';
import { OTHER_SITE, parseProfileInput } from './ingest/profile';
import { boardHtml } from './report/board';
import { esc, int } from './report/format';
import { SITE_NAME } from './report/render';
import { timeAgo, type PlayerEntry } from './players';
import { faqItems, HOW_STEPS } from './pages';
import { ACCOUNTS } from './account/session';
import { siteHeader } from './shell';

export interface LandingOpts {
  error: string;
  /** the player that wasn't found, so the error can offer the other site */
  notFound?: { site: Source; name: string };
  last: { site: Source; name: string };
  /** the year a "your year in chess" link points at, in season */
  season: number | null;
  onOpen: (site: Source, name: string, opts?: { wrapped?: boolean }) => void;
  recent: () => Promise<PlayerEntry[]>;
  onForget: (p: PlayerEntry) => Promise<void>;
}

const DEMO_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 8';

/** What you get, each with a screenshot of the example report (tools/landing-shots.ts takes them). */
const GETS: readonly [string, string, string, string][] = [
  ['Your clock, your openings, your streaks',
    'Your whole history, read in seconds: where your rating leaks, which openings score for you, and how you play when the clock runs low.',
    'report', 'The report: a clock poster showing how a player scores with under ten seconds left, against the rest of the time'],
  ['The moments that decided your games',
    'Stockfish checks your recent games right here in your browser and stops at the moves that changed the result, with the idea you missed in plain words.',
    'moment', 'A key moment in a game: the board, the move played, the better move and a short explanation'],
  ['Drills built from your own mistakes',
    'Each mistake becomes a card you replay until it sticks, alongside puzzles, endgames and openings matched to what you get wrong.',
    'drill', 'A training drill: a position from the player’s own game, asking for the better move'],
];

function hero(o: LandingOpts): string {
  const other = o.notFound ? OTHER_SITE[o.notFound.site] : null;
  return `<section class="band landing"><div class="wrap hero">
    <div>
      <h1>Find the habits that cost you games.</h1>
      <p class="lead">Type your username. We read your whole game history, check your recent games with Stockfish right here in your browser, and show you the three things worth fixing, with your own positions.</p>
      <form id="go" class="go" novalidate>
        <fieldset class="site"><legend class="sr">Site</legend>
          <label><input type="radio" name="site" value="chesscom" ${o.last.site !== 'lichess' ? 'checked' : ''}><span>chess.com</span></label>
          <label><input type="radio" name="site" value="lichess" ${o.last.site === 'lichess' ? 'checked' : ''}><span>Lichess</span></label>
        </fieldset>
        <label for="username" class="sr">Username or profile link</label>
        <div class="row"><input id="username" name="username" autocomplete="username" spellcheck="false" autocapitalize="off" required placeholder="Username or profile link" value="${esc(o.last.name)}"><button type="submit">Analyze my games</button></div>
        <p class="err" role="alert">${esc(o.error)}${other ? ` <button type="button" class="link" id="try-other">Try ${SITE_NAME[other]} instead</button>` : ''}</p>
        <p class="small mut" id="go-note" aria-live="polite"></p>
        ${o.season ? `<p class="small"><button type="button" class="link" id="go-wrapped">New: see your ${o.season} in chess →</button></p>` : ''}
      </form>
      <div id="recent" class="recent"></div>
      <p class="small"><a class="link" href="#demo" id="see-demo">See an example report</a> <span class="mut">· no username needed</span></p>
      ${ACCOUNTS ? '<p class="small"><a href="#account">Sign in</a> to keep your training in sync across devices (Pro).</p>' : ''}
      <p class="small mut">Free. No sign-up. Your games are public on chess.com and Lichess; nothing is stored anywhere but this browser.</p>
    </div>
    <div class="demo">${boardHtml(DEMO_FEN, 'white', { played: ['d2', 'f1'], best: ['e3', 'e4'] }, 'Example position')}</div>
  </div></section>`;
}

function sections(): string {
  const gets = GETS.map(([h, p, img, alt], i) => `<li class="lp-step">
      <span class="lp-n" aria-hidden="true">${i + 1}</span>
      <div class="lp-copy"><h3>${h}</h3><p>${p}</p></div>
      <figure class="lp-shot"><img src="${import.meta.env.BASE_URL}landing/${img}.jpg" alt="${alt}" width="1120" height="760" loading="lazy" decoding="async"></figure>
    </li>`).join('');
  const faq = faqItems().slice(0, 4);
  return `<section class="band alt lp-get" aria-labelledby="lp-get-h"><div class="wrap">
      <h2 id="lp-get-h">What you get in two minutes</h2>
      <ol class="lp-sheet">${gets}</ol>
      <p><a class="link" href="#demo">Open the example report</a> <span class="mut small">· real games from one player, names removed</span></p>
    </div></section>
    <section class="band lp-how" aria-labelledby="lp-how-h"><div class="wrap narrow">
      <h2 id="lp-how-h">How it works</h2>
      <ol class="lp-steps">${HOW_STEPS.map((x) => `<li>${x}</li>`).join('')}</ol>
      <p class="small mut">Private by design: the engine runs on your device, and your games never pass through a server of ours.</p>
    </div></section>
    ${ACCOUNTS ? `<section class="band alt lp-pro"><div class="wrap narrow">
      <h2>Free, with Pro when you want more</h2>
      <p>The report, the engine review and all the training are free. Pro adds a deeper review of more games, training synced across your devices and a weekly email of what changed.</p>
      <p><a class="link" href="#pricing">See Pro</a></p>
    </div></section>` : ''}
    <section class="band lp-faq" aria-labelledby="lp-faq-h"><div class="wrap narrow">
      <h2 id="lp-faq-h">Questions</h2>
      <dl class="faq">${faq.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join('')}</dl>
      <p><a class="link" href="#about">More questions</a></p>
    </div></section>
    <section class="band alt lp-end"><div class="wrap narrow">
      <h2>Your next game starts with your last one.</h2>
      <button type="button" id="lp-again">Find my habits</button>
    </div></section>`;
}

export function renderLanding(app: HTMLElement, o: LandingOpts): void {
  app.innerHTML = `${siteHeader()}<main>${hero(o)}${sections()}</main>`;
  const form = document.getElementById('go') as HTMLFormElement;
  const input = document.getElementById('username') as HTMLInputElement;
  const err = form.querySelector('.err') as HTMLElement;
  const note = document.getElementById('go-note') as HTMLElement;

  /** A pasted profile link becomes the username, and picks its site. */
  const readLink = () => {
    const p = parseProfileInput(input.value);
    if (!p.site) return;
    input.value = p.name;
    (form.querySelector(`input[name="site"][value="${p.site}"]`) as HTMLInputElement).checked = true;
    note.textContent = `Read ${p.name} from the ${SITE_NAME[p.site]} link.`;
  };
  input.addEventListener('input', readLink);

  /** The site and a valid username from the form, or null after showing why not. */
  const chosen = (): { site: Source; name: string } | null => {
    readLink();
    const fd = new FormData(form);
    const site: Source = fd.get('site') === 'lichess' ? 'lichess' : 'chesscom';
    const name = parseProfileInput(String(fd.get('username') ?? '')).name;
    try {
      checkUsername(name);
    } catch (e) {
      err.textContent = (e as Error).message;
      return null;
    }
    return { site, name };
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const c = chosen();
    if (c) o.onOpen(c.site, c.name);
  });
  document.getElementById('go-wrapped')?.addEventListener('click', () => {
    const c = chosen();
    if (!c) { input.focus(); return; }
    o.onOpen(c.site, c.name, { wrapped: true });
  });
  document.getElementById('try-other')?.addEventListener('click', () => {
    if (o.notFound) o.onOpen(OTHER_SITE[o.notFound.site], o.notFound.name);
  });
  document.getElementById('lp-again')?.addEventListener('click', () => {
    form.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    input.focus({ preventScroll: true });
  });
  input.focus();
  void fillRecent(o);
}

/** "Continue" cards for players already saved in this browser. */
async function fillRecent(o: LandingOpts) {
  const list = await o.recent();
  const slot = document.getElementById('recent');
  if (!slot?.isConnected || !list.length) return;
  slot.innerHTML = `<h2 class="recent-h">Continue where you left off</h2>
    <ul class="players">${list.map((p, i) => playerCard(p, i)).join('')}</ul>`;
  slot.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => b.addEventListener('click', () => {
    const p = list[Number(b.dataset.open)];
    o.onOpen(p.site, p.name);
  }));
  slot.querySelectorAll<HTMLButtonElement>('[data-rm]').forEach((b) => b.addEventListener('click', async () => {
    const p = list[Number(b.dataset.rm)];
    if (!confirm(`Remove ${p.name} from this browser? Their saved games, review and training progress will be deleted.`)) return;
    await o.onForget(p);
    slot.innerHTML = '';
    void fillRecent(o);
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
