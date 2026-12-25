import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { deepReview, pickForReview, type Review } from '../src/pipeline';
import { getItem, resetStoreForTests, setItem } from '../src/store';
import type { Analyzer } from '../src/engine/uci';
import type { Game } from '../src/types';

beforeEach(() => {
  resetStoreForTests();
  globalThis.indexedDB = new IDBFactory();
});

const g = (id: string, timeClass: string, plies = 40): Game => ({
  id, url: `u/${id}`, source: 'lichess', end: Number(id.slice(1)), color: 'white', timeClass, control: '180+2',
  rated: true, outcome: 'W', how: 'resigned', rating: 1500, oppRating: 1500, opp: 'x', opening: 'x', plies, clocks: [], pgn: 'pgn',
});

/** An engine that must not be asked anything: every test here is answered from storage. */
const noEngine: Analyzer = { analyse: () => { throw new Error('engine should not run'); } };
const quiet = { onProgress: () => {}, isCancelled: () => false };

function storedReview(ids: string[]): Review {
  return { ids, patterns: {} as Review['patterns'], moments: [], candidates: [], conversions: [], think: {} as Review['think'], pause: [] };
}

describe('pickForReview per time control', () => {
  it('picks the most recent long-enough games of the chosen time control only', () => {
    const games = [g('g1', 'blitz'), g('g2', 'rapid'), g('g3', 'blitz', 4), g('g4', 'blitz'), g('g5', 'rapid')];
    expect(pickForReview(games, 'blitz').map((x) => x.id)).toEqual(['g1', 'g4']);
    expect(pickForReview(games, 'rapid', 1).map((x) => x.id)).toEqual(['g5']);
    expect(pickForReview(games, 'daily')).toEqual([]);
  });
});

describe('deep review is stored per time control', () => {
  it('a returning player’s saved review is reused for their main time control and moved under its own key', async () => {
    const pick = [g('g1', 'blitz'), g('g2', 'blitz')];
    await setItem('lichess:bob:review', storedReview(['g1', 'g2']));
    const r = await deepReview('lichess', 'bob', pick, noEngine, quiet.onProgress, quiet.isCancelled, { timeClass: 'blitz', main: true });
    expect(r?.ids).toEqual(['g1', 'g2']);
    expect((await getItem<Review>('lichess:bob:review:blitz'))?.ids).toEqual(['g1', 'g2']);
  });

  it('never shows the main time control’s saved review for another time control', async () => {
    await setItem('lichess:bob:review', storedReview(['g1', 'g2']));
    const rapid = { ...storedReview(['g7']), conversions: ['saved rapid review'] as unknown as Review['conversions'] };
    await setItem('lichess:bob:review:rapid', rapid);
    const r = await deepReview('lichess', 'bob', [g('g7', 'rapid')], noEngine, quiet.onProgress, quiet.isCancelled, { timeClass: 'rapid', main: false });
    expect(r?.conversions).toEqual(['saved rapid review']);
  });
});
