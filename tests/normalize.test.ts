import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fromChesscom, fromLichess, parsePgnClocks, chesscomOpeningFamily } from '../src/ingest/normalize';

// one real player's recent chess.com games: gitignored, so these tests run locally and skip in CI
const RECENT = new URL('./fixtures/golden/recent.json', import.meta.url);
const hasRecent = existsSync(RECENT);
const recent = hasRecent ? JSON.parse(readFileSync(RECENT, 'utf8')) : [];
const lichessLines = readFileSync(new URL('./fixtures/lichess-sample.ndjson', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l));

describe('parsePgnClocks', () => {
  it('reads %clk comments as seconds', () => {
    const pgn = '1. e4 {[%clk 0:03:01.3]} 1... e5 {[%clk 0:02:59]} 2. Nf3 {[%clk 1:00:00]}';
    expect(parsePgnClocks(pgn)).toEqual([181.3, 179, 3600]);
  });
  it('returns [] when there are no clocks', () => {
    expect(parsePgnClocks('1. e4 e5')).toEqual([]);
  });
});

describe('chesscomOpeningFamily', () => {
  it('cuts the move list and keeps at most four words', () => {
    expect(chesscomOpeningFamily('https://www.chess.com/openings/Caro-Kann-Defense-Advance-Variation-3...Bf5'))
      .toBe('Caro Kann Defense Advance');
    expect(chesscomOpeningFamily('https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.d3'))
      .toBe('Italian Game Two Knights');
    expect(chesscomOpeningFamily(undefined)).toBe('Unknown');
  });
});

describe.runIf(hasRecent)('fromChesscom', () => {
  it('normalizes a drawn game from the black side', () => {
    const g = fromChesscom(recent[0], 'magmuscarlsun');
    expect(g).not.toBeNull();
    expect(g!.color).toBe('black');
    expect(g!.outcome).toBe('D');
    expect(g!.how).toBe('agreed');
    expect(g!.timeClass).toBe('blitz');
    expect(g!.control).toBe('180+2');
    expect(g!.rating).toBe(1055);
    expect(g!.oppRating).toBe(1070);
    expect(g!.clocks[0]).toBeCloseTo(181.3);
    expect(g!.plies).toBe(g!.clocks.length);
    expect(g!.end).toBe(recent[0].end_time * 1000);
  });

  it('is case-insensitive on the username and skips variants', () => {
    expect(fromChesscom(recent[0], 'MagmusCarlsun')!.color).toBe('black');
    expect(fromChesscom({ ...recent[0], rules: 'chess960' }, 'magmuscarlsun')).toBeNull();
  });

  it('uses the loser result as "how" for a win', () => {
    const win = recent.find((r: any) => r.black.username === 'magmuscarlsun' && r.black.result === 'win');
    const g = fromChesscom(win, 'magmuscarlsun')!;
    expect(g.outcome).toBe('W');
    expect(g.how).toBe(win.white.result);
  });
});

describe('fromLichess', () => {
  it('normalizes ndjson games with centisecond clocks', () => {
    const g = fromLichess(lichessLines[0], 'EricRosen')!;
    expect(g.source).toBe('lichess');
    expect(g.color).toBe('black');
    expect(g.outcome).toBe('L');
    expect(g.how).toBe('resigned');
    expect(g.timeClass).toBe('blitz');
    expect(g.control).toBe('180+2');
    expect(g.clocks[0]).toBeCloseTo(180.03);
    expect(g.plies).toBeGreaterThan(20);
    expect(g.opening.startsWith('Scotch Game')).toBe(true);
    expect(g.url).toBe('https://lichess.org/P9zfmEND');
    expect(g.pgn).toContain('[GameId');
  });
});
