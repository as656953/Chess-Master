/**
 * Golden test: the TypeScript stats must reproduce the numbers the verified Python
 * prototype (reference/history_stats.py -> reference/history.json) produced on the
 * same 3,202 chess.com games. The archive fixture is local-only (gitignored).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fromChesscom } from '../src/ingest/normalize';
import { buildHistory } from '../src/stats/history';
import type { Game } from '../src/types';

const dir = new URL('./fixtures/golden/chesscom/', import.meta.url);
const hasFixture = existsSync(dir);
const expected = JSON.parse(readFileSync(new URL('../reference/history.json', import.meta.url), 'utf8'));

function loadGames(): Game[] {
  const games: Game[] = [];
  for (const f of readdirSync(dir).sort()) {
    const raw = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    for (const r of raw.games) {
      const g = fromChesscom(r, 'magmuscarlsun');
      if (g) games.push(g);
    }
  }
  return games;
}

describe.runIf(hasFixture)('history stats match the Python prototype', () => {
  // loaded in beforeAll: a skipped describe still runs its body to collect tests, so no file reads up here
  let h!: ReturnType<typeof buildHistory>;
  beforeAll(() => { h = buildHistory(loadGames()); });

  it('counts the same games', () => {
    expect(h.total).toBe(expected.total);
  });

  it('matches results by time class and color', () => {
    for (const tc of Object.keys(expected.by_tc)) {
      const e = expected.by_tc[tc];
      expect(h.byTimeClass[tc]).toMatchObject({ n: e.n, W: e.W, D: e.D, L: e.L, score: e.score });
    }
    for (const c of ['white', 'black'] as const) {
      expect(h.byColor[c].score).toBe(expected.by_color[c].score);
    }
  });

  it('matches how losses happen', () => {
    expect(Object.fromEntries(h.lossHow)).toEqual(Object.fromEntries(expected.loss_how));
  });

  it('matches the clock panic numbers', () => {
    const e = expected.time_trouble.blitz;
    const b = h.timeTrouble.blitz;
    expect(b.games).toBe(e.games);
    expect(b.hitUnder10s).toBe(e.hit_under_10s);
    expect(b.scoreWhenLow).toBe(30.5);
    expect(b.scoreWhenNot).toBe(60.8);
  });

  it('matches rating gap and tilt', () => {
    expect(h.ratingGap.vsHigher.score).toBe(expected.rating_gap.vs_higher.score);
    expect(h.ratingGap.vsLower.score).toBe(expected.rating_gap.vs_lower.score);
    expect(h.tilt.afterLoss).toMatchObject({ n: expected.tilt.after_loss.n, score: expected.tilt.after_loss.score });
    expect(h.tilt.afterWin).toMatchObject({ n: expected.tilt.after_win.n, score: expected.tilt.after_win.score });
  });

  it('matches the opening table', () => {
    const top = expected.openings.slice(0, 10).map((o: any) => [o.color, o.name, o.n, o.score]);
    expect(h.openings.slice(0, 10).map((o) => [o.color, o.name, o.n, o.score])).toEqual(top);
  });
});
