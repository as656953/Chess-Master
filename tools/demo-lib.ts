/**
 * Anonymize a player's games for the bundled example report (#demo): the player becomes "Example player",
 * every opponent "Opponent N" (the same opponent keeps the same number), and nothing links back to the site.
 */
import type { Game } from '../src/types';
import { DEMO_NAME } from '../src/demo/demo-ids.ts';

export const DEMO_PLAYER = DEMO_NAME;

/** PGN tags kept in the example games. Everything else (Site, Link, Termination with names…) is dropped. */
const KEEP_TAGS = ['Event', 'Date', 'White', 'Black', 'Result', 'WhiteElo', 'BlackElo', 'TimeControl', 'ECO', 'EndTime'];

function movesOf(pgn: string): string {
  const i = pgn.search(/\n\s*\n/);
  return i < 0 ? '' : pgn.slice(i).trim();
}

function tagOf(pgn: string, tag: string): string | undefined {
  return pgn.match(new RegExp(`\\[${tag} "([^"]*)"\\]`))?.[1];
}

/** The PGN with only the kept tags, the names replaced, and the moves (with clock comments) unchanged. */
export function anonymizePgn(pgn: string, color: Game['color'], oppLabel: string): string {
  if (!pgn) return '';
  const names: Record<string, string> = {
    White: color === 'white' ? DEMO_PLAYER : oppLabel,
    Black: color === 'black' ? DEMO_PLAYER : oppLabel,
    Event: 'Example game',
  };
  const tags = KEEP_TAGS.flatMap((t) => {
    const v = names[t] ?? tagOf(pgn, t);
    return v === undefined ? [] : [`[${t} "${v}"]`];
  });
  return `${tags.join('\n')}\n\n${movesOf(pgn)}\n`;
}

/** The last `count` games, oldest first, with new ids, no links, and every name replaced. */
export function anonymizeGames(games: readonly Game[], count: number): Game[] {
  const picked = [...games].sort((a, b) => a.end - b.end).slice(-count);
  const labels = new Map<string, string>();
  const label = (opp: string) => {
    const k = opp.toLowerCase();
    if (!labels.has(k)) labels.set(k, `Opponent ${labels.size + 1}`);
    return labels.get(k) as string;
  };
  return picked.map((g, i) => {
    const opp = label(g.opp);
    return { ...g, id: `demo-${String(i + 1).padStart(4, '0')}`, url: '', opp, pgn: anonymizePgn(g.pgn, g.color, opp) };
  });
}
