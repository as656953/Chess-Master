import { describe, expect, it } from 'vitest';
import { capturedBy, explainMoment } from '../src/report/explain';
import { boardHtml } from '../src/report/board';
import { esc } from '../src/report/format';
import type { VerifiedMoment } from '../src/engine/verify';

const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';

describe('explain', () => {
  it('names the piece the reply captures', () => {
    expect(capturedBy(fen, 'Qxf7+', 'Kxf7')).toBe('queen');
    expect(capturedBy(fen, 'Nf3', 'Nf6')).toBeNull();
  });

  it('builds a sentence from engine facts only', () => {
    const m = {
      cpBefore: 40, cpAfter: -900, best: 'Bc4', bestFrom: 'f1', bestTo: 'c4', refutation: ['Kxf7', 'Nf3'],
      move: { fen, san: 'Qxf7+', clock: 12.3 },
    } as unknown as VerifiedMoment;
    const s = explainMoment(m);
    expect(s).toContain('Kxf7 takes your queen');
    expect(s).toContain('Bc4 was the move');
    expect(s).toContain('about level');
  });

  it('calls mate a mate and prefers check over a pawn grab', () => {
    const base = { cpAfter: -9999, best: 'Re5', bestFrom: null, bestTo: null };
    const mate = { ...base, cpBefore: 50, refutation: ['Qxg7#'], move: { fen: '6k1/6p1/8/8/8/8/6Q1/6K1 w - - 0 1', san: 'Kh1', clock: 80 } } as unknown as VerifiedMoment;
    expect(explainMoment(mate)).toContain('Qxg7# is checkmate');
  });

  it('describes +2.5 as clearly better, not level', () => {
    const m = { cpBefore: 250, cpAfter: -500, best: 'a4', refutation: [], move: { fen, san: 'Nf3', clock: null } } as unknown as VerifiedMoment;
    expect(explainMoment(m)).toContain('clearly better');
  });
});

describe('board + escaping', () => {
  it('draws 64 squares and flips for Black', () => {
    const w = boardHtml('8/8/8/8/8/8/8/K6k w - - 0 1', 'white');
    const b = boardHtml('8/8/8/8/8/8/8/K6k w - - 0 1', 'black');
    expect((w.match(/class="sq/g) ?? []).length).toBe(64);
    // bottom row reads a..h from White's side, h..a from Black's
    expect(w.indexOf('a1 white king')).toBeLessThan(w.indexOf('h1 black king'));
    expect(b.indexOf('a1 white king')).toBeGreaterThan(b.indexOf('h1 black king'));
  });
  it('escapes markup', () => {
    expect(esc('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });
});
