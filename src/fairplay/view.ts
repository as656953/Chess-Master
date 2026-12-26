/** How an official verdict reads: the site's own words, never ours. */
import type { Source } from '../types';
import { esc, plural } from '../report/format';
import type { FairPlaySummary } from './status';

const VERDICT: Record<Source, { short: string; long: string; one: string; plural: string }> = {
  chesscom: {
    short: 'Closed for fair play',
    long: 'chess.com closed this account for fair-play violations',
    one: 'an account chess.com later closed for fair-play violations',
    plural: 'accounts chess.com later closed for fair-play violations',
  },
  lichess: {
    short: 'Marked by Lichess',
    long: 'Lichess marked this account for breaking its terms of service (engine use, boosting or sandbagging)',
    one: 'an account Lichess later marked for breaking its terms of service',
    plural: 'accounts Lichess later marked for breaking its terms of service',
  },
};

const FLAG = '<svg viewBox="0 0 18 22" width="11" height="13" aria-hidden="true"><path d="M2 1v20" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M3 2h12l-3 4 3 4H3z" fill="currentColor"/></svg>';

/** The tag on a Games-list row. */
export function verdictBadge(site: Source): string {
  return `<span class="fp-tag" title="${esc(VERDICT[site].long)}">${FLAG}${esc(VERDICT[site].short)}</span>`;
}

/** The report's line about it, with the switch that leaves those games out of the stats. */
export function fairPlayNote(site: Source, s: FairPlaySummary, excluded: boolean): string {
  if (!s.games) return '';
  const v = VERDICT[site];
  return `<div class="fp-note" id="fair-play">
    <p>${FLAG} <strong>${plural(s.games, 'game')}</strong> ${s.games === 1 ? `was against ${esc(v.one)}` : `were against ${esc(v.plural)}`}${s.losses ? `, including ${plural(s.losses, 'loss', 'losses')}` : ''}.
    ${s.games === 1 ? (excluded ? 'It is left out of your record, openings and clock numbers.' : 'It counts in your numbers as normal.') : (excluded ? 'They are left out of your record, openings and clock numbers.' : 'They count in your numbers as normal.')}</p>
    <p class="small mut">The site’s own decision, shown as it is: Chess Coach doesn’t judge anyone. Your engine-checked mistakes always count, since the moves were yours.</p>
    <div class="row"><button type="button" class="ghost" id="fp-toggle" aria-pressed="${excluded}">${s.games === 1 ? (excluded ? 'Count it again' : 'Leave it out of my numbers') : (excluded ? 'Count them again' : 'Leave them out of my numbers')}</button>
    <a class="link fp-see" href="#games">${s.games === 1 ? 'See this game' : 'See these games'}</a></div>
  </div>`;
}
