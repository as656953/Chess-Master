/** The coach's voice: one short line before a position, and escalating hints. Pure: no DOM, no engine. */
import { Chess } from 'chess.js';
import type { CardKind } from './cards';

/** One sentence per puzzle theme: what to look for, not the answer. */
export const THEME_TIP: Record<string, string> = {
  hangingPiece: 'Something of theirs is loose. Find the piece nobody defends.',
  fork: 'Look for one square that attacks two things at once.',
  pin: 'A piece is stuck in front of something more valuable. Use it.',
  skewer: 'Line up against their big piece: when it moves, what’s behind it falls.',
  discoveredAttack: 'Move one piece out of the way and let the one behind it attack.',
  doubleCheck: 'Two checks at once: the king has to move.',
  backRankMate: 'Their king has no air. Which rank is weak?',
  mateIn1: 'There’s a mate in one. Check every check.',
  mateIn2: 'Mate in two. Start with the forcing moves: checks first.',
  mateIn3: 'Mate in three. Keep checking and take away the escape squares.',
  trappedPiece: 'One of their pieces has nowhere to go. Attack it.',
  deflection: 'A defender is doing an important job. Pull it away.',
  attraction: 'Lure their king or queen onto a bad square first.',
  capturingDefender: 'Take the piece that holds their position together.',
  defensiveMove: 'You’re under threat. Find the move that holds everything.',
  quietMove: 'No check, no capture: the key move is a quiet one.',
  intermezzo: 'Before the obvious recapture, is there something stronger in between?',
  xRayAttack: 'Your piece works through another one on the same line.',
  clearance: 'Clear a square or a line for a stronger piece.',
  sacrifice: 'Give something up to break through.',
  exposedKing: 'Their king is out in the open. Go after it.',
  advancedPawn: 'That far-advanced pawn is the star. Help it through.',
  promotion: 'A pawn is close to queening. Make it happen.',
  crushing: 'There’s a move that wins material outright.',
  rookEndgame: 'Rook endgame: activate the rook and cut off their king.',
  pawnEndgame: 'Pawn endgame: the king goes first. Think about the opposition.',
};

const GENERIC = 'Start with the forcing moves: checks, captures, then threats.';

/** Short, sayable clock time for a coach line. */
function said(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function tipFor(themes: readonly string[], focus: readonly string[] = []): string {
  const pick = themes.find((t) => focus.includes(t) && THEME_TIP[t]) ?? themes.find((t) => THEME_TIP[t]);
  return pick ? THEME_TIP[pick] : GENERIC;
}

/** Before a puzzle: react to their setup move (check or capture), then point at the theme. */
export function coachIntroPuzzle(fen: string, setupUci: string, themes: readonly string[], focus: readonly string[] = []): string {
  const tip = tipFor(themes, focus);
  let m;
  try {
    m = new Chess(fen).move({ from: setupUci.slice(0, 2), to: setupUci.slice(2, 4), promotion: setupUci[4] });
  } catch {
    return tip;
  }
  if (m.san.includes('+')) return `You’re in check after ${m.san}. Deal with it, but look for the counterpunch. ${tip}`;
  if (m.captured) return `They just took on ${m.to}. What did that leave undefended? ${tip}`;
  return tip;
}

export interface CardIntroInput {
  kind: CardKind;
  played?: { san: string; clock: number | null };
  themes: readonly string[];
}

/** Before one of the player's own positions: remind them what happened in the game. */
export function coachIntroCard(card: CardIntroInput): string {
  const p = card.played;
  const clock = p?.clock != null ? ` with ${said(p.clock)} on your clock` : '';
  if (card.kind === 'punish') {
    return `Your opponent had just slipped here, and you played ${p?.san ?? 'something else'}${clock}. What did their last move leave undefended?`;
  }
  if (card.kind === 'opening') return 'Your repertoire move. Play what you’d play in a game.';
  if (!p) return tipFor(card.themes);
  return `In the game you played ${p.san}${clock}, and it cost you. Before you move: what are their checks, captures and threats?`;
}

export interface Hint {
  text: string;
  /** square to highlight (level 2) */
  mark?: string;
  /** move to draw (level 3) */
  arrow?: [string, string];
}

export interface HintInput {
  themes: readonly string[];
  /** the move to find, UCI */
  solution: string;
  /** the position the player moves in */
  fen: string;
}

const PIECE: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Level 1: what kind of move (check, capture, quiet). Level 2: the piece. Level 3: the move itself. */
export function coachHint(level: 1 | 2 | 3, h: HintInput): Hint {
  const from = h.solution.slice(0, 2), to = h.solution.slice(2, 4);
  let m: ReturnType<Chess['move']> | null = null;
  try {
    m = new Chess(h.fen).move({ from, to, promotion: h.solution[4] });
  } catch {
    m = null;
  }
  if (level === 1) {
    if (!m) return { text: tipFor(h.themes) };
    if (m.san.includes('#') || m.san.includes('+')) return { text: m.captured ? 'It’s a capture, and it comes with check.' : 'It’s a check. Look at every check you have.' };
    if (m.captured) return { text: 'It’s a capture. Which of their pieces can you take?' };
    return { text: 'It’s a quiet move: no check, no capture. What does it threaten?' };
  }
  if (level === 2) return { text: m ? `Move your ${PIECE[m.piece]}. It’s highlighted.` : 'The highlighted piece is the one to move.', mark: from };
  return { text: 'Here’s the move. Play it and see why it works.', arrow: [from, to] };
}

/**
 * Why a wrong move fails, in one line. `fen` is after the player's move (their opponent to move),
 * `reply` the engine's answer (UCI), `score` the engine's eval from the opponent's side.
 */
export function coachWrong(fen: string, reply: string, score: { cp: number | null; mate: number | null }): string {
  let m;
  const c = new Chess(fen);
  try {
    m = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
  } catch {
    return 'That lets them off the hook. Look for the move that keeps the pressure on.';
  }
  if (c.isCheckmate()) return `That allows ${m.san}, checkmate. Before you move, check every check they’ll have.`;
  if (score.mate !== null && score.mate > 0) return `That lets them force mate, starting with ${m.san}.`;
  if (m.captured && m.captured !== 'p') return `After that, ${m.san} wins your ${PIECE[m.captured]}.`;
  const cp = score.cp ?? 0;
  if (cp >= 150) return `Their answer is ${m.san}, and the position turns in their favour (about ${(cp / 100).toFixed(1)} pawns).`;
  return `Their answer is ${m.san}, and your advantage is gone. The puzzle move keeps it.`;
}

/** End-of-session observation: the theme behind most misses, if one stands out. */
export function coachNoticed(missedThemes: readonly string[], label: (t: string) => string): string | null {
  if (missedThemes.length < 2) return null;
  const counts = new Map<string, number>();
  for (const t of missedThemes) counts.set(t, (counts.get(t) ?? 0) + 1);
  const [theme, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (n < 2) return null;
  return `What the coach noticed: ${n} of your ${missedThemes.length} misses were ${label(theme).toLowerCase()}. ${THEME_TIP[theme] ?? ''}`.trim();
}
