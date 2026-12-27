/** About / FAQ and Privacy: plain pages, reachable from the footer without loading a player. */
import { OBSERVE } from './observe';
import { ACCOUNTS } from './account/session';
import { LEGAL, supportLink } from './legal';

export type PageId = 'about' | 'privacy' | 'terms';

export function pageFor(hash: string): PageId | null {
  return hash === '#about' ? 'about' : hash === '#privacy' ? 'privacy' : hash === '#terms' ? 'terms' : null;
}

const back = '<a class="link" href="#" data-back>← Back</a>';

/** The questions people ask most, shared by About and the landing page. */
export function faqItems(): [string, string][] {
  return [
    ['Is it free?', 'Yes. The report, the deep review of your last 50 games, and all the training run in your browser, so there is no server cost per player.'],
    ['Where do my games go?', 'Nowhere but this browser. They are read from chess.com or Lichess (they are public there) and saved in this browser so your next visit is instant. See the privacy page.'],
    ['Why does the first visit take a minute or two?', 'Stockfish checks every move of your last 50 games right here in your browser. That is saved, so after the first time only new games are checked.'],
    ['Why only my last 1,000 Lichess games?', 'Lichess sends about 20 games a second to anonymous apps, so the first load stops at your most recent 1,000. Later visits add your new games.'],
    ['How is accuracy calculated?', 'With Lichess’s published formula: how much of your winning chances each move kept, averaged so that one blunder in a quiet game still shows.'],
    ['What do the move grades mean?', 'Best, Great (the only move that held), Excellent and Good, then Inaccuracy, Mistake and Blunder by how much winning chance a move gave away, and Miss when you answered an opponent’s blunder with an error of your own. There is no “Brilliant”: it can’t be called reliably.'],
    ['How do I get in touch?', `Email ${supportLink()}. Bug reports and ideas are very welcome.`],
    ['Does it work offline?', 'Once you have opened it, yes: your saved report, your games and the training you have used work without a connection. Add it to your home screen to use it like an app.'],
  ];
}

/** How it works in three steps (About and the landing page). */
export const HOW_STEPS: readonly string[] = [
  '<strong>Type your username.</strong> Your browser downloads your public games straight from chess.com or Lichess. No sign-up, and no server of ours in between.',
  '<strong>Read your report.</strong> Your whole history gives the big picture in seconds: clock, openings, streaks. Meanwhile Stockfish checks every move of your last 50 games, right here in your browser.',
  '<strong>Fix one habit at a time.</strong> The report ranks what costs you the most points, and Train drills it with positions from your own games. Your progress is saved in this browser, so the next visit picks up where you left off.',
];

function about(): string {
  const faq = faqItems();
  return `<section class="band"><div class="wrap narrow page">
    ${back}
    <h1>About Chess Coach</h1>
    <p class="lead">Chess Coach reads your chess.com or Lichess history, finds the habits that cost you the most points, and trains them with positions from your own games.</p>
    <h2 id="how">How it works</h2>
    <ol class="credits">${HOW_STEPS.map((x) => `<li>${x}</li>`).join('')}</ol>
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
    <p>Games, the Stockfish review, your training progress and your settings are saved in this browser (IndexedDB and local storage) so your next visit is instant. Nothing is sent anywhere else. Remove a player from the start screen to delete everything saved for them, or use the buttons below.</p>
    <div class="data-box" id="your-data">
      <h2>Your data in this browser</h2>
      <p class="small">Download everything this site saved here as one file you can keep or inspect, or delete all of it.${ACCOUNTS ? ' Your account, if you have one, is deleted from your <a href="#account">account page</a>.' : ''}</p>
      <div class="row"><button type="button" class="ghost" id="data-export">Download my data</button><button type="button" class="ghost danger" id="data-delete">Delete everything in this browser</button></div>
      <p class="small mut" id="data-msg" role="status"></p>
    </div>
    <h2>What leaves your browser</h2>
    <ul>
      <li>Requests to chess.com or Lichess for public games, for your opponents’ public account status (to mark games against accounts the site closed for fair play), and to the Lichess tablebase when you play an endgame drill.</li>
      ${sent.length ? sent.join('') : '<li>Nothing else. This version sends no analytics and no error reports.</li>'}
    </ul>
    ${ACCOUNTS ? `<h2>If you sign in</h2>
    <p>Signing in is optional. If you do, your email address is kept by our account provider (Supabase) to send you sign-in links. With Pro, your training progress (cards, puzzle rating, streak) is stored with your account so it syncs between your devices; your games and reviews still stay in your browser. Delete your synced progress, or your whole account, from your account page at any time.</p>
    <p>Payments are handled by Stripe: we never see or store your card details, only whether your Pro subscription is active. If you turn on the weekly email, it is sent through our email provider with a one-click unsubscribe link.</p>` : ''}
    <h2>Questions</h2>
    <p>Email ${supportLink()}.</p>
    <p class="small mut">${ACCOUNTS ? 'Signing in uses a browser storage entry to keep you signed in; nothing else is stored for tracking.' : 'No cookies are used.'} No advertising, no tracking across sites, nothing sold.</p>
  </div></section>`;
}

