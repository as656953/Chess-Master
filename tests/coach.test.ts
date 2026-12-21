import { describe, it, expect } from 'vitest';
import { coachIntroPuzzle, coachIntroCard, coachHint, THEME_TIP } from '../src/train/coach';

// 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 — Black to move, nothing forced
const QUIET = 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4';

describe('coachIntroPuzzle', () => {
  it('mentions the capture when the setup move took something', () => {
    // white bishop takes f7 with check? use a plain capture: exd5 from a position with d5 pawn
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
    const line = coachIntroPuzzle(fen, 'e4d5', ['fork']);
    expect(line).toMatch(/took on d5/);
  });

  it('mentions the check when the setup move gave check', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5P2/PPPP2PP/RNBQKBNR b KQkq - 0 2';
    const line = coachIntroPuzzle(fen, 'd8h4', ['mateIn1']);
    expect(line).toMatch(/check/i);
  });

  it('falls back to the theme tip for a quiet setup move', () => {
    const line = coachIntroPuzzle(QUIET, 'd7d5', ['fork']);
    expect(line).toContain(THEME_TIP.fork);
  });

  it('prefers the focus theme over the puzzle’s first theme', () => {
    const line = coachIntroPuzzle(QUIET, 'd7d5', ['short', 'pin', 'fork'], ['fork']);
    expect(line).toContain(THEME_TIP.fork);
  });

  it('has a generic line for unknown themes', () => {
    const line = coachIntroPuzzle(QUIET, 'd7d5', ['somethingNew']);
    expect(line.length).toBeGreaterThan(10);
  });

  it('survives an illegal setup move', () => {
    expect(() => coachIntroPuzzle(QUIET, 'a1a8', ['fork'])).not.toThrow();
  });
});

describe('coachIntroCard', () => {
  it('uses what happened in the game', () => {
    const line = coachIntroCard({ kind: 'mistake', played: { san: 'Qd5', clock: 12 }, themes: ['hangingPiece'] });
    expect(line).toMatch(/Qd5/);
    expect(line).toMatch(/0:12|12s/);
  });

  it('frames a missed chance differently', () => {
    const line = coachIntroCard({ kind: 'punish', played: { san: 'h3', clock: null }, themes: ['punish'] });
    expect(line).toMatch(/opponent|their/i);
  });
});

describe('coachHint', () => {
  // after 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? : Qxf7 is a mating capture
  const FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const sol = 'h5f7';
  const at = (level: 1 | 2 | 3) => coachHint(level, { themes: ['mateIn1'], solution: sol, fen: FEN });

  it('escalates: words, then the piece, then the move', () => {
    const [h1, h2, h3] = [at(1), at(2), at(3)];
    expect(h1.mark).toBeUndefined();
    expect(h1.arrow).toBeUndefined();
    expect(h2.mark).toBe('h5');
    expect(h2.arrow).toBeUndefined();
    expect(h3.arrow).toEqual(['h5', 'f7']);
  });

  it('level 1 says what kind of move it is, not the intro again', () => {
    expect(at(1).text).toMatch(/capture/i);
    expect(at(1).text).not.toContain(THEME_TIP.mateIn1);
  });

  it('level 2 names the piece', () => {
    expect(at(2).text).toMatch(/queen/i);
  });

  it('level 1 calls out a quiet move', () => {
    const quiet = coachHint(1, { themes: [], solution: 'g1f3', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1' });
    expect(quiet.text).toMatch(/quiet/i);
  });
});

describe('coachWrong', async () => {
  const { coachWrong } = await import('../src/train/coach');

  it('names a mate in one', () => {
    // White played a bad move; Black to move has Qh4#? use Fool's mate setup: after 1.f3 e5 2.g4, Black to move
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2';
    expect(coachWrong(fen, 'd8h4', { cp: null, mate: 1 })).toMatch(/Qh4#.*checkmate/i);
  });

  it('names a forced mate further away', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2';
    expect(coachWrong(fen, 'b8c6', { cp: null, mate: 3 })).toMatch(/force mate/i);
  });

  it('names the piece their reply wins', () => {
    // Black to move can take the white queen on d4 with the e5 pawn
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/3Q4/8/PPP1PPPP/RNB1KBNR b KQkq - 0 2';
    expect(coachWrong(fen, 'e5d4', { cp: 900, mate: null })).toMatch(/exd4.*queen/i);
  });

  it('falls back to the evaluation swing', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(coachWrong(fen, 'e7e5', { cp: 150, mate: null })).toMatch(/e5/);
  });

  it('survives a bad reply', () => {
    expect(() => coachWrong('8/8/8/8/8/8/8/K6k w - - 0 1', 'a8a1', { cp: 0, mate: null })).not.toThrow();
  });
});

describe('coachNoticed', async () => {
  const { coachNoticed } = await import('../src/train/coach');
  const label = (t: string) => ({ fork: 'Forks', pin: 'Pins' }[t] ?? t);
  it('names the theme behind most misses', () => {
    expect(coachNoticed(['fork', 'pin', 'fork', 'fork'], label)).toMatch(/3 of your 4 misses were forks/);
  });
  it('stays quiet when nothing stands out', () => {
    expect(coachNoticed(['fork'], label)).toBeNull();
    expect(coachNoticed(['fork', 'pin'], label)).toBeNull();
  });
});
