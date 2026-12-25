import { describe, expect, it } from 'vitest';
import { bestIdea, playedIdea } from '../src/review/ideas';

describe('bestIdea: the idea behind the engine’s move, from board facts only', () => {
  it('checkmate, and a forced mate', () => {
    expect(bestIdea('3r2k1/5ppp/8/8/8/8/P4PPP/6K1 b - - 0 1', ['Rd1#'], { ply: 40 })).toBe('Rd1# is checkmate.');
    // doubled rooks on the back rank: ...Rd1+ Rxd1 Rxd1#
    expect(bestIdea('3r2k1/3r1ppp/8/8/8/8/5PPP/2R3K1 b - - 0 1', ['Rd1+', 'Rxd1', 'Rxd1#'], { ply: 40 })).toBe('Rd1+ starts a forced mate in 2.');
  });

  it('a fork', () => {
    expect(bestIdea('6k1/8/8/8/6n1/8/6PP/3Q3K b - - 0 1', ['Nf2+', 'Kg1', 'Nxd1'], { ply: 40 })).toBe('Nf2+ forks the king and queen.');
  });

  it('winning a piece that isn’t defended', () => {
    expect(bestIdea('k7/8/8/3n4/8/8/8/K2R4 w - - 0 1', ['Rxd5'], { ply: 40 })).toBe('Rxd5 wins the knight.');
  });

  it('a pin', () => {
    expect(bestIdea('k7/8/2n5/8/8/8/8/K2B4 w - - 0 1', ['Bf3'], { ply: 40 })).toBe('Bf3 pins the knight to the king.');
  });

  it('a threat: what the move would win next turn', () => {
    expect(bestIdea('k7/8/8/7n/8/8/8/K2R4 w - - 0 1', ['Rh1'], { ply: 40 })).toBe('Rh1 threatens to win the knight on h5.');
  });

  it('not a threat when the piece could already be taken before the move', () => {
    expect(bestIdea('k7/8/8/3n4/8/8/7P/K2R4 w - - 0 1', ['h3'], { ply: 40 })).not.toContain('threatens');
  });

  it('quiet moves: castling, developing, a passed pawn, and the plain fallback', () => {
    expect(bestIdea('r3k2r/pppq1ppp/2npbn2/4p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 1', ['O-O'], { ply: 12 })).toBe('O-O gets your king to safety.');
    expect(bestIdea('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['Nc6'], { ply: 1 })).toBe('Nc6 develops your knight.');
    expect(bestIdea('8/8/4P3/8/8/k7/8/K7 w - - 0 1', ['e7'], { ply: 80 })).toBe('e7 pushes your passed pawn.');
    expect(bestIdea('k7/8/8/8/8/8/P7/K7 w - - 0 1', ['Kb1'], { ply: 80, cpLoss: 140 })).toBe('The engine prefers Kb1 here, by about 1.4 pawns.');
    expect(bestIdea('k7/8/8/8/8/8/P7/K7 w - - 0 1', ['Kb1'], { ply: 80 })).toBe('Kb1 was the engine’s choice.');
    expect(bestIdea('k7/8/8/8/8/8/P7/K7 w - - 0 1', ['Kb1'], { ply: 80, concreteOnly: true })).toBeNull();
  });

  it('an even trade is called a trade', () => {
    expect(bestIdea('3qk3/8/8/8/8/8/8/3QK3 b - - 0 1', ['Qxd1+', 'Kxd1'], { ply: 10 })).toBe('Qxd1+ trades queens.');
  });

  it('material the engine’s line wins, only when the line ends quietly', () => {
    const f = '4k3/8/8/3p4/2P5/8/8/4K3 w - - 0 1';
    expect(bestIdea(f, ['cxd5', 'Kd7', 'Kd2'], { ply: 60 })).toBe('cxd5 wins material: the engine’s line ends a pawn up.');
    // a line that stops on a capture hasn't settled: no claim
    expect(bestIdea(f, ['cxd5'], { ply: 60 })).toBe('cxd5 was the engine’s choice.');
  });

  it('says nothing it can’t back up when the line is unreadable', () => {
    expect(bestIdea('k7/8/8/8/8/8/P7/K7 w - - 0 1', ['Qh5'], { ply: 80 })).toBeNull();
    expect(bestIdea('k7/8/8/8/8/8/P7/K7 w - - 0 1', [], { ply: 80 })).toBeNull();
  });
});

describe('playedIdea: what your move allowed', () => {
  it('allowing mate', () => {
    expect(playedIdea('r2qr1k1/ppp2pp1/1b1p3p/3P1b1N/2B5/2Q1B3/PPn2PPP/R4RK1 b - - 1 19', 'Nxe3', ['Qxg7#']))
      .toBe('After Nxe3, Qxg7# is checkmate.');
  });

  it('leaving a piece hanging', () => {
    expect(playedIdea('2r2rk1/2q1bpp1/p3p2p/1pPn4/1P1PN3/P2Q3P/3B1PP1/R3R1K1 w - - 2 24', 'Qc3', ['Nxc3', 'Bxc3']))
      .toBe('It leaves your queen hanging: Nxc3 takes it.');
  });

  it('a trade is not a hanging piece, nor lost material', () => {
    // ...Bxe2 Qxe2+: bishop for knight, even, counting what your own move took
    expect(playedIdea('4k3/8/8/8/2b5/8/4N3/3QK3 b - - 0 1', 'Bxe2', ['Qxe2+', 'Kd7'])).toBeNull();
    // Bxh6 gxh6: a bishop for a pawn
    expect(playedIdea('4k3/6p1/7p/8/8/4B3/8/4K3 w - - 0 1', 'Bxh6', ['gxh6'])).toBe('It gives up your bishop for a pawn: gxh6 takes it back.');
  });

  it('allowing a fork', () => {
    expect(playedIdea('6k1/8/8/8/6n1/8/6PP/3Q2K1 w - - 0 1', 'Kh1', ['Nf2+', 'Kg1', 'Nxd1'])).toBe('It allows Nf2+, forking your king and queen.');
  });

  it('material lost to the reply, from the engine’s line', () => {
    expect(playedIdea('r3k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'Kf1', ['Rxa2', 'Ke1'])).toBe('It loses material: after Rxa2, the engine’s line ends a pawn down for you.');
  });

  it('says nothing vague: no sentence when no fact fits', () => {
    expect(playedIdea('4k3/8/8/8/8/8/P7/4K3 w - - 0 1', 'Kf1', ['Kd7', 'a4'])).toBeNull();
  });

  it('nothing to say without the reply', () => {
    expect(playedIdea('6k1/8/8/8/6n1/8/6PP/3Q2K1 w - - 0 1', 'Kh1', [])).toBeNull();
  });
});
