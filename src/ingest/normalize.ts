import type { Color, Game, Outcome } from '../types';

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

export function outcomeOf(result: string): Outcome {
  if (result === 'win') return 'W';
  return DRAWS.has(result) ? 'D' : 'L';
}

/** Seconds left after each ply, from chess.com style `{[%clk H:MM:SS.s]}` comments. */
export function parsePgnClocks(pgn: string): number[] {
  const out: number[] = [];
  for (const m of pgn.matchAll(/%clk (\d+):(\d+):([\d.]+)/g)) {
    out.push(Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 100) / 100);
  }
  return out;
}

/** "…/openings/Caro-Kann-Defense-Advance-Variation-3...Bf5" -> "Caro Kann Defense Advance" */
export function chesscomOpeningFamily(ecoUrl: string | undefined): string {
  if (!ecoUrl) return 'Unknown';
  const slug = ecoUrl.split('/openings/')[1];
  if (!slug) return 'Unknown';
  const base = slug.split(/-\d|\.\.\./)[0].replace(/^-+|-+$/g, '');
  return base.split('-').slice(0, 4).join(' ') || 'Unknown';
}

/** "Scotch Game: Scotch Gambit, Göring Gambit Declined" -> "Scotch Game: Scotch Gambit" */
export function lichessOpeningFamily(name: string | undefined): string {
  if (!name) return 'Unknown';
  return name.split(',')[0].trim();
}

function pgnTag(pgn: string, tag: string): string | undefined {
  return pgn.match(new RegExp(`\\[${tag} "([^"]*)"\\]`))?.[1];
}

/** Raw game from the chess.com Published-Data API monthly archive. Returns null for variants or unrelated games. */
export function fromChesscom(r: any, username: string): Game | null {
  if (!r || r.rules !== 'chess' || !r.white || !r.black) return null;
  const me = username.toLowerCase();
  const color: Color | null =
    String(r.white.username).toLowerCase() === me ? 'white'
      : String(r.black.username).toLowerCase() === me ? 'black' : null;
  if (!color) return null;
  const opp: Color = color === 'white' ? 'black' : 'white';
  const pgn: string = r.pgn ?? '';
  const outcome = outcomeOf(r[color].result);
  const clocks = parsePgnClocks(pgn);
  return {
    id: r.uuid ?? r.url,
    url: r.url,
    source: 'chesscom',
    end: r.end_time * 1000,
    color,
    timeClass: r.time_class,
    control: r.time_control,
    rated: r.rated !== false,
    outcome,
    how: outcome === 'W' ? r[opp].result : r[color].result,
    rating: r[color].rating,
    oppRating: r[opp].rating,
    opp: r[opp].username,
    opening: chesscomOpeningFamily(pgnTag(pgn, 'ECOUrl') ?? r.eco),
    plies: clocks.length || countPlies(pgn),
    clocks,
    pgn,
  };
}

const LICHESS_HOW: Record<string, string> = {
  mate: 'checkmated', resign: 'resigned', outoftime: 'timeout', timeout: 'abandoned',
  draw: 'agreed', stalemate: 'stalemate', cheat: 'cheat', variantEnd: 'variantEnd',
};
const LICHESS_SKIP = new Set(['created', 'started', 'aborted', 'noStart', 'unknownFinish']);

/** One ndjson line from lichess /api/games/user/{name}. */
export function fromLichess(r: any, username: string): Game | null {
  if (!r || r.variant !== 'standard' || LICHESS_SKIP.has(r.status)) return null;
  const me = username.toLowerCase();
  const id = (c: Color) => String(r.players?.[c]?.user?.id ?? r.players?.[c]?.user?.name ?? '').toLowerCase();
  const color: Color | null = id('white') === me ? 'white' : id('black') === me ? 'black' : null;
  if (!color) return null;
  const opp: Color = color === 'white' ? 'black' : 'white';
  const outcome: Outcome = !r.winner ? 'D' : r.winner === color ? 'W' : 'L';
  const how = LICHESS_HOW[r.status] ?? r.status;
  const moves = String(r.moves ?? '').trim();
  const clocks: number[] = Array.isArray(r.clocks) ? r.clocks.map((c: number) => c / 100) : [];
  const ctl = r.clock ? `${r.clock.initial}+${r.clock.increment}` : r.daysPerTurn ? `1/${r.daysPerTurn * 86400}` : '-';
  return {
    id: r.id,
    url: `https://lichess.org/${r.id}`,
    source: 'lichess',
    end: r.lastMoveAt ?? r.createdAt,
    color,
    timeClass: r.speed === 'correspondence' ? 'daily' : r.speed,
    control: ctl,
    rated: !!r.rated,
    outcome,
    how,
    rating: r.players[color].rating ?? 0,
    oppRating: r.players[opp].rating ?? 0,
    opp: r.players[opp].user?.name ?? 'Anonymous',
    opening: lichessOpeningFamily(r.opening?.name),
    plies: moves ? moves.split(/\s+/).length : 0,
    clocks,
    pgn: r.pgn ?? '',
  };
}

function countPlies(pgn: string): number {
  const body = pgn.replace(/\[[^\]]*\]/g, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.(\.\.)?/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).length;
}
