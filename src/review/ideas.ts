/**
 * The idea behind a move in one plain sentence, built only from board facts (chess.js geometry and the
 * engine's own line): mate, forks, pins, discovered attacks, winning a piece, threats, then careful quiet-move
 * wording. Nothing is guessed; when no fact fits, it says only that the engine prefers the move.
 */
import { Chess, type Color as C, type PieceSymbol, type Square } from 'chess.js';
import { defended, lineFacts, VALUE } from '../train/tagger';

const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** Before this ply a minor piece leaving its home rank counts as developing. */
const OPENING_PLIES = 24;

const names = (ps: readonly PieceSymbol[]): string => {
  const uniq = [...new Set(ps)].map((p) => NAME[p]);
  return uniq.length <= 1 ? uniq.join('') : `${uniq.slice(0, -1).join(', ')} and ${uniq.at(-1)}`;
};
const pawnsText = (cp: number) => `${(Math.abs(cp) / 100).toFixed(1)} pawns`;

export interface BestOpts {
  /** ply of the move, for "develops" */
  ply: number;
  /** how much better than the move played, in centipawns (for the fallback) */
  cpLoss?: number;
  /** only a concrete fact; no "the engine prefers it" fallback */
  concreteOnly?: boolean;
}

/** Why the engine's move (line[0], from `fen`) is good. Null when the line can't be read. */
export function bestIdea(fen: string, line: readonly string[], opts: BestOpts): string | null {
  const f = lineFacts(fen, line);
  if (!f) return null;
  const b = f.san;
  if (b.endsWith('#')) return `${b} is checkmate.`;
  if (f.mateIn !== null) return `${b} starts a forced mate in ${f.mateIn}.`;
  if (f.fork.length >= 2) return `${b} forks the ${names(f.fork)}.`;
  if (f.captured && f.hanging) return `${b} wins the ${NAME[f.captured]}.`;
  if (f.pin) return `${b} pins the ${NAME[f.pin]} to the king.`;
  if (f.discovered) return `${b} uncovers an attack on the ${NAME[f.discovered]}.`;
  if (f.captured && f.captured !== 'p') {
    return isTrade(fen, line) ? `${b} trades ${NAME[f.captured]}s.` : `${b} takes the ${NAME[f.captured]}.`;
  }
  const won = swing(fen, line);
  if (won && won.delta >= 1) return `${b} wins material: the engine’s line ends ${amount(won.delta)} up.`;
  if (f.check) return `${b} gives check.`;
  const threat = threatAfter(fen, line[0]);
  if (threat) return threat === 'mate' ? `${b} threatens mate.` : `${b} threatens to win the ${NAME[threat.piece]} on ${threat.square}.`;
  const quiet = quietIdea(fen, line[0], opts.ply);
  if (quiet) return `${b} ${quiet}.`;
  if (opts.concreteOnly) return null;
  return opts.cpLoss && opts.cpLoss >= 50 ? `The engine prefers ${b} here, by about ${pawnsText(opts.cpLoss)}.` : `${b} was the engine’s choice.`;
}

/** What the move played allowed: the facts of the opponent's best reply. Null without a reply to read. */
export function playedIdea(fen: string, played: string, refutation: readonly string[]): string | null {
  if (!refutation.length) return null;
  const board = new Chess(fen);
  let mine;
  try {
    mine = board.move(played);
  } catch {
    return null;
  }
  const f = lineFacts(board.fen(), refutation);
  if (!f) return null;
  const r = f.san;
  // the reply takes back on the square your move just captured on: an exchange, not a piece left hanging
  const replyTo = new Chess(board.fen()).move(refutation[0]).to;
  const recapture = !!(mine.captured && f.captured && replyTo === mine.to);
  if (r.endsWith('#')) return `After ${played}, ${r} is checkmate.`;
  if (f.mateIn !== null) return `It allows a forced mate in ${f.mateIn}, starting with ${r}.`;
  if (f.fork.length >= 2) return `It allows ${r}, forking your ${names(f.fork)}.`;
  if (recapture && VALUE[f.captured!] > VALUE[mine.captured!]) {
    return `It gives up your ${NAME[f.captured!]} for a ${NAME[mine.captured!]}: ${r} takes it back.`;
  }
  if (f.captured && f.hanging && !recapture) return `It leaves your ${NAME[f.captured]} hanging: ${r} takes it.`;
  if (f.discovered) return `It allows ${r}, uncovering an attack on your ${NAME[f.discovered]}.`;
  if (f.pin) return `It allows ${r}, pinning your ${NAME[f.pin]}.`;
  // counted from before your move, so what it captured is included
  const net = swing(fen, [played, ...refutation]);
  if (net && net.delta <= -1) return `It loses material: after ${r}, the engine’s line ends ${amount(-net.delta)} down for you.`;
  if (f.check && !recapture) return `It allows ${r}, with check.`;
  return null;
}

