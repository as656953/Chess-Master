/**
 * One plain-English sentence per verified moment, built only from engine facts
 * (no model guesses): what the reply wins, how big the swing was, how much clock was left.
 */
import { Chess } from 'chess.js';
import type { VerifiedMoment } from '../engine/verify';
import { pawns } from './format';

const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

export function explainMoment(m: VerifiedMoment): string {
  const parts: string[] = [];
  const { move } = m;
  if (m.cpBefore >= 300) parts.push(`You were winning (${pawns(m.cpBefore)}).`);
  else if (m.cpBefore >= 150) parts.push(`You were clearly better (${pawns(m.cpBefore)}).`);
  else if (m.cpBefore > -100) parts.push(`The position was about level (${pawns(m.cpBefore)}).`);

  const reply = m.refutation[0];
  const captured = reply ? capturedBy(move.fen, move.san, reply) : null;
  if (reply?.endsWith('#')) {
    parts.push(`After ${move.san}, ${reply} is checkmate.`);
  } else if (reply && captured && captured !== 'pawn') {
    parts.push(`After ${move.san}, ${reply} takes your ${captured}.`);
  } else if (reply?.endsWith('+')) {
    parts.push(`After ${move.san}, ${reply} comes with check and the engine's line wins from there.`);
  } else if (reply) {
    parts.push(`After ${move.san}, the reply ${reply} turns the game.`);
  }
  if (m.best) parts.push(`${m.best} was the move.`);
  return parts.join(' ');
}

/** Which of our pieces the opponent's reply captures, if any. */
export function capturedBy(fen: string, played: string, replySan: string): string | null {
  try {
    const c = new Chess(fen);
    c.move(played);
    const r = c.move(replySan);
    return r.captured ? NAMES[r.captured] ?? null : null;
  } catch {
    return null;
  }
}
