import { describe, expect, it } from 'vitest';
import { sanTokens, buildTree, resultDrops, mainLine, bookName, userDecisions } from '../src/openings/tree';
import type { Game } from '../src/types';

const pgn = (moves: string) => `[Event "x"]\n[White "a"]\n\n${moves} *`;
const g = (moves: string, outcome: Game['outcome'], color: Game['color'] = 'black'): Game => ({
  id: Math.random().toString(36), url: 'u', source: 'chesscom', end: 0, color, timeClass: 'blitz', control: '180+2',
  rated: true, outcome, how: 'x', rating: 1000, oppRating: 1000, opp: 'o', opening: 'x', plies: 0, clocks: [], pgn: pgn(moves),
});

const BOOK = { 'e4 c6': ['B10', 'Caro-Kann Defense'], 'e4 c6 d4 d5': ['B12', 'Caro-Kann Defense'], 'e4 c6 d4 d5 e5': ['B12', 'Caro-Kann Defense: Advance Variation'], 'e4 c6 d4 d5 e5 Bf5': ['B12', 'Caro-Kann Defense: Advance Variation'] } as Record<string, [string, string]>;

describe('sanTokens', () => {
  it('reads moves from a PGN with tags and clock comments', () => {
    expect(sanTokens('[Event "x"]\n\n1. e4 {[%clk 0:03:00]} 1... c6 {[%clk 0:03:00]} 2. d4 d5 1-0', 10)).toEqual(['e4', 'c6', 'd4', 'd5']);
  });
});

describe('repertoire tree', () => {
  const games = [
    ...Array.from({ length: 20 }, () => g('1. e4 c6 2. d4 d5 3. Nc3 dxe4', 'W')),
    ...Array.from({ length: 20 }, (_, i) => g('1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6', i < 6 ? 'W' : 'L')),
    ...Array.from({ length: 5 }, () => g('1. d4 d5', 'D')),
    g('1. e4 e5', 'W', 'white'),
  ];
  const tree = buildTree(games, 'black', 12);

  it('counts games and scores per node for one color only', () => {
    expect(tree.n).toBe(45);
    const e4 = tree.children.find((c) => c.san === 'e4')!;
    expect(e4.n).toBe(40);
    expect(e4.score).toBe(65); // 26 wins of 40
  });

  it('finds where results drop', () => {
    const drops = resultDrops(tree, 15);
    expect(drops[0].path).toBe('e4 c6 d4 d5 e5');
    expect(drops[0].score).toBe(30);
    expect(drops[0].parentScore).toBe(65);
  });

  it('follows the main line and names it from the book', () => {
    const line = mainLine(tree, 10);
    expect(line.map((n) => n.san).slice(0, 4)).toEqual(['e4', 'c6', 'd4', 'd5']);
    expect(bookName(BOOK, 'e4 c6 d4 d5 e5 Bf5 Nf3 e6')).toEqual({ eco: 'B12', name: 'Caro-Kann Defense: Advance Variation', bookPly: 6 });
  });

  it('lists the player’s own decisions with their most played move', () => {
    const d = userDecisions(tree, 'black', 10);
    const afterE5 = d.find((x) => x.path === 'e4 c6 d4 d5 e5')!;
    expect(afterE5.move).toBe('Bf5');
    expect(afterE5.n).toBe(20);
    expect(d.every((x) => x.ply % 2 === 1)).toBe(true); // black moves at odd plies (0-based)
  });
});
