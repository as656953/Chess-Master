/** Getting a game out: copy PGN or FEN, download the PGN, open the position on Lichess. */
import type { Game } from '../types';

const LICHESS_ANALYSIS = 'https://lichess.org/analysis/standard/';

export function lichessAnalysisUrl(fen: string): string {
  return LICHESS_ANALYSIS + fen.trim().replace(/\s+/g, '_');
}

export function pgnFilename(g: Pick<Game, 'opp' | 'end'>): string {
  const day = new Date(g.end).toISOString().slice(0, 10);
  const who = g.opp.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'opponent';
  return `${day}-vs-${who}.pgn`;
}

/** Guess the move: does the player's move (UCI) match the game's? */
export function guessMatches(uci: string, m: { from: string; to: string; promotion?: string }): boolean {
  return uci.slice(0, 2) === m.from && uci.slice(2, 4) === m.to && (uci[4] ?? '') === (m.promotion ?? '');
}

/** Clipboard with a fallback for browsers that refuse it outside a secure context. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand?.('copy') ?? false;
    ta.remove();
    return ok;
  }
}

export function downloadText(filename: string, text: string, type = 'application/x-chess-pgn'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
