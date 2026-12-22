/** About / FAQ and Privacy: plain pages, reachable from the footer without loading a player. */
import { OBSERVE } from './observe';
import { ACCOUNTS } from './account/session';

export type PageId = 'about' | 'privacy';

export function pageFor(hash: string): PageId | null {
  return hash === '#about' ? 'about' : hash === '#privacy' ? 'privacy' : null;
}

const back = '<a class="link" href="#" data-back>← Back</a>';

function about(): string {
  const faq: [string, string][] = [
    ['Is it free?', 'Yes. The report, the deep review of your last 50 games, and all the training run in your browser, so there is no server cost per player.'],
    ['Where do my games go?', 'Nowhere but this browser. They are read from chess.com or Lichess (they are public there) and saved in this browser so your next visit is instant. See the privacy page.'],
    ['Why does the first visit take a minute or two?', 'Stockfish checks every move of your last 50 games right here in your browser. That is saved, so after the first time only new games are checked.'],
    ['Why only my last 1,000 Lichess games?', 'Lichess sends about 20 games a second to anonymous apps, so the first load stops at your most recent 1,000. Later visits add your new games.'],
    ['How is accuracy calculated?', 'With Lichess’s published formula: how much of your winning chances each move kept, averaged so that one blunder in a quiet game still shows.'],
    ['What do the move grades mean?', 'Best, Great (the only move that held), Excellent and Good, then Inaccuracy, Mistake and Blunder by how much winning chance a move gave away, and Miss when you answered an opponent’s blunder with an error of your own. There is no “Brilliant”: it can’t be called reliably.'],
    ['Does it work offline?', 'Once you have opened it, yes: your saved report, your games and the training you have used work without a connection. Add it to your home screen to use it like an app.'],
  ];
  return `<section class="band"><div class="wrap narrow page">
    ${back}
    <h1>About Chess Coach</h1>
    <p class="lead">Chess Coach reads your chess.com or Lichess history, finds the habits that cost you the most points, and trains them with positions from your own games.</p>
    <h2>Questions</h2>
    <dl class="faq">${faq.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join('')}</dl>
    <h2>Credits and licences</h2>
    <ul class="credits">
      <li><strong>Stockfish 19</strong> chess engine, GPL-3.0, compiled to WebAssembly by stockfish.js. It runs as a separate worker; its licence text ships with it at <a href="/engine/COPYING.txt">/engine/COPYING.txt</a>, and the source is at <a href="https://github.com/official-stockfish/Stockfish" rel="noopener" target="_blank">github.com/official-stockfish/Stockfish</a> and <a href="https://github.com/nmrugg/stockfish.js" rel="noopener" target="_blank">github.com/nmrugg/stockfish.js</a>.</li>
      <li><strong>Puzzles</strong> from the Lichess puzzle database, and <strong>opening names</strong> from lichess-org/chess-openings, both CC0.</li>
      <li><strong>Endgame checks</strong> by the Lichess tablebase API.</li>
      <li><strong>Pieces</strong> by Cburnett and Rfc1394 (Wikimedia Commons), CC BY-SA 3.0, as adapted by cm-chessboard.</li>
      <li><strong>Board</strong>: cm-chessboard by Stefan Haack, MIT. <strong>Rules</strong>: chess.js, BSD-2-Clause. <strong>Spaced repetition</strong>: ts-fsrs, MIT.</li>
      <li><strong>Fonts</strong>: Archivo, Atkinson Hyperlegible Next, JetBrains Mono and DSEG7 Classic, all SIL Open Font License 1.1.</li>
      <li>Not affiliated with chess.com or Lichess.</li>
    </ul>
  </div></section>`;
}

function privacy(): string {
  const sent = [
    OBSERVE.analytics ? '<li><strong>Page counts</strong> (Plausible): which pages are opened, with no cookies and no personal data. Usernames and game ids are removed from page addresses before anything is sent.</li>' : '',
    OBSERVE.errors ? '<li><strong>Error reports</strong> (Sentry), when something breaks: the error and the page it happened on, with usernames, game ids, cookies, headers and query strings removed.</li>' : '',
  ].filter(Boolean);
  return `<section class="band"><div class="wrap narrow page">
    ${back}
    <h1>Privacy</h1>
    <p class="lead">Short version: your games ${ACCOUNTS ? 'stay in your browser; your training syncs only if you choose Pro' : 'and your training stay in your browser'}.</p>
    <h2>What happens when you type a username</h2>
    <p>Your browser asks chess.com or Lichess for that player’s public games, directly. The app has no server of its own in between, so we never see the username or the games.</p>
    <h2>What is stored, and where</h2>
    <p>Games, the Stockfish review, your training progress and your settings are saved in this browser (IndexedDB and local storage) so your next visit is instant. Nothing is sent anywhere else. Remove a player from the start screen to delete everything saved for them, or clear this site’s data in your browser.</p>
    <p>The email form on the report is a preview: an address you type is kept in this browser only and is not sent anywhere.</p>
    <h2>What leaves your browser</h2>
    <ul>
      <li>Requests to chess.com or Lichess for public games, and to the Lichess tablebase when you play an endgame drill.</li>
      ${sent.length ? sent.join('') : '<li>Nothing else. This version sends no analytics and no error reports.</li>'}
    </ul>
    ${ACCOUNTS ? `<h2>If you sign in</h2>
    <p>Signing in is optional. If you do, your email address is kept by our account provider (Supabase) to send you sign-in links. With Pro, your training progress (cards, puzzle rating, streak) is stored with your account so it syncs between your devices; your games and reviews still stay in your browser. Delete your synced progress from your account page at any time.</p>
    <p>Payments are handled by Stripe: we never see or store your card details, only whether your Pro subscription is active. If you turn on the weekly email, it is sent through our email provider with a one-click unsubscribe link.</p>` : ''}
    <p class="small mut">${ACCOUNTS ? 'Signing in uses a browser storage entry to keep you signed in; nothing else is stored for tracking.' : 'No cookies are used.'} No advertising, no tracking across sites, nothing sold.</p>
  </div></section>`;
}

export function renderPage(id: PageId): string {
  return id === 'about' ? about() : privacy();
}
