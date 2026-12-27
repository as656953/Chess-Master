/**
 * The app shell: the brand mark that leads home, the slim header on pages without a player, the player menu, the
 * phone tab-bar icons, the footer links, the "page not found" screen, and the global keyboard shortcuts.
 */
import { ACCOUNTS } from './account/session';
import { LEGAL } from './legal';
import { esc } from './report/format';
import { paletteButton } from './palette/view';

/** The favicon's board-and-flag mark, drawn inline so it follows the page's colours exactly. */
const MARK = '<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="8" width="24" height="24" fill="#ebecd0"/><rect x="32" y="8" width="24" height="24" fill="#739552"/><rect x="8" y="32" width="24" height="24" fill="#739552"/><rect x="32" y="32" width="24" height="24" fill="#ebecd0"/><path d="M38 14v36" stroke="#1c1e16" stroke-width="3.6" stroke-linecap="round"/><path d="M39.5 15h14l-4 5.5 4 5.5h-14z" fill="#fa412d"/></svg>';

/** Logo and wordmark. `href` is the player's report inside the app, the start screen everywhere else. */
export function brand(href: string): string {
  return `<a class="brand" href="${esc(href)}" aria-label="Chess Coach, home">${MARK}<span class="brand-name">Chess Coach</span></a>`;
}

/** Header for screens without a player (start screen, About, Privacy, Terms, account pages). */
export function siteHeader(): string {
  return `<header class="band top site-top"><div class="wrap site-bar">${brand('#')}
    <nav class="site-links" aria-label="Site">${ACCOUNTS ? '<a href="#pricing">Pricing</a>' : ''}<a href="#about">How it works</a>${ACCOUNTS ? '<a href="#account">Sign in</a>' : ''}</nav>
  </div></header>`;
}

const ICONS = {
  today: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  games: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h16M12 4v16"/>',
  train: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
} as const;

/** Icon for a tab; shown only in the phone tab bar. */
export function tabIcon(id: keyof typeof ICONS): string {
  return `<svg class="tab-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[id]}</svg>`;
}

const CHEVRON = '<svg class="pm-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

/** The player menu: one button with the player's name; everything about the session lives behind it. */
export function playerMenu(name: string, meta: string): string {
  return `<div class="top-acts">${paletteButton()}<div class="pmenu">
    <button type="button" class="ghost pm-btn" id="pm-btn" aria-expanded="false" aria-controls="pm-list"><span class="pm-name">${esc(name)}</span>${CHEVRON}</button>
    <div class="pm-list" id="pm-list" hidden>
      <p class="pm-meta small mut">${meta}</p>
      <button type="button" class="pm-item" id="refresh">Refresh games</button>
      <button type="button" class="pm-item" id="restart">Switch player</button>
      <a class="pm-item" href="#scout">Scout an opponent</a>
      <button type="button" class="pm-item" id="settings-btn" aria-expanded="false" aria-controls="settings-pop">Board settings</button>
      <button type="button" class="pm-item pm-keys" data-keys>Keyboard shortcuts</button>
      ${ACCOUNTS ? '<a class="pm-item" href="#account" id="acct-btn">Sign in</a><a class="pm-item" href="#pricing">Pricing</a>' : ''}
    </div>
  </div></div>`;
}

/** Open and close the player menu: its button, Escape, and a click anywhere else. */
export function bindPlayerMenu(root: ParentNode = document): void {
  const btn = root.querySelector<HTMLButtonElement>('#pm-btn');
  const list = root.querySelector<HTMLElement>('#pm-list');
  if (!btn || !list) return;
  const set = (open: boolean) => { list.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', () => set(list.hidden === true));
  // choosing an item closes the menu (the settings panel opens under the header, outside it)
  list.addEventListener('click', (e) => { if ((e.target as Element).closest('.pm-item')) set(false); });
  const away = (e: Event) => {
    if (!btn.isConnected) { document.removeEventListener('click', away); document.removeEventListener('keydown', esc_); return; }
    if (!list.hidden && !(e.target as Element).closest('.pmenu')) set(false);
  };
  const esc_ = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !list.hidden) { set(false); btn.focus(); }
  };
  document.addEventListener('click', away);
  document.addEventListener('keydown', esc_);
  list.querySelector('[data-keys]')?.addEventListener('click', () => openShortcuts());
}

/** Footer links, from one place: How it works, Contact, Privacy, Terms, and Pricing when accounts are on. */
export function fillFooter(): void {
  const wrap = document.querySelector('.site-foot .wrap');
  if (!wrap) return;
  wrap.innerHTML = [
    '<a href="#about">How it works &amp; FAQ</a>',
    '<a href="/learn/">Guides</a>',
    ACCOUNTS ? '<a href="#pricing">Pricing</a>' : '',
    `<a href="mailto:${esc(LEGAL.supportEmail)}">Contact</a>`,
    '<a href="#privacy">Privacy</a>',
    '<a href="#terms">Terms</a>',
    '<span>Analysis by Stockfish 19 (GPL-3.0). Not affiliated with chess.com or Lichess.</span>',
  ].join('');
}

