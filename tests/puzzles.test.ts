import { describe, expect, it } from 'vitest';
import { parsePuzzleLine, isQuality, bandOf, PuzzleSelector, THEMES } from '../tools/puzzles-lib';
import { puzzleSide, pickPuzzles, updatePuzzleRating } from '../src/train/puzzles';

const LINE = '00008,r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24,f2g3 e6e7 b2b1 b3c1 b1c1 h6c1,1913,75,95,8512,crushing hangingPiece long middlegame,https://lichess.org/787zsVup/black#47,Caro-Kann_Defense Caro-Kann_Defense_Advance_Variation,';

describe('puzzle csv parsing', () => {
  it('parses a Lichess puzzle row', () => {
    const p = parsePuzzleLine(LINE)!;
    expect(p.id).toBe('00008');
    expect(p.moves).toEqual(['f2g3', 'e6e7', 'b2b1', 'b3c1', 'b1c1', 'h6c1']);
    expect(p.rating).toBe(1913);
    expect(p.popularity).toBe(95);
    expect(p.plays).toBe(8512);
    expect(p.themes).toContain('hangingPiece');
    expect(p.openings).toEqual(['Caro-Kann_Defense', 'Caro-Kann_Defense_Advance_Variation']);
  });
  it('rejects the header and broken rows', () => {
    expect(parsePuzzleLine('PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags')).toBeNull();
    expect(parsePuzzleLine('abc,,')).toBeNull();
  });
  it('keeps only popular, well-played, stable puzzles', () => {
    const p = parsePuzzleLine(LINE)!;
    expect(isQuality(p)).toBe(true);
    expect(isQuality({ ...p, popularity: 60 })).toBe(false);
    expect(isQuality({ ...p, plays: 100 })).toBe(false);
    expect(isQuality({ ...p, rd: 140 })).toBe(false);
  });
  it('buckets ratings into 200-point bands within 400..2600', () => {
    expect(bandOf(1913)).toBe(1800);
    expect(bandOf(250)).toBe(400);
    expect(bandOf(3100)).toBe(2600);
  });
});

describe('PuzzleSelector', () => {
  it('caps each theme/band and each opening shard', () => {
    const sel = new PuzzleSelector({ perThemeBand: 2, perOpening: 3 });
    const base = parsePuzzleLine(LINE)!;
    for (let i = 0; i < 10; i++) sel.add({ ...base, id: `p${i}` });
    const out = sel.result({ minOpeningPuzzles: 1, maxOpenings: 10 });
    expect(out.themes.hangingPiece['1800']).toHaveLength(2);
    expect(THEMES).toContain('hangingPiece');
    expect(out.openings['Caro-Kann_Defense_Advance_Variation']).toHaveLength(3);
  });
});

describe('in-app puzzle helpers', () => {
  it('the solver plays the side that moves after the first (opponent) move', () => {
    expect(puzzleSide('r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24')).toBe('white');
  });

  it('picks puzzles near the rating, from the weakest themes first', () => {
    const shard = (theme: string, r: number) => Array.from({ length: 5 }, (_, i) => ({ id: `${theme}${r}${i}`, fen: 'x', moves: ['a', 'b'], rating: r + i * 10, themes: [theme] }));
    const pool = { fork: [...shard('fork', 1000), ...shard('fork', 1600)], pin: shard('pin', 1000) };
    const picked = pickPuzzles(pool, [{ theme: 'fork', weight: 3 }, { theme: 'pin', weight: 1 }], 1050, 4, new Set());
    expect(picked).toHaveLength(4);
    expect(picked.filter((p) => p.themes.includes('fork')).length).toBe(3);
    expect(picked.every((p) => Math.abs(p.rating - 1050) <= 250)).toBe(true);
  });

  it('moves the puzzle rating up on a solve and down on a miss', () => {
    expect(updatePuzzleRating(1200, 1300, true)).toBeGreaterThan(1200);
    expect(updatePuzzleRating(1200, 1100, false)).toBeLessThan(1200);
  });
});
