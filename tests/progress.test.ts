import { describe, expect, it } from 'vitest';
import { snapshot, mergeSnapshot, type Snapshot } from '../src/train/progress';
import { clockCurve, clockRuleKept } from '../src/stats/clock';
import { lessonsFor, LESSONS } from '../src/train/lessons';
import type { Game } from '../src/types';

const game = (clocks: number[], color: Game['color'] = 'white', timeClass = 'blitz'): Game => ({
  id: Math.random().toString(36), url: 'u', source: 'chesscom', end: 0, color, timeClass, control: '180+2', rated: true,
  outcome: 'W', how: 'x', rating: 1000, oppRating: 1000, opp: 'o', opening: 'x', plies: clocks.length, clocks, pgn: '',
});

describe('clock curve', () => {
  it('averages seconds left by move number for me and the opponent', () => {
    const games = [game([180, 179, 170, 160]), game([180, 175, 150, 140], 'black')];
    const c = clockCurve(games, 'blitz', 2);
    // move 1: me = white 180 and black 175 -> 177.5; opp = 179 and 180 -> 179.5
    expect(c.me[0]).toBe(177.5);
    expect(c.opp[0]).toBe(179.5);
    expect(c.me[1]).toBe(155); // 170 (white m2) and 140 (black m2)
  });

  it('checks the clock rule at a move number', () => {
    const ok = game(Array.from({ length: 70 }, (_, i) => (i % 2 === 0 ? 90 : 60)));
    const bad = game(Array.from({ length: 70 }, (_, i) => (i % 2 === 0 ? 20 : 60)));
    const short = game([180, 180]); // ended early: not counted
    expect(clockRuleKept([ok, bad, short], 'blitz', 30, 60)).toEqual({ kept: 1, games: 2 });
  });
});

describe('progress snapshots', () => {
  const base: Snapshot = { day: '2026-12-21', games: 50, blundersPerGame: 3.1, hungPieceGames: 0.22, thrownRate: 0.22, under10Share: 0.34, puzzleRating: 1088, cardsRight: 0 };

  it('replaces a same-day snapshot and keeps history ordered', () => {
    const a = mergeSnapshot([base], { ...base, blundersPerGame: 2.9 });
    expect(a).toHaveLength(1);
    expect(a[0].blundersPerGame).toBe(2.9);
    const b = mergeSnapshot(a, { ...base, day: '2026-12-28', blundersPerGame: 2.1 });
    expect(b.map((s) => s.day)).toEqual(['2026-12-21', '2026-12-28']);
  });

  it('builds a snapshot from patterns and history', () => {
    const s = snapshot({
      day: '2026-12-21',
      patterns: { games: 50, blundersTotal: 155, gamesWithHungPiece: 11, thrown: 11 },
      under10Share: 0.336, puzzleRating: 1100, cardsRight: 0.6,
    });
    expect(s).toMatchObject({ games: 50, blundersPerGame: 3.1, hungPieceGames: 0.22, thrownRate: 0.22, under10Share: 0.34 });
  });
});

describe('lessons', () => {
  it('orders lessons by the player’s habits and themes', () => {
    const ids = lessonsFor(['clock', 'hanging'], ['discoveredAttack']).map((l) => l.id);
    expect(ids[0]).toBe('clock');
    expect(ids[1]).toBe('safety');
    expect(ids).toContain('discovered');
    expect(ids.length).toBe(LESSONS.length);
  });
});
