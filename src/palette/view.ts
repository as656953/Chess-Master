/**
 * ⌘K / Ctrl+K / "/": one box to go anywhere, do anything, or find a game ("loss caro", "bob", "black dec").
 * A native modal dialog (focus trapped, Escape closes) with the ARIA combobox pattern: the input keeps focus,
 * ↑ ↓ move the highlight, Enter runs it.
 */
import type { Game } from '../types';
import { esc, int } from '../report/format';
import { gameHref } from '../review/route';
import { routeHref } from '../report/actions';
import { ACCOUNTS } from '../account/session';
import { openShortcuts } from '../shell';
import { track } from '../observe';
import { searchCommands, searchGames, type Command } from './search';

export interface PaletteCtx {
  games: readonly Game[];
}

const SEARCH_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The header's search button: the way in on phones, and a reminder of the key on desktops. */
export function paletteButton(): string {
  return `<button type="button" class="ghost pal-btn" id="palette-btn" aria-label="Search games and commands" aria-keyshortcuts="Control+K Meta+K">${SEARCH_ICON}<span class="pal-btn-l">Search</span><kbd class="pal-kbd">${isMac() ? '⌘' : 'Ctrl'} K</kbd></button>`;
}

const go = (hash: string) => () => { location.hash = hash; };
const click = (id: string) => () => document.getElementById(id)?.click();

function commands(hasPlayer: boolean): Command[] {
  const list: Command[] = [];
  if (hasPlayer) {
    list.push(
      { id: 'today', label: 'Go to Today', keywords: ['home', 'streak', 'daily'], hint: 'g d', run: go('#today') },
      { id: 'report', label: 'Go to Report', keywords: ['habits', 'leak', 'clock', 'summary'], hint: 'g r', run: go('#report') },
      { id: 'games', label: 'Go to Games', keywords: ['list', 'history', 'played'], hint: 'g g', run: go('#games') },
      { id: 'train', label: 'Go to Train', keywords: ['practice', 'drill', 'puzzles', 'deck'], hint: 'g t', run: go('#train') },
      { id: 'session', label: 'Start today’s session', keywords: ['practice', 'train', 'daily', 'cards'], run: go(routeHref({ kind: 'daily' })) },
      { id: 'wrapped', label: 'Your year in chess', keywords: ['wrapped', 'recap', '2026', 'stats'], run: go('#wrapped') },
      { id: 'refresh', label: 'Refresh games', keywords: ['update', 'reload', 'new games', 'sync'], run: click('refresh') },
      { id: 'switch', label: 'Switch player', keywords: ['username', 'change', 'account', 'other'], run: click('restart') },
      { id: 'settings', label: 'Board settings', keywords: ['theme', 'colors', 'pieces', 'coordinates', 'sound', 'size'], run: click('settings-btn') },
    );
  }
  list.push(
    { id: 'scout', label: 'Scout an opponent', keywords: ['prepare', 'prep', 'opponent', 'openings'], run: go('#scout') },
    { id: 'keys', label: 'Keyboard shortcuts', keywords: ['keys', 'help', 'hotkeys'], hint: '?', run: () => openShortcuts() },
    { id: 'about', label: 'How it works & FAQ', keywords: ['help', 'about', 'faq', 'questions'], run: go('#about') },
    { id: 'privacy', label: 'Privacy', keywords: ['data', 'delete', 'export', 'stored'], run: go('#privacy') },
  );
  if (ACCOUNTS) {
    list.push(
      { id: 'pricing', label: 'Pricing', keywords: ['pro', 'upgrade', 'plan', 'subscribe', 'trial'], run: go('#pricing') },
      { id: 'account', label: 'Account', keywords: ['sign in', 'login', 'billing', 'subscription'], run: go('#account') },
    );
  }
  return list;
}

interface Row { id: string; html: string; run: () => void }

