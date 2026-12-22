import { describe, expect, it } from 'vitest';
import { classifyMoves, gradeCounts, GRADE_INFO } from '../src/engine/classify';
import type { MoveRow } from '../src/engine/review';
import { labelFor, winChance } from '../src/engine/review';

/** A move from the mover's POV. best = engine's move squares; played on e2e4 unless said. */
function row(o: Partial<MoveRow> & { before: number; after: number }): MoveRow {
  const drop = Math.max(0, winChance(o.before) - winChance(o.after));
  const isBest = (o.bestFrom ?? 'd2') === (o.from ?? 'e2') && (o.bestTo ?? 'd4') === (o.to ?? 'e4');
  return {
    ply: 0, moveNo: 1, mover: 'user', fen: '', san: 'e4', from: 'e2', to: 'e4', best: 'd4', bestFrom: 'd2', bestTo: 'd4', pv: [],
    cpBefore: o.before, cpAfter: o.after, cpl: 0, winDrop: drop, label: isBest ? null : labelFor(drop),
    clock: null, phase: 'opening', replyCaptures: null, ...o,
  } as MoveRow;
}

describe('classifyMoves', () => {
  it('Best when the played move is the engine move', () => {
    expect(classifyMoves([row({ before: 20, after: 20, bestFrom: 'e2', bestTo: 'e4' })])).toEqual(['best']);
  });

  it('keeps the review’s own inaccuracy / mistake / blunder labels', () => {
    expect(classifyMoves([
      row({ before: 0, after: -60 }),
      row({ ply: 1, mover: 'opp', before: 0, after: -130 }),
      row({ ply: 2, before: 0, after: -250 }),
    ])).toEqual(['inaccuracy', 'mistake', 'blunder']);
  });

  it('Excellent / Good for small losses that are not the engine move', () => {
    expect(classifyMoves([row({ before: 30, after: 20 }), row({ ply: 1, mover: 'opp', before: 30, after: -10 })])).toEqual(['excellent', 'good']);
  });

  it('Great: the engine move when it was the only one that held', () => {
    const only = row({ before: 50, after: 50, bestFrom: 'e2', bestTo: 'e4', think: { gap: 0.35, legal: 20, recapture: false, secs: 4 } });
    const easy = row({ before: 50, after: 50, bestFrom: 'e2', bestTo: 'e4', think: { gap: 0.02, legal: 20, recapture: false, secs: 4 } });
    expect(classifyMoves([only, easy])).toEqual(['great', 'best']);
  });

  it('Miss: answering an opponent blunder with an error of your own', () => {
    const theirs = row({ ply: 0, mover: 'opp', before: 0, after: -400 });
    const mine = row({ ply: 1, mover: 'user', before: 400, after: 250 });
    expect(classifyMoves([theirs, mine])).toEqual(['blunder', 'miss']);
  });

  it('counts grades per side', () => {
    const ms = [row({ before: 0, after: -250 }), row({ ply: 1, mover: 'opp', before: 250, after: 250, bestFrom: 'e2', bestTo: 'e4' })];
    const c = gradeCounts(ms, classifyMoves(ms));
    expect(c.user.blunder).toBe(1);
    expect(c.opp.best).toBe(1);
  });

  it('every grade has a glyph, a name and a colour class', () => {
    for (const [g, info] of Object.entries(GRADE_INFO)) expect(info.name && info.cls, g).toBeTruthy();
  });
});
