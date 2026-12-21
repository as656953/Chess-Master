/**
 * Name the tactic behind a mistake, using Lichess puzzle theme names so we can serve matching puzzles.
 * Input: the position before the player's move, the move, and the opponent's best line after it (SAN).
 * Pure chess.js geometry: no engine calls.
 */
import { Chess, type Square, type Color as C, type PieceSymbol } from 'chess.js';

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const FILES = 'abcdefgh';

export type Theme =
  | 'hangingPiece' | 'fork' | 'discoveredAttack' | 'pin' | 'mate' | 'mateIn1' | 'mateIn2' | 'mateIn3' | 'backRankMate';

export function tagMistake(fen: string, playedSan: string, refutation: readonly string[]): Theme[] {
  if (!refutation.length) return [];
  const board = new Chess(fen);
  try {
    board.move(playedSan);
  } catch {
    return [];
  }
  const me: C = board.turn() === 'w' ? 'b' : 'w'; // the player who made the mistake
  const tags = new Set<Theme>();

  // mate in the line?
  const mateAt = refutation.findIndex((s) => s.endsWith('#'));
  if (mateAt >= 0 && mateAt % 2 === 0) {
    tags.add('mate');
    const n = mateAt / 2 + 1;
    if (n <= 3) tags.add(`mateIn${n}` as Theme);
    if (isBackRankMate(board, refutation.slice(0, mateAt + 1))) tags.add('backRankMate');
  }

  const before = new Chess(board.fen());
  let reply;
  try {
    reply = board.move(refutation[0]);
  } catch {
    return [...tags];
  }

  if (reply.captured && isHangingCapture(before, board, reply.to as Square, reply.captured, reply.piece)) tags.add('hangingPiece');
  if (isFork(board, reply.to as Square, me)) tags.add('fork');
  if (isDiscovered(before, board, reply.from as Square, reply.to as Square, me)) tags.add('discoveredAttack');
  if (!reply.captured && pinsAttacked(board, reply.to as Square, me)) tags.add('pin');
  return [...tags];
}

/** Captured piece wasn't defended, or was worth more than the piece that took it. */
function isHangingCapture(_before: Chess, after: Chess, sq: Square, captured: PieceSymbol, capturer: PieceSymbol): boolean {
  if (captured === 'p') return false;
  const canRecapture = after.moves({ verbose: true }).some((m) => m.to === sq);
  return !canRecapture || VALUE[captured] > VALUE[capturer];
}

/** The moved piece now attacks two or more valuable targets (king, or pieces worth at least as much / undefended). */
function isFork(board: Chess, from: Square, victim: C): boolean {
  const piece = board.get(from);
  if (!piece) return false;
  const targets = attackedBy(board, from).filter((sq) => {
    const t = board.get(sq);
    if (!t || t.color !== victim) return false;
    if (t.type === 'k') return true;
    return VALUE[t.type] > VALUE[piece.type] || (t.type !== 'p' && !defended(board, sq, victim));
  });
  return targets.length >= 2;
}

/** A line piece behind the moved piece now hits the king or a piece worth 3+. */
function isDiscovered(before: Chess, after: Chess, from: Square, movedTo: Square, victim: C): boolean {
  const attacker = victim === 'w' ? 'b' : 'w';
  for (const sq of allSquares()) {
    const p = after.get(sq);
    if (!p || p.color !== attacker || !'brq'.includes(p.type) || sq === movedTo) continue;
    const was = new Set(attackedBy(before, sq));
    for (const t of attackedBy(after, sq)) {
      if (was.has(t)) continue;
      const v = after.get(t);
      if (v && v.color === victim && (v.type === 'k' || VALUE[v.type] >= 3) && between(sq, t).includes(from)) return true;
    }
  }
  return false;
}

/** The moved piece attacks a victim piece that is pinned to its king. */
function pinsAttacked(board: Chess, from: Square, victim: C): boolean {
  for (const sq of attackedBy(board, from)) {
    const t = board.get(sq);
    if (!t || t.color !== victim || t.type === 'k' || t.type === 'p') continue;
    if (isPinned(board, sq, victim)) return true;
  }
  return false;
}

function isPinned(board: Chess, sq: Square, color: C): boolean {
  const copy = new Chess(board.fen());
  copy.remove(sq);
  const king = findKing(copy, color);
  return !!king && copy.isAttacked(king, color === 'w' ? 'b' : 'w') && !board.isAttacked(king, color === 'w' ? 'b' : 'w');
}

function isBackRankMate(start: Chess, line: readonly string[]): boolean {
  const b = new Chess(start.fen());
  for (const s of line) b.move(s);
  if (!b.isCheckmate()) return false;
  const loser = b.turn();
  const k = findKing(b, loser);
  if (!k) return false;
  const rank = Number(k[1]);
  return (loser === 'w' && rank === 1) || (loser === 'b' && rank === 8);
}

/** Squares a piece on `sq` attacks (geometry plus blocking), regardless of whose turn it is. */
function attackedBy(board: Chess, sq: Square): Square[] {
  const p = board.get(sq);
  if (!p) return [];
  const f = FILES.indexOf(sq[0]), r = Number(sq[1]);
  const out: Square[] = [];
  const at = (df: number, dr: number): Square | null => {
    const nf = f + df, nr = r + dr;
    return nf >= 0 && nf < 8 && nr >= 1 && nr <= 8 ? (`${FILES[nf]}${nr}` as Square) : null;
  };
  const ray = (df: number, dr: number) => {
    for (let i = 1; i < 8; i++) {
      const s = at(df * i, dr * i);
      if (!s) break;
      out.push(s);
      if (board.get(s)) break;
    }
  };
  const steps = (ds: number[][]) => ds.forEach(([a, b]) => { const s = at(a, b); if (s) out.push(s); });
  switch (p.type) {
    case 'p': steps(p.color === 'w' ? [[-1, 1], [1, 1]] : [[-1, -1], [1, -1]]); break;
    case 'n': steps([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]); break;
    case 'k': steps([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]); break;
    default:
      if (p.type !== 'r') [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => ray(a, b));
      if (p.type !== 'b') [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => ray(a, b));
  }
  return out;
}

function defended(board: Chess, sq: Square, color: C): boolean {
  return board.isAttacked(sq, color);
}

function findKing(board: Chess, color: C): Square | null {
  for (const sq of allSquares()) {
    const p = board.get(sq);
    if (p && p.type === 'k' && p.color === color) return sq;
  }
  return null;
}

function allSquares(): Square[] {
  const out: Square[] = [];
  for (const f of FILES) for (let r = 1; r <= 8; r++) out.push(`${f}${r}` as Square);
  return out;
}

/** Squares strictly between two squares on a line (empty if not aligned). */
function between(a: Square, b: Square): Square[] {
  const fa = FILES.indexOf(a[0]), ra = Number(a[1]), fb = FILES.indexOf(b[0]), rb = Number(b[1]);
  const df = Math.sign(fb - fa), dr = Math.sign(rb - ra);
  if (!(fa === fb || ra === rb || Math.abs(fb - fa) === Math.abs(rb - ra))) return [];
  const out: Square[] = [];
  for (let f = fa + df, r = ra + dr; f !== fb || r !== rb; f += df, r += dr) out.push(`${FILES[f]}${r}` as Square);
  return out;
}
