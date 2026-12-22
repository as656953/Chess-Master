import { describe, expect, it } from 'vitest';
import { gamesInOpening, studyMinNode, bookStatus } from '../src/openings/study';
import type { Game } from '../src/types';
import type { Node } from '../src/openings/tree';

const g = (id: string, opening: string, color: Game['color']): Game => ({
  id, url: '', source: 'chesscom', end: 0, color, timeClass: 'blitz', control: '180', rated: true, outcome: 'W', how: '',
  rating: 0, oppRating: 0, opp: '', opening, plies: 40, clocks: [], pgn: '1. e4 c6 *',
});

describe('gamesInOpening', () => {
  it('keeps the games of that line, played with that colour', () => {
    const games = [g('1', 'Caro Kann Defense Advance', 'black'), g('2', 'Caro Kann Defense Advance', 'white'), g('3', 'Caro Kann Defense', 'black'), g('4', 'Caro Kann Defense Advance', 'black')];
    expect(gamesInOpening(games, 'Caro Kann Defense Advance', 'black').map((x) => x.id)).toEqual(['1', '4']);
  });
});

describe('studyMinNode', () => {
  it('scales the "enough games" bar to the line, between 3 and 15', () => {
    expect(studyMinNode(20)).toBe(3);
    expect(studyMinNode(80)).toBe(8);
    expect(studyMinNode(400)).toBe(15);
  });
});

describe('bookStatus', () => {
  const node = (path: string, san: string): Node => ({ path, san, n: 10, W: 5, D: 0, L: 5, score: 50, children: new Map() } as unknown as Node);
  it('marks the moves of your main line that are still named theory', () => {
    const line = [node('e4', 'e4'), node('e4 c6', 'c6'), node('e4 c6 d4', 'd4'), node('e4 c6 d4 d5', 'd5'), node('e4 c6 d4 d5 h4', 'h4')];
    const book = { 'e4': ['B00', "King's Pawn"], 'e4 c6': ['B10', 'Caro-Kann Defense'], 'e4 c6 d4 d5': ['B12', 'Caro-Kann Defense'] } as Record<string, [string, string]>;
    expect(bookStatus(line, book)).toEqual([
      { san: 'e4', ply: 1, inBook: true }, { san: 'c6', ply: 2, inBook: true }, { san: 'd4', ply: 3, inBook: true },
      { san: 'd5', ply: 4, inBook: true }, { san: 'h4', ply: 5, inBook: false },
    ]);
  });
});
