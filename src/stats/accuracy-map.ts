/** Your accuracy per reviewed game, read once per player and game count (personal records, the weekly recap). */
import type { Game, Source } from '../types';
import { reviewRevision, storedReviews } from '../pipeline';
import { gameAccuracy } from '../engine/accuracy';
import { personalRecords, type PersonalRecord } from './records';
import { esc } from '../report/format';

let cache: { key: string; map: Promise<Map<string, number>> } | null = null;

export function accuracyByGame(site: Source, name: string, games: readonly Game[]): Promise<Map<string, number>> {
  const key = `${site}:${name.toLowerCase()}:${games.length}:${reviewRevision()}`;
  if (cache?.key === key) return cache.map;
  const map = storedReviews(site, name, games).then((reviews) => {
    const m = new Map<string, number>();
    for (const [id, r] of reviews) {
      const a = gameAccuracy(r.moves);
      const mine = r.game.color === 'white' ? a.white : a.black;
      if (mine !== null) m.set(id, Math.round(mine * 10) / 10);
    }
    return m;
  }).catch((e) => {
    console.warn('Accuracy per game unavailable', e);
    cache = null;
    return new Map<string, number>();
  });
  cache = { key, map };
  return map;
}

/** Records in every time control the player has. */
export function allRecords(games: readonly Game[], acc: ReadonlyMap<string, number>): PersonalRecord[] {
  return [...new Set(games.map((g) => g.timeClass))].flatMap((tc) => personalRecords(games, tc, acc));
}

/** The quiet "PR" tag, with what the record is in its label. */
export function prTag(recs: readonly PersonalRecord[] | undefined): string {
  if (!recs?.length) return '';
  const what = recs.map((r) => r.label).join('; ');
  return `<span class="pr-tag" title="${esc(what)}"><span aria-hidden="true">PR</span><span class="sr">Personal record: ${esc(what)}</span></span>`;
}
