import { describe, expect, it } from 'vitest';
import { fairPlaySummary, needsCheck, opponentsToCheck, parseChesscomPlayer, parseLichessUsers, FLAG_TTL } from '../src/fairplay/status';
import type { Game } from '../src/types';

const game = (id: string, opp: string, outcome: Game['outcome'], end: number): Game => ({
  id, source: 'chesscom', url: '', end, timeClass: 'blitz', control: '180', rated: true, outcome, how: 'resigned',
  rating: 1500, oppRating: 1500, opp, opening: 'X', plies: 40, clocks: [], pgn: '1. e4', color: 'white',
} as Game);

describe('parseChesscomPlayer', () => {
  it('flags only the fair-play closure, not other closures', () => {
    expect(parseChesscomPlayer({ status: 'closed:fair_play_violations' })).toBe('flagged');
    expect(parseChesscomPlayer({ status: 'closed' })).toBe('clear');
    expect(parseChesscomPlayer({ status: 'premium' })).toBe('clear');
  });
  it('is unknown for anything it cannot read', () => {
    expect(parseChesscomPlayer({})).toBe('unknown');
    expect(parseChesscomPlayer(null)).toBe('unknown');
    expect(parseChesscomPlayer({ status: 42 })).toBe('unknown');
  });
});

describe('parseLichessUsers', () => {
  it('flags tosViolation: true, keys by lowercase id, and leaves missing users unknown', () => {
    const m = parseLichessUsers([
      { id: 'cheater', username: 'Cheater', tosViolation: true },
      { id: 'closed', username: 'Closed', disabled: true },
      { id: 'fine', username: 'Fine' },
      { nope: true },
    ], ['Cheater', 'closed', 'fine', 'Gone']);
    expect(m.get('cheater')).toBe('flagged');
    expect(m.get('closed')).toBe('clear'); // a closed account alone is not a verdict
    expect(m.get('fine')).toBe('clear');
    expect(m.get('gone')).toBe('unknown');
  });
  it('treats a non-array answer as all unknown', () => {
    expect([...parseLichessUsers({ error: 'x' }, ['a']).values()]).toEqual(['unknown']);
  });
});

describe('needsCheck', () => {
  const now = 1_000_000_000_000;
  it('never re-checks a flag, re-checks clear and unknown after their time', () => {
    expect(needsCheck(undefined, now)).toBe(true);
    expect(needsCheck({ v: 'flagged', at: 0 }, now)).toBe(false);
    expect(needsCheck({ v: 'clear', at: now - FLAG_TTL.clear + 1 }, now)).toBe(false);
    expect(needsCheck({ v: 'clear', at: now - FLAG_TTL.clear - 1 }, now)).toBe(true);
    expect(needsCheck({ v: 'unknown', at: now - FLAG_TTL.unknown - 1 }, now)).toBe(true);
  });
});

describe('opponentsToCheck', () => {
  it('takes distinct opponents (case-insensitive) from the most recent games, up to a limit', () => {
    const gs = [game('1', 'Old', 'W', 1), game('2', 'bob', 'L', 3), game('3', 'Bob', 'W', 4), game('4', 'Ann', 'D', 2)];
    expect(opponentsToCheck(gs, 2)).toEqual(['bob', 'ann']);
  });
});

describe('fairPlaySummary', () => {
  it('counts games and losses against flagged opponents', () => {
    const gs = [game('1', 'Cheat', 'L', 1), game('2', 'cheat', 'W', 2), game('3', 'Fine', 'L', 3)];
    const s = fairPlaySummary(gs, new Set(['cheat']));
    expect(s).toEqual({ games: 2, losses: 1, ids: new Set(['1', '2']) });
  });
});