function terms(): string {
  const pro = ACCOUNTS ? `<h2>Pro subscription</h2>
    <p>Pro costs the price shown on the <a href="#pricing">Pricing</a> page, billed monthly or yearly in US dollars through Stripe, and renews automatically until you cancel. Cancel any time from your account page: Pro stays on until the end of the period you paid for, and you won’t be charged again.</p>
    <h2>Refunds</h2>
    <p>Your first Pro subscription starts with a 7-day free trial. You’re charged when the trial ends unless you cancel before then, from your account page. One trial per person.</p>
    <p>If Pro isn’t for you, email ${supportLink()} within ${LEGAL.refundDays} days of your first Pro payment for a full refund. After that, payments are not refunded, but you can cancel at any time to stop the next renewal. If we ever end Pro, we’ll refund the unused part of your current period.</p>
    <h2>Your account</h2>
    <p>Keep access to your email account secure: anyone who can open it can sign in as you. You can delete your synced progress or your whole account from your account page; deleting the account cancels any subscription straight away.</p>` : '';
  return `<section class="band"><div class="wrap narrow page">
    ${back}
    <h1>Terms of use</h1>
    <p class="small mut">Last updated ${LEGAL.termsUpdated}.</p>
    <p class="lead">Chess Coach is run by ${LEGAL.seller}. By using it you agree to these terms. They are short on purpose.</p>
    <h2>What Chess Coach does</h2>
    <p>It reads public games from chess.com and Lichess, analyzes them with the Stockfish engine in your browser, and gives you a report and training. Engine analysis and the advice built from it are a guide, not a guarantee: they can be wrong, and results in your games are up to you.</p>
    ${pro}
    <h2>Fair use</h2>
    <p>Don’t use Chess Coach to break the rules of chess.com or Lichess (including getting help during a game you are playing), to overload their servers or ours, or to break the law. We may suspend accounts that do.</p>
    <h2>No warranty</h2>
    <p>Chess Coach is provided as it is, without warranties of any kind. To the extent the law allows, we are not liable for indirect or consequential losses, and our total liability is limited to what you paid us in the 12 months before the claim. Nothing here limits rights you have under consumer law that can’t be waived.</p>
    <h2>Changes</h2>
    <p>We may update these terms. If a change matters for Pro subscribers, we’ll say so in the app or by email before it applies.</p>
    <h2>Contact</h2>
    <p>${supportLink()}</p>
  </div></section>`;
}

export function renderPage(id: PageId): string {
  return id === 'about' ? about() : id === 'terms' ? terms() : privacy();
}

/** The Privacy page's "Your data" buttons: download everything as JSON, or delete it all (asks first). */
export function bindPage(id: PageId, root: ParentNode, onDeleted: () => void): void {
  if (id !== 'privacy') return;
  const msg = root.querySelector('#data-msg') as HTMLElement | null;
  root.querySelector('#data-export')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const { exportAllData, exportFilename } = await import('./account/data');
      const { downloadText } = await import('./review/export');
      downloadText(exportFilename(), JSON.stringify(await exportAllData(), null, 1), 'application/json');
      if (msg) msg.textContent = 'Downloaded.';
    } catch (err) {
      console.error('Data export failed', err);
      if (msg) msg.textContent = 'Couldn’t put the file together in this browser.';
    } finally {
      b.disabled = false;
    }
  });
  root.querySelector('#data-delete')?.addEventListener('click', async () => {
    if (!confirm('Delete every game, review, training card and setting saved in this browser? This can’t be undone.')) return;
    try {
      const { deleteAllLocalData } = await import('./account/data');
      await deleteAllLocalData();
      if (msg) msg.textContent = 'Deleted. Nothing from this site is saved in this browser now.';
      onDeleted();
    } catch (err) {
      console.error('Data delete failed', err);
      if (msg) msg.textContent = 'Couldn’t delete everything. Clear this site’s data in your browser settings instead.';
    }
  });
}