function gameRow(g: Game): Row {
  const res = g.outcome === 'W' ? 'Won' : g.outcome === 'L' ? 'Lost' : 'Draw';
  const date = new Date(g.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return {
    id: `g-${g.id}`,
    html: `<span class="pal-res res res-${g.outcome}">${res}</span><span class="pal-main">vs ${esc(g.opp)} <span class="mut">(${int(g.oppRating)})</span><span class="pal-sub">${esc(g.opening)} · ${esc(g.timeClass)} · ${esc(date)}</span></span>`,
    run: go(gameHref(g.id)),
  };
}

let ctxFn: () => PaletteCtx | null = () => null;

export function openPalette(): void {
  let dlg = document.getElementById('pal-dlg') as HTMLDialogElement | null;
  if (!dlg) dlg = buildDialog();
  if (dlg.open) return;
  const input = dlg.querySelector('input') as HTMLInputElement;
  input.value = '';
  dlg.showModal();
  input.dispatchEvent(new Event('input'));
  input.focus();
  track('palette_open');
}

function buildDialog(): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.id = 'pal-dlg';
  d.className = 'pal-dlg';
  d.setAttribute('aria-label', 'Search');
  d.innerHTML = `<div class="pal-top">${SEARCH_ICON}<input type="text" id="pal-in" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Search games, or go to…" aria-label="Search games and commands"><kbd class="pal-kbd">Esc</kbd></div>
    <div class="pal-list" id="pal-list" role="listbox" aria-label="Results"></div>
    <p class="pal-foot small mut">Try “loss caro”, an opponent’s name, or “black december”. <kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open.</p>`;
  document.body.append(d);
  const input = d.querySelector('input') as HTMLInputElement;
  const list = d.querySelector('#pal-list') as HTMLElement;
  let rows: Row[] = [];
  let active = 0;

  const paint = () => {
    list.querySelectorAll<HTMLElement>('[role="option"]').forEach((el, i) => {
      el.setAttribute('aria-selected', String(i === active));
      if (i === active) el.scrollIntoView({ block: 'nearest' });
    });
    input.setAttribute('aria-activedescendant', rows[active] ? `pal-${rows[active].id}` : '');
  };

  const render = () => {
    const ctx = ctxFn();
    const q = input.value.trim();
    const games = ctx ? searchGames(ctx.games, q) : [];
    const cmds = searchCommands(commands(!!ctx), q).slice(0, q ? 6 : 12);
    const cmdRows: Row[] = cmds.map((c) => ({
      id: `c-${c.id}`,
      html: `<span class="pal-main">${esc(c.label)}</span>${c.hint ? `<kbd class="pal-hint">${esc(c.hint)}</kbd>` : ''}`,
      run: c.run,
    }));
    const gameRows = games.map(gameRow);
    rows = [...gameRows, ...cmdRows];
    active = 0;
    const group = (title: string, rs: Row[], offset: number) => rs.length
      ? `<p class="pal-group" aria-hidden="true">${title}</p>${rs.map((r, i) => `<div role="option" id="pal-${esc(r.id)}" data-i="${offset + i}" class="pal-opt" aria-selected="false">${r.html}</div>`).join('')}`
      : '';
    list.innerHTML = rows.length
      ? group('Games', gameRows, 0) + group(q ? 'Commands' : 'Go to', cmdRows, gameRows.length)
      : `<p class="pal-empty">Nothing matches “${esc(q)}”. Try an opponent, an opening, or “win”, “loss”, “draw”.</p>`;
    paint();
  };

  const runAt = (i: number) => {
    const r = rows[i];
    if (!r) return;
    d.close();
    r.run();
  };

  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!rows.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      paint();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runAt(active);
    }
  });
  list.addEventListener('click', (e) => {
    const opt = (e.target as Element).closest<HTMLElement>('[data-i]');
    if (opt) runAt(Number(opt.dataset.i));
  });
  list.addEventListener('mousemove', (e) => {
    const opt = (e.target as Element).closest<HTMLElement>('[data-i]');
    if (opt && Number(opt.dataset.i) !== active) { active = Number(opt.dataset.i); paint(); }
  });
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  return d;
}

/** ⌘K or Ctrl+K anywhere (even while typing), "/" when not typing; and the header button. */
export function installPalette(getCtx: () => PaletteCtx | null): void {
  ctxFn = getCtx;
  document.addEventListener('keydown', (e) => {
    const typing = e.target instanceof Element && !!e.target.closest('input, textarea, select, [contenteditable="true"]');
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openPalette();
      return;
    }
    if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector('.drill, dialog[open]')) {
      e.preventDefault();
      openPalette();
    }
  });
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest('#palette-btn')) openPalette();
  });
}
