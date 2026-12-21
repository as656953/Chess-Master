/** Parse and select puzzles from the Lichess puzzle database (CC0). Used by tools/build-puzzles.ts. */

export interface RawPuzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  rd: number;
  popularity: number;
  plays: number;
  themes: string[];
  openings: string[];
}

/** Compact shipped form: [id, fen, "uci uci …", rating, "theme theme"] */
export type ShippedPuzzle = [string, string, string, number, string];

/** Lichess theme names we train, mapped from the tagger plus common tactical/endgame skills. */
export const THEMES = [
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'backRankMate',
  'mateIn1', 'mateIn2', 'mateIn3', 'trappedPiece', 'deflection', 'attraction', 'sacrifice',
  'defensiveMove', 'quietMove', 'intermezzo', 'xRayAttack', 'clearance', 'capturingDefender',
  'advancedPawn', 'promotion', 'exposedKing', 'rookEndgame', 'pawnEndgame', 'crushing',
] as const;

const THEME_SET = new Set<string>(THEMES);

export function parsePuzzleLine(line: string): RawPuzzle | null {
  const f = line.split(',');
  if (f.length < 9 || f[0] === 'PuzzleId') return null;
  const rating = Number(f[3]);
  if (!f[1] || !f[2] || !Number.isFinite(rating)) return null;
  return {
    id: f[0],
    fen: f[1],
    moves: f[2].split(' '),
    rating,
    rd: Number(f[4]),
    popularity: Number(f[5]),
    plays: Number(f[6]),
    themes: f[7] ? f[7].split(' ') : [],
    openings: f[9] ? f[9].split(' ').filter(Boolean) : [],
  };
}

export function isQuality(p: RawPuzzle): boolean {
  return p.popularity >= 80 && p.plays >= 300 && p.rd <= 100 && p.moves.length >= 2;
}

export function bandOf(rating: number): number {
  return Math.min(2600, Math.max(400, Math.floor(rating / 200) * 200));
}

const ship = (p: RawPuzzle): ShippedPuzzle => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.join(' ')];

export class PuzzleSelector {
  private themes = new Map<string, Map<number, ShippedPuzzle[]>>();
  private openings = new Map<string, ShippedPuzzle[]>();
  private openingSeen = new Map<string, number>();
  kept = 0;
  private readonly opts: { perThemeBand: number; perOpening: number };

  constructor(opts: { perThemeBand: number; perOpening: number }) {
    this.opts = opts;
  }

  add(p: RawPuzzle) {
    const s = ship(p);
    const band = bandOf(p.rating);
    let used = false;
    for (const t of p.themes) {
      if (!THEME_SET.has(t)) continue;
      const byBand = this.themes.get(t) ?? new Map<number, ShippedPuzzle[]>();
      this.themes.set(t, byBand);
      const list = byBand.get(band) ?? [];
      byBand.set(band, list);
      if (list.length < this.opts.perThemeBand) { list.push(s); used = true; }
    }
    for (const o of p.openings) {
      this.openingSeen.set(o, (this.openingSeen.get(o) ?? 0) + 1);
      const list = this.openings.get(o) ?? [];
      this.openings.set(o, list);
      if (list.length < this.opts.perOpening) { list.push(s); used = true; }
    }
    if (used) this.kept++;
  }

  /** Themes by band; the most common openings with enough puzzles. */
  result(o: { minOpeningPuzzles: number; maxOpenings: number }) {
    const themes: Record<string, Record<string, ShippedPuzzle[]>> = {};
    for (const [t, byBand] of this.themes) themes[t] = Object.fromEntries([...byBand].map(([b, l]) => [String(b), l]));
    const top = [...this.openings]
      .filter(([, l]) => l.length >= o.minOpeningPuzzles)
      .sort((a, b) => (this.openingSeen.get(b[0]) ?? 0) - (this.openingSeen.get(a[0]) ?? 0))
      .slice(0, o.maxOpenings);
    return { themes, openings: Object.fromEntries(top) };
  }
}