const AMOUNT = ['', 'a pawn', 'two pawns', 'a piece', 'a piece and a pawn'];
const amount = (n: number) => (n < AMOUNT.length ? AMOUNT[n] : 'a rook or more');

/**
 * Material won (+) or lost (-) by the side to move along the engine's line, counting only captures. Null when
 * the line can't be played, is a single move, or ends on a capture (an exchange still in progress proves nothing).
 */
function swing(fen: string, line: readonly string[]): { delta: number } | null {
  if (line.length < 2) return null;
  const board = new Chess(fen);
  const me = board.turn();
  let delta = 0;
  let last;
  for (const san of line) {
    try {
      last = board.move(san);
    } catch {
      return null;
    }
    if (last.captured) delta += (last.color === me ? 1 : -1) * VALUE[last.captured];
  }
  return last && !last.captured ? { delta } : null;
}

/** The capture is taken straight back by a piece of the same value: a trade. */
function isTrade(fen: string, line: readonly string[]): boolean {
  if (line.length < 2) return false;
  const board = new Chess(fen);
  try {
    const a = board.move(line[0]);
    const b = board.move(line[1]);
    return !!a.captured && b.to === a.to && b.captured === a.piece && VALUE[a.captured] === VALUE[a.piece];
  } catch {
    return false;
  }
}

/**
 * What the move threatens: pass the turn back (a "null move") and see what it could then win that it couldn't
 * before. Mate first, then the most valuable piece it could take for free or for less.
 */
function threatAfter(fen: string, san: string): 'mate' | { piece: PieceSymbol; square: Square } | null {
  const board = new Chess(fen);
  const me = board.turn();
  const before = winningCaptures(board, me);
  try {
    board.move(san);
  } catch {
    return null;
  }
  if (board.inCheck()) return null;
  const parts = board.fen().split(' ');
  parts[1] = me;
  parts[3] = '-';
  let passed: Chess;
  try {
    passed = new Chess(parts.join(' '));
  } catch {
    return null;
  }
  for (const m of passed.moves({ verbose: true })) {
    const c = new Chess(passed.fen());
    c.move(m.san);
    if (c.isCheckmate()) return 'mate';
  }
  const fresh = winningCaptures(passed, me).filter((w) => !before.some((x) => x.square === w.square && x.piece === w.piece));
  return fresh.sort((a, b) => VALUE[b.piece] - VALUE[a.piece])[0] ?? null;
}

/** Pieces `me` could take for free or for something cheaper (no pawns). */
function winningCaptures(board: Chess, me: C): { piece: PieceSymbol; square: Square }[] {
  const them: C = me === 'w' ? 'b' : 'w';
  return board.moves({ verbose: true })
    .filter((m) => m.captured && m.captured !== 'p' && m.captured !== 'k'
      && (!defended(board, m.to as Square, them) || VALUE[m.captured] > VALUE[m.piece]))
    .map((m) => ({ piece: m.captured as PieceSymbol, square: m.to as Square }));
}

/** Careful words for quiet moves (either side's, so no "your"): castling, developing, a passed pawn. */
function quietIdea(fen: string, san: string, ply: number): string | null {
  const board = new Chess(fen);
  let m;
  try {
    m = board.move(san);
  } catch {
    return null;
  }
  if (m.flags.includes('k') || m.flags.includes('q')) return 'gets the king to safety';
  const home = m.color === 'w' ? '1' : '8';
  if (ply < OPENING_PLIES && (m.piece === 'n' || m.piece === 'b') && m.from[1] === home) return `develops the ${NAME[m.piece]}`;
  if (m.piece === 'p' && !m.captured && isPassed(board, m.to as Square, m.color)) return 'pushes the passed pawn';
  return null;
}

/** No enemy pawn ahead of it on its own or a neighbouring file. */
function isPassed(board: Chess, sq: Square, color: C): boolean {
  const f = sq.charCodeAt(0), r = Number(sq[1]);
  for (let df = -1; df <= 1; df++) {
    const file = String.fromCharCode(f + df);
    if (file < 'a' || file > 'h') continue;
    for (let rr = 1; rr <= 8; rr++) {
      const ahead = color === 'w' ? rr > r : rr < r;
      if (!ahead) continue;
      const p = board.get(`${file}${rr}` as Square);
      if (p && p.type === 'p' && p.color !== color) return false;
    }
  }
  return true;
}
