/**
 * "Explain more" (Pro): validate what the browser sends and turn it into the prompt. Pure, so the app's tests run
 * it too. Everything the model sees comes from our own engine and board facts; the request carries no free text.
 */

export interface ExplainInput {
  fen: string;
  color: 'white' | 'black';
  moveNo: number;
  played: string;
  best: string | null;
  line: string[];
  /** centipawns, White's view, before and after the move */
  cpBefore: number;
  cpAfter: number;
  /** board facts the app already worked out (hanging pieces, threats…) */
  facts: string[];
}

const FEN = /^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d{1,3} \d{1,4}$/;
const SAN = /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|O-O(-O)?)[+#]?$/;
const FACT = /^[\w\s.,'’:;()+\-–→/#=!?%]{1,240}$/u;
const MAX_LINE = 12, MAX_FACTS = 6, CP_CAP = 10000;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clampCp = (v: number) => Math.max(-CP_CAP, Math.min(CP_CAP, Math.round(v)));

export function parseExplainInput(raw: unknown): ExplainInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown>;
  if (typeof x.fen !== 'string' || !FEN.test(x.fen)) return null;
  if (x.color !== 'white' && x.color !== 'black') return null;
  if (!num(x.moveNo) || x.moveNo < 1 || x.moveNo > 500 || !Number.isInteger(x.moveNo)) return null;
  if (typeof x.played !== 'string' || !SAN.test(x.played)) return null;
  if (x.best !== null && (typeof x.best !== 'string' || !SAN.test(x.best))) return null;
  if (!Array.isArray(x.line) || x.line.length > MAX_LINE || !x.line.every((m) => typeof m === 'string' && SAN.test(m))) return null;
  if (!num(x.cpBefore) || !num(x.cpAfter)) return null;
  if (!Array.isArray(x.facts) || x.facts.length > MAX_FACTS || !x.facts.every((f) => typeof f === 'string' && FACT.test(f))) return null;
  return {
    fen: x.fen, color: x.color, moveNo: x.moveNo, played: x.played, best: (x.best as string | null) ?? null,
    line: x.line as string[], cpBefore: clampCp(x.cpBefore), cpAfter: clampCp(x.cpAfter), facts: x.facts as string[],
  };
}

const pawns = (cp: number) => `${cp >= 0 ? '+' : '-'}${(Math.abs(cp) / 100).toFixed(1)}`;

/** Fixed instructions: kept byte-identical between requests so they can be cached. */
export const SYSTEM_PROMPT = `You are a patient chess coach explaining one move from a player's own game.
You receive the position, the move they played, the engine's preferred move and line, the evaluation before and after, and facts already checked on the board.
Rules:
- Use only the moves and facts given. Never invent a variation, a threat or a piece that is not in them. If the facts don't explain why, say what the engine line shows and stop.
- Speak to the player as "you". Plain words, no engine jargon, no "centipawns".
- At most 110 words, in 2 short paragraphs: first what went wrong (the idea, not just the move), then the habit or question that would have caught it next time.
- Write moves in standard notation exactly as given. No headings, lists, or emoji.`;

export function buildPrompt(i: ExplainInput): string {
  const dots = i.color === 'white' ? '.' : '…';
  return [
    `Position before the move (FEN): ${i.fen}`,
    `The player had ${i.color}. Move played: ${i.moveNo}${dots} ${i.played}`,
    `Engine's preferred move: ${i.best ?? 'not given'}`,
    `Engine line after the preferred move: ${i.line.length ? i.line.join(' ') : 'not given'}`,
    `Evaluation, White's view, in pawns: ${pawns(i.cpBefore)} → ${pawns(i.cpAfter)}`,
    i.facts.length ? `Board facts:\n${i.facts.map((f) => `- ${f}`).join('\n')}` : 'Board facts: none given.',
  ].join('\n');
}

export interface Meter { bucket: string; max: number; window: string }

/** Free: a taste every week. Pro: enough for any day of study, with a ceiling against abuse. */
export function meterFor(pro: boolean): Meter {
  return pro ? { bucket: 'explain-day', max: 30, window: '1 day' } : { bucket: 'explain-week', max: 3, window: '7 days' };
}
