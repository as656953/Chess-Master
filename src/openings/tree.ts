/** Repertoire tree from the player's own games, and what it says about their openings. */
import type { Color, Game } from '../types';
import { pgnToSanPath } from './san';

export interface Node {
  san: string;
  /** moves from the start, space separated */
  path: string;
  /** plies played to reach this node */
  ply: number;
  n: number;
  W: number;
  D: number;
  L: number;
  /** score % (wins + half draws), one decimal */
  score: number;
  children: Node[];
}

export type Book = Record<string, [string, string]>;

/** First `max` SAN moves of a PGN (tags and comments stripped). */
export function sanTokens(pgn: string, max: number): string[] {
  const body = pgn.replace(/\[[^\]]*\]/g, ' ');
  const path = pgnToSanPath(body);
  return path ? path.split(' ').slice(0, max) : [];
}

export function buildTree(games: readonly Game[], color: Color, maxPly = 14): Node {
  const root = node('', '', 0);
  const index = new Map<string, Node>([['', root]]);
  for (const g of games) {
    if (g.color !== color || !g.pgn) continue;
    const moves = sanTokens(g.pgn, maxPly);
    add(root, g.outcome);
    let path = '';
    let parent = root;
    for (let i = 0; i < moves.length; i++) {
      path = path ? `${path} ${moves[i]}` : moves[i];
      let child = index.get(path);
      if (!child) {
        child = node(moves[i], path, i + 1);
        index.set(path, child);
        parent.children.push(child);
      }
      add(child, g.outcome);
      parent = child;
    }
  }
  finalize(root);
  return root;
}

function node(san: string, path: string, ply: number): Node {
  return { san, path, ply, n: 0, W: 0, D: 0, L: 0, score: 0, children: [] };
}

function add(n: Node, o: Game['outcome']) {
  n.n++;
  if (o === 'W') n.W++; else if (o === 'D') n.D++; else n.L++;
}

function finalize(n: Node) {
  n.score = n.n ? Math.round(((n.W + 0.5 * n.D) / n.n) * 1000) / 10 : 0;
  n.children.sort((a, b) => b.n - a.n);
  n.children.forEach(finalize);
}

export interface Drop {
  path: string;
  san: string;
  n: number;
  score: number;
  parentScore: number;
}

/** Nodes (with at least `minN` games) where the score falls 10+ points below the parent's. Worst first. */
export function resultDrops(root: Node, minN: number): Drop[] {
  const out: Drop[] = [];
  const walk = (p: Node) => {
    for (const c of p.children) {
      if (c.n >= minN && p.score - c.score >= 10) out.push({ path: c.path, san: c.san, n: c.n, score: c.score, parentScore: p.score });
      walk(c);
    }
  };
  walk(root);
  return out.sort((a, b) => (b.parentScore - b.score) * b.n - (a.parentScore - a.score) * a.n);
}

/** Most-played line, while each step has at least `minN` games. */
export function mainLine(root: Node, minN: number): Node[] {
  const line: Node[] = [];
  let cur = root;
  while (cur.children[0] && cur.children[0].n >= minN) {
    cur = cur.children[0];
    line.push(cur);
  }
  return line;
}

/** Deepest named book position along a SAN path. */
export function bookName(book: Book, path: string): { eco: string; name: string; bookPly: number } | null {
  const moves = path.split(' ');
  for (let i = moves.length; i > 0; i--) {
    const hit = book[moves.slice(0, i).join(' ')];
    if (hit) return { eco: hit[0], name: hit[1], bookPly: i };
  }
  return null;
}

export interface Decision {
  /** position path before the player's move */
  path: string;
  ply: number;
  /** the player's most played move here */
  move: string;
  n: number;
  score: number;
}

/** Positions where it's the player's move, reached in at least `minN` games, with their usual choice. */
export function userDecisions(root: Node, color: Color, minN: number): Decision[] {
  const out: Decision[] = [];
  const myPly = color === 'white' ? 0 : 1;
  const walk = (p: Node) => {
    if (p.ply % 2 === myPly && p.n >= minN && p.children[0]) {
      const top = p.children[0];
      out.push({ path: p.path, ply: p.ply, move: top.san, n: top.n, score: top.score });
    }
    p.children.forEach(walk);
  };
  walk(root);
  return out.sort((a, b) => b.n - a.n);
}
