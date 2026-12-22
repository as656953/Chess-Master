/** Engine check of the player's usual opening moves, and drill cards for them. */
import { Chess } from 'chess.js';
import type { Analyzer } from '../engine/uci';
import { scoreToCp, winChance, uciLineToSan } from '../engine/review';
import type { Color } from '../types';
import { cardId, type TrainCard } from '../train/cards';
import { newSrsCard } from '../train/srs';

export const OPENING_DEPTH = 14;
/** Win-chance drop above which a usual move is called dubious (about a third of a pawn near equality). */
const DUBIOUS = 0.06;

/** FEN after playing `path`, plus `move` converted to UCI. Null if the path or move is illegal. */
export function fenAfter(path: string, move: string): { fen: string; uci: string } | null {
  const c = new Chess();
  try {
    for (const san of path.split(' ').filter(Boolean)) c.move(san);
    const fen = c.fen();
    const m = c.move(move);
    return { fen, uci: m.from + m.to + (m.promotion ?? '') };
  } catch {
    return null;
  }
}

/** "Caro-Kann Defense: Advance Variation, Short Variation" -> Lichess OpeningTags, most specific first. */
export function puzzleTagsFor(name: string): string[] {
  const clean = (s: string) => s.replace(/['’.]/g, '').replace(/[:,]/g, '').trim().replace(/\s+/g, '_');
  const [family, rest] = name.split(':');
  const variations = rest ? rest.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const out: string[] = [];
  for (let i = variations.length; i >= 0; i--) out.push(clean([family, ...variations.slice(0, i)].join(' ')));
  return out;
}

const words = (s: string) => s.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Puzzle shard for an opening family as the ingest step names it ("Caro Kann Defense Advance"; no hyphen, no
 * "Variation"). Exact line first, else the longest shipped family that the name starts with.
 */
export function openingTagFor(family: string, tags: readonly string[]): string | null {
  const f = words(family);
  if (!f) return null;
  const norm = tags.map((t) => [t, words(t)] as const);
  const exact = norm.find(([, n]) => n === f || n === `${f} variation`);
  if (exact) return exact[0];
  const prefix = norm.filter(([, n]) => f.startsWith(`${n} `)).sort((x, y) => y[1].length - x[1].length)[0];
  return prefix?.[0] ?? null;
}

export interface DecisionVerdict {
  path: string;
  fen: string;
  usualSan: string;
  usualUci: string;
  bestSan: string | null;
  bestUci: string | null;
  sound: boolean;
  /** win-chance lost by the usual move vs the engine's best */
  drop: number;
}

export async function judgeDecision(path: string, usual: string, an: Analyzer, depth = OPENING_DEPTH): Promise<DecisionVerdict | null> {
  const r = fenAfter(path, usual);
  if (!r) return null;
  const before = await an.analyse(r.fen, depth);
  const bestUci = before.pv[0] ?? null;
  const bestSan = bestUci ? uciLineToSan(r.fen, [bestUci], 1)[0] ?? null : null;
  if (bestUci === r.uci) return { path, fen: r.fen, usualSan: usual, usualUci: r.uci, bestSan, bestUci, sound: true, drop: 0 };
  const board = new Chess(r.fen);
  board.move(usual);
  const after = await an.analyse(board.fen(), depth);
  const drop = Math.max(0, winChance(scoreToCp(before)) - winChance(0 - scoreToCp(after)));
  return { path, fen: r.fen, usualSan: usual, usualUci: r.uci, bestSan, bestUci, sound: drop < DUBIOUS, drop: Math.round(drop * 1000) / 1000 };
}

/** Cards: your sound repertoire moves to remember, and fixes where the engine prefers another move. */
export async function openingCards(
  verdicts: readonly (DecisionVerdict & { n: number; score: number })[], color: Color, name: string,
): Promise<TrainCard[]> {
  const out: TrainCard[] = [];
  for (const v of verdicts) {
    const line = v.path ? `after ${numbered(v.path)}` : 'from the start';
    out.push({
      id: cardId('opening', color, v.path || 'start'),
      kind: 'opening',
      fen: v.fen,
      orientation: color,
      solution: [v.sound ? v.usualUci : (v.bestUci as string)],
      prompt: v.sound
        ? `${name}: your move ${line}. (You've played ${v.usualSan} here ${v.n} times.)`
        : `${name}: ${line} you usually play ${v.usualSan} (${v.score}% in ${v.n} games). The engine prefers another move. Find it.`,
      themes: ['opening'],
      srs: await newSrsCard(),
      createdAt: Date.now(),
    });
  }
  return out;
}

/** "e4 c6 d4" -> "1.e4 c6 2.d4" */
export function numbered(path: string): string {
  return path.split(' ').map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.${m}` : m)).join(' ');
}
