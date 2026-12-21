/**
 * Per-move engine review of one game. Port of reference/analyze.py:
 * moves are labelled by the drop in win chance (Lichess-style), not raw centipawns,
 * so going from +8 to +5 is not called a blunder.
 */
import { Chess, type Move } from 'chess.js';
import type { Game } from '../types';
import { parsePgnClocks } from '../ingest/normalize';
import type { Analyzer, Eval } from './uci';
import { parseControl, timeSpent } from '../stats/think';

export type Label = 'inaccuracy' | 'mistake' | 'blunder';
export type Phase = 'opening' | 'middlegame' | 'endgame';

export interface MoveRow {
  ply: number;
  moveNo: number;
  mover: 'user' | 'opp';
  /** FEN before the move */
  fen: string;
  san: string;
  from: string;
  to: string;
  best: string | null;
  bestFrom: string | null;
  bestTo: string | null;
  /** engine line from the position before the move, in SAN */
  pv: string[];
  /** evals from the mover's point of view, centipawns, mate = ±(10000 - n) */
  cpBefore: number;
  cpAfter: number;
  cpl: number;
  winDrop: number;
  label: Label | null;
  /** seconds left after this move, if known */
  clock: number | null;
  phase: Phase;
  /** piece type the engine's best reply captures, if any (hung material) */
  replyCaptures: string | null;
  /** Clock Sense (user moves only; absent in reviews made before v0.3) */
  think?: {
    /** win-chance gap between the best and second-best move; null if not measured */
    gap: number | null;
    legal: number;
    recapture: boolean;
    /** seconds spent on this move, if the clocks say */
    secs: number | null;
  };
}

export interface GameReview {
  game: Game;
  moves: MoveRow[];
}

const MATE = 10000;
/** Two-line search depth for Clock Sense: enough to tell "only move" from "many moves", at a fraction of the cost. */
export const THINK_DEPTH = 10;
const PIECE_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

export function winChance(cp: number): number {
  return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
}

export function labelFor(drop: number): Label | null {
  if (drop >= 0.3) return 'blunder';
  if (drop >= 0.2) return 'mistake';
  if (drop >= 0.1) return 'inaccuracy';
  return null;
}

export function scoreToCp(e: Pick<Eval, 'cp' | 'mate'>): number {
  if (e.mate === null) return e.cp ?? 0;
  if (e.mate === 0) return -MATE;
  return e.mate > 0 ? MATE - e.mate : -MATE - e.mate;
}

export function phaseOf(fen: string, ply: number): Phase {
  if (ply < 24) return 'opening';
  let nonPawn = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VALUES[ch.toLowerCase()];
    if (v && ch.toLowerCase() !== 'p') nonPawn += v;
  }
  return nonPawn <= 26 ? 'endgame' : 'middlegame';
}

/** Convert UCI moves to SAN from a position; stops at the first illegal move. */
export function uciLineToSan(fen: string, line: readonly string[], max = 6): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line.slice(0, max)) {
    try {
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

function sameMove(m: Move, uci: string | undefined): boolean {
  return !!uci && m.from === uci.slice(0, 2) && m.to === uci.slice(2, 4) && (m.promotion ?? '') === (uci[4] ?? '');
}

export interface ReviewOptions {
  depth: number;
  /** measure best vs second-best on the player's moves (needs analyseMulti); default on */
  think?: boolean;
  /** depth for that two-line search; defaults to THINK_DEPTH (cheaper than the main search) */
  thinkDepth?: number;
  /** called after each analysed position, for progress bars */
  onPosition?: () => void;
}

export async function reviewGame(game: Game, an: Analyzer, opts: ReviewOptions): Promise<GameReview> {
  const loader = new Chess();
  loader.loadPgn(game.pgn);
  const history = loader.history({ verbose: true });
  const userIsWhite = game.color === 'white';
  const clocks = game.clocks.length ? game.clocks : parsePgnClocks(game.pgn);
  const board = new Chess(history[0]?.before ?? loader.fen());
  const ctl = parseControl(game.control);
  const measure = opts.think !== false && !!an.analyseMulti;

  let before = await an.analyse(board.fen(), opts.depth);
  opts.onPosition?.();
  const moves: MoveRow[] = [];

  for (let ply = 0; ply < history.length; ply++) {
    const h = history[ply];
    const moverIsWhite = board.turn() === 'w';
    const fen = board.fen();
    const best = before.pv[0];
    const bestSan = best ? uciLineToSan(fen, [best], 1)[0] ?? null : null;
    const pv = uciLineToSan(fen, before.pv);
    const isUser = moverIsWhite === userIsWhite;
    let think: MoveRow['think'];
    if (isUser) {
      const legal = board.moves().length;
      const prev = history[ply - 1];
      let gap: number | null = null;
      if (measure && legal > 1) {
        const lines = await an.analyseMulti!(fen, opts.thinkDepth ?? THINK_DEPTH, 2);
        if (lines.length >= 2) gap = Math.round((winChance(scoreToCp(lines[0])) - winChance(scoreToCp(lines[1]))) * 1000) / 1000;
      }
      think = { gap, legal, recapture: !!prev?.captured && !!h.captured && prev.to === h.to, secs: timeSpent(clocks, ply, ctl) };
    }
    board.move(h.san);

    let after: Eval | null = null;
    let cpAfter: number;
    if (board.isGameOver()) {
      cpAfter = board.isCheckmate() ? MATE : 0;
    } else {
      after = await an.analyse(board.fen(), opts.depth);
      opts.onPosition?.();
      cpAfter = 0 - scoreToCp(after); // flip to the mover's point of view
    }
    const cpBefore = scoreToCp(before);
    const isBest = sameMove(h, best);
    const drop = Math.max(0, winChance(cpBefore) - winChance(cpAfter));

    let replyCaptures: string | null = null;
    const reply = after?.pv[0];
    if (reply) {
      const victim = board.get(reply.slice(2, 4) as any);
      if (victim) replyCaptures = PIECE_NAMES[victim.type];
    }

    moves.push({
      ply,
      moveNo: Math.floor(ply / 2) + 1,
      mover: isUser ? 'user' : 'opp',
      fen,
      san: h.san,
      from: h.from,
      to: h.to,
      best: bestSan,
      bestFrom: best?.slice(0, 2) ?? null,
      bestTo: best?.slice(2, 4) ?? null,
      pv,
      cpBefore,
      cpAfter,
      cpl: isBest ? 0 : Math.max(0, Math.min(cpBefore, 1000) - Math.min(cpAfter, 1000)),
      winDrop: Math.round(drop * 1000) / 1000,
      label: isBest ? null : labelFor(drop),
      clock: clocks[ply] ?? null,
      phase: phaseOf(fen, ply),
      replyCaptures,
      ...(think ? { think } : {}),
    });
    if (after) before = after;
  }
  return { game, moves };
}
