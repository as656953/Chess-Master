/**
 * The time-control switch at work in the browser: which time control a screen shows (address, saved choice,
 * most played), remembering the choice, keeping it in view on a phone, and the comparison table.
 */
import type { Game, Source } from '../types';
import type { Review } from '../pipeline';
import { compareSamples, history } from '../pipeline';
import { ALL, gamesFor, parseTc, resolveTc, tcOptions, type TcChoice } from './timecontrol';
import { compareRows, compareSection, type CompareRow } from './compare';
import { tcBar } from './render';
import { installToc } from './toc';

/** A deep review of one time control, and how many games the player had when it was made (to spot new ones). */
export interface ReviewEntry { review: Review | null; games: number }

/**
 * The active time control for Report or Train: the address, else the player's saved choice, else the most played.
 * `exclude` (game ids) leaves games out of the history numbers only; the engine reviews always see every game.
 */
export function tcView(site: Source, name: string, games: Game[], tab: 'report' | 'train', reviews: ReadonlyMap<string, ReviewEntry>, exclude?: ReadonlySet<string>) {
  // never leave a view empty: if every game would go, the numbers keep them all
  const stats = (gs: readonly Game[]) => { const k = exclude?.size ? gs.filter((g) => !exclude.has(g.id)) : gs; return k.length ? k : gs; };
  const all = history(stats(games));
  const options = tcOptions(games);
  const fromUrl = parseTc(location.hash);
  let tc: TcChoice = resolveTc(fromUrl, readTc(site, name), options, all.mainTimeClass);
  if (fromUrl === tc) saveTc(site, name, tc);
  // Train drills come from one time control's review; "All" there means the main one
  if (tab === 'train' && tc === ALL) tc = all.mainTimeClass;
  const reviewTc = tc === ALL ? null : tc;
  const h = tc === ALL ? all : history(stats(gamesFor(games, tc)));
  const entry = reviewTc ? reviews.get(reviewTc) : undefined;
  return { all, options, tc, reviewTc, h, entry, mainTc: all.mainTimeClass, bar: tcBar(options, tc, tab) };
}

/** "How you play by time control", read from stored reviews; kept until the games or finished reviews change. */
let compareCache: { key: string; rows: CompareRow[] } | null = null;

export async function fillCompare(
  isCurrent: () => boolean, site: Source, name: string, games: Game[], tc: TcChoice, reviews: ReadonlyMap<string, ReviewEntry>,
): Promise<void> {
  const done = [...reviews.values()].filter((e) => e.review).length;
  const key = `${site}:${name.toLowerCase()}:${games.length}:${done}`;
  try {
    if (compareCache?.key !== key) compareCache = { key, rows: compareRows(await compareSamples(site, name, games)) };
  } catch (e) {
    console.warn('Time-control comparison unavailable', e);
    return;
  }
  const slot = document.getElementById('compare-slot');
  if (isCurrent() && slot?.dataset.tc === tc) {
    slot.outerHTML = compareSection(compareCache.rows, tc);
    const main = document.querySelector<HTMLElement>('main');
    if (main) installToc(main);
  }
}

/** On a phone the switch scrolls sideways: keep the selected time control in view (the bar only, not the page). */
export function revealTc(): void {
  const seg = document.querySelector<HTMLElement>('.tc-seg[aria-current="true"]');
  const bar = seg?.parentElement;
  if (!seg || !bar || bar.scrollWidth <= bar.clientWidth) return;
  const s = seg.getBoundingClientRect(), b = bar.getBoundingClientRect();
  bar.scrollLeft += s.left - b.left - (b.width - s.width) / 2;
}

/** The time control last chosen for this player, kept in this browser. */
function readTc(site: Source, name: string): TcChoice | null {
  try { return localStorage.getItem(`cc:tc:${site}:${name.toLowerCase()}`); } catch { return null; }
}

function saveTc(site: Source, name: string, tc: TcChoice) {
  try { localStorage.setItem(`cc:tc:${site}:${name.toLowerCase()}`, tc); } catch { /* private mode: not remembered */ }
}
