/** "Learn this opening": one line of one player's repertoire, seen through their own games in it. */
import type { Color, Game } from '../types';
import { bookName, type Book, type Node } from './tree';

/** The player's games in one opening family (as the ingest step names it), with one colour. */
export function gamesInOpening(games: readonly Game[], family: string, color: Color): Game[] {
  return games.filter((g) => g.color === color && g.opening === family);
}

/** How many games a branch needs before it says anything: a tenth of the line, kept between 3 and 15. */
export function studyMinNode(games: number): number {
  return Math.max(3, Math.min(15, Math.round(games / 10)));
}

export interface LineMove {
  san: string;
  ply: number;
  /** still inside named opening theory (the book knows this position or a deeper one on the line) */
  inBook: boolean;
}

/** The player's main line, move by move, with where it leaves the book. */
export function bookStatus(line: readonly Node[], book: Book): LineMove[] {
  const last = line.at(-1);
  const bookPly = last ? bookName(book, last.path)?.bookPly ?? 0 : 0;
  return line.map((n, i) => ({ san: n.san, ply: i + 1, inBook: i + 1 <= bookPly }));
}
