import { describe, expect, it } from 'vitest';
import { scoutAllowed, scoutReport, recordScout } from '../src/scout/scout';
import type { Game } from '../src/types';

let t = Date.UTC(2026, 10, 1);
const g = (color: 'white' | 'black', opening: string, outcome: 'W' | 'D' | 'L', how = 'resigned', clocks: number[] = []): Game => ({
  id: String(t), url: '', source: 'lichess', end: (t += 3600_000), color, timeClass: 'blitz', control: '180+0', rated: true,
  outcome, how, rating: 1500, oppRating: 1500, opp: 'x', opening, plies: 60, clocks, pgn: '',
});
const many = (n: number, f: () => Game) => Array.from({ length: n }, f);

describe('scoutReport', () => {
  it('finds their weak and strong openings by colour, and turns them into prep tips', () => {
    const games = [
      ...many(6, () => g('white', 'Italian Game', 'L')), ...many(2, () => g('white', 'Italian Game', 'W')),
      ...many(7, () => g('black', 'Sicilian Defense', 'W')), ...many(1, () => g('black', 'Sicilian Defense', 'L')),
      ...many(3, () => g('black', 'French Defense', 'D')),
    ];
    const r = scoutReport(games)!;
    expect(r.games).toBe(19);
    expect(r.white[0]).toMatchObject({ name: 'Italian Game', n: 8, score: 25 });
    expect(r.black[0]).toMatchObject({ name: 'Sicilian Defense', n: 8 });
    expect(r.black.find((o) => o.name === 'French Defense')).toBeUndefined(); // under 5 games
    expect(r.tips.join(' ')).toContain('As White they score 25% in the Italian Game');
    expect(r.tips.join(' ')).toContain('Sicilian Defense');
  });

  it('flags clock trouble and losses on time', () => {
    const low = Array.from({ length: 60 }, (_, i) => (i < 55 ? 120 : 5));
    const games = [...many(8, () => g('white', 'A', 'L', 'timeout', low)), ...many(8, () => g('black', 'B', 'W', 'resigned', Array(60).fill(120)))];
    const r = scoutReport(games)!;
    expect(r.timeoutShare).toBe(1);
    expect(r.tips.join(' ')).toMatch(/on time/);
  });

  it('needs enough games', () => {
    expect(scoutReport([g('white', 'A', 'W')])).toBeNull();
  });
});

describe('scout meter', () => {
  it('lets a free player scout one opponent a month, the same one again for free', () => {
    const store = new Map<string, string>();
    const ls = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const may = new Date(2026, 4, 3), june = new Date(2026, 5, 1);
    expect(scoutAllowed('lichess:alice', false, may, ls)).toBe(true);
    recordScout('lichess:alice', may, ls);
    expect(scoutAllowed('lichess:alice', false, may, ls)).toBe(true);
    expect(scoutAllowed('lichess:bob', false, may, ls)).toBe(false);
    expect(scoutAllowed('lichess:bob', true, may, ls)).toBe(true);
    expect(scoutAllowed('lichess:bob', false, june, ls)).toBe(true);
  });
});
