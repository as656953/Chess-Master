import { describe, expect, it } from 'vitest';
import { tagMistake } from '../src/train/tagger';

/** The player's own verified moments (engine-checked earlier): position, move played, opponent's refutation. */
const MOMENTS = {
  Qf8: { fen: '6q1/p5k1/1p1p2B1/2pPbpQ1/2P3b1/P5P1/1P3P1K/4r3 b - - 5 35', san: 'Qf8', ref: ['Bxf5+', 'Kh8', 'Qh4+', 'Qh6'] },
  'Qa5+': { fen: '3k4/1p3ppp/n4n2/3q4/2p2B2/7P/1PPQBPP1/4R1K1 w - - 0 29', san: 'Qa5+', ref: ['Qxa5', 'Rd1+', 'Ke8', 'Bxc4'] },
  Qxd6: { fen: '8/6pp/Q2ppkq1/2p5/P1PpP2n/3P1PbP/3BR1P1/6K1 w - - 3 36', san: 'Qxd6', ref: ['Bxd6', 'Kf1', 'Qe8'] },
  Qc6: { fen: '3rr3/1ppq1pbk/p5pp/2N2n2/8/3PPNPP/bP1Q2BK/3R1R2 b - - 1 24', san: 'Qc6', ref: ['Ng5+', 'hxg5', 'Bxc6', 'bxc6'] },
  Qc3: { fen: '2r2rk1/2q1bpp1/p3p2p/1pPn4/1P1PN3/P2Q3P/3B1PP1/R3R1K1 w - - 2 24', san: 'Qc3', ref: ['Nxc3', 'Bxc3'] },
  Bxb8: { fen: '1r3rk1/5ppp/ppq2b2/8/2PP1B2/P6P/3QbPP1/1R1R2K1 w - - 0 22', san: 'Bxb8', ref: ['Bxd1', 'd5', 'Qxc4'] },
  Nxe3: { fen: 'r2qr1k1/ppp2pp1/1b1p3p/3P1b1N/2B5/2Q1B3/PPn2PPP/R4RK1 b - - 1 19', san: 'Nxe3', ref: ['Qxg7#'] },
};

describe('tagMistake on the player’s real blunders', () => {
  it('queen moves into a capture -> hangingPiece', () => {
    for (const k of ['Qa5+', 'Qxd6', 'Qc3'] as const) {
      const m = MOMENTS[k];
      expect(tagMistake(m.fen, m.san, m.ref), k).toContain('hangingPiece');
    }
  });

  it('a capture that leaves your own rook en prise -> hangingPiece', () => {
    const m = MOMENTS.Bxb8;
    expect(tagMistake(m.fen, m.san, m.ref)).toContain('hangingPiece');
  });

  it('a piece steps off a line with check or attack -> discoveredAttack', () => {
    for (const k of ['Qf8', 'Qc6'] as const) {
      const m = MOMENTS[k];
      expect(tagMistake(m.fen, m.san, m.ref), k).toContain('discoveredAttack');
    }
  });

  it('allowing mate -> mate and mateIn1', () => {
    const m = MOMENTS.Nxe3;
    const tags = tagMistake(m.fen, m.san, m.ref);
    expect(tags).toContain('mate');
    expect(tags).toContain('mateIn1');
  });
});

describe('tagMistake on textbook patterns', () => {
  it('knight fork of king and queen', () => {
    // 1.Kh1?? allows ...Nf2+ forking the king on h1 and the queen on d1.
    expect(tagMistake('6k1/8/8/8/6n1/8/6PP/3Q2K1 w - - 0 1', 'Kh1', ['Nf2+', 'Kg1', 'Nxd1'])).toContain('fork');
  });

  it('back-rank mate', () => {
    // 1.a3?? ignores the back rank: ...Rd1#.
    const tags = tagMistake('3r2k1/5ppp/8/8/8/8/P4PPP/6K1 w - - 0 1', 'a3', ['Rd1#']);
    expect(tags).toContain('backRankMate');
    expect(tags).toContain('mateIn1');
  });

  it('returns no themes for an empty refutation', () => {
    expect(tagMistake('8/8/8/8/8/8/8/K6k w - - 0 1', 'Ka2', [])).toEqual([]);
  });
});