/**
 * Hashes the app itself draws: the start screen, the three tabs (with their sub-routes and ?tc=), and the year
 * in chess. Pages, account pages and shared links are recognised before this is asked.
 */
export function isAppRoute(hash: string): boolean {
  return /^#?$/.test(hash) || /^#(report|train|games)(?:[/?]|$)/.test(hash) || hash === '#wrapped' || hash === '#today';
}

export function notFoundPage(hasPlayer: boolean): string {
  return `<section class="band"><div class="wrap narrow page not-found">
    <p class="eyebrow">Page not found</p>
    <h1>That page doesn’t exist.</h1>
    <p class="lead">The link may be old or mistyped. Nothing was lost: your games and training are still saved in this browser.</p>
    <p><a class="btn" href="${hasPlayer ? '#report' : '#'}">${hasPlayer ? 'Back to your report' : 'Go to the start page'}</a></p>
    <p class="small"><a href="#about">How it works &amp; FAQ</a></p>
  </div></section>`;
}

// ---------------------------------------------------------------- keyboard shortcuts

const GLOBAL_KEYS: [string, string][] = [
  ['<kbd>⌘</kbd> <kbd>K</kbd> or <kbd>/</kbd>', 'Search games, or go anywhere'],
  ['<kbd>g</kbd> <kbd>d</kbd>', 'Go to Today'],
  ['<kbd>g</kbd> <kbd>r</kbd>', 'Go to Report'],
  ['<kbd>g</kbd> <kbd>g</kbd>', 'Go to Games'],
  ['<kbd>g</kbd> <kbd>t</kbd>', 'Go to Train'],
  ['<kbd>?</kbd>', 'Show these keys'],
];
const VIEWER_KEYS: [string, string][] = [
  ['<kbd>←</kbd> <kbd>→</kbd> or <kbd>K</kbd> <kbd>J</kbd>', 'Previous / next move'],
  ['Right-drag / right-click', 'Draw an arrow / circle a square (Shift red, Alt blue)'],
  ['<kbd>Home</kbd> <kbd>End</kbd>', 'Start / end of the game'],
  ['<kbd>F</kbd>', 'Flip the board'],
];
const DRILL_KEYS: [string, string][] = [
  ['<kbd>H</kbd>', 'Hint'],
  ['<kbd>R</kbd> / <kbd>S</kbd>', 'Retry / show the solution, after a miss'],
  ['<kbd>→</kbd> or <kbd>Enter</kbd>', 'Next position'],
  ['<kbd>Esc</kbd>', 'Leave the drill'],
];

const keyList = (rows: [string, string][]) => `<dl class="keys-list">${rows.map(([k, d]) => `<dt>${k}</dt><dd>${d}</dd>`).join('')}</dl>`;

/** The shortcuts overlay: a native modal dialog (focus is trapped, Escape closes it). */
export function openShortcuts(): void {
  let dlg = document.getElementById('keys-dlg') as HTMLDialogElement | null;
  if (!dlg) {
    const d = document.createElement('dialog');
    dlg = d;
    d.id = 'keys-dlg';
    d.className = 'keys-dlg';
    d.setAttribute('aria-labelledby', 'keys-dlg-h');
    d.innerHTML = `<div class="keys-dlg-top"><h2 id="keys-dlg-h">Keyboard shortcuts</h2><button type="button" class="ghost" data-close>Close</button></div>
      <h3>Anywhere</h3>${keyList(GLOBAL_KEYS)}<h3>In a game</h3>${keyList(VIEWER_KEYS)}<h3>In a drill</h3>${keyList(DRILL_KEYS)}`;
    d.querySelector('[data-close]')?.addEventListener('click', () => d.close());
    // a click on the backdrop (outside the dialog's box) closes it
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    document.body.append(d);
  }
  if (!dlg.open) dlg.showModal();
}

/** Where a two-key "g" sequence goes; null for any other second key. */
export function goTarget(key: string): string | null {
  return key === 'd' ? '#today' : key === 'r' ? '#report' : key === 'g' ? '#games' : key === 't' ? '#train' : null;
}

const SEQ_MS = 1200;

/**
 * Global keys: "?" opens the overlay (the game viewer has its own panel), "g" then r / g / t switches tabs once a
 * player is loaded. Never while typing, in a drill, or with a modifier held.
 */
export function installShortcuts(): void {
  let gAt = 0;
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (t instanceof Element && t.closest('input, textarea, select, dialog')) return;
    if (document.querySelector('.drill')) return;
    if (e.key === '?') {
      if (document.querySelector('.vw-main')) return;
      e.preventDefault();
      openShortcuts();
      return;
    }
    if (!document.querySelector('.topbar .tabs')) return;
    if (gAt && Date.now() - gAt < SEQ_MS) {
      gAt = 0;
      const to = goTarget(e.key);
      if (to) { e.preventDefault(); location.hash = to; }
      return;
    }
    if (e.key === 'g') gAt = Date.now();
  });
}
