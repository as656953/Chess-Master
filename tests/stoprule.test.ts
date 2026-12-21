import { describe, it, expect } from 'vitest';
import { sessionStats, stopRule, MIN_BUCKET } from '../src/stats/stoprule';
import type { Game, Outcome } from '../src/types';

const MIN = 60_000;
let id = 0;
const g = (end: number, outcome: Outcome): Pick<Game, 'end' | 'outcome' | 'id'> => ({ id: String(id++), end, outcome });

/** A day of play: games 5 minutes apart. */
function session(start: number, outcomes: Outcome[]) {
  return outcomes.map((o, i) => g(start + i * 5 * MIN, o));
}

describe('sessionStats', () => {
  it('counts the losing streak before each game within a session', () => {
    const s = sessionStats([...session(0, ['L', 'L', 'W', 'L']), ...session(10 * 60 * MIN, ['W'])]);
    // streak before: 0,1,2,0,(new session) 0
    expect(s.byStreak[0].n).toBe(3);
    expect(s.byStreak[1].n).toBe(1);
    expect(s.byStreak[2].n).toBe(1);
    expect(s.byStreak[2].W).toBe(1);
  });

  it('a draw ends a losing streak', () => {
    const s = sessionStats(session(0, ['L', 'D', 'W']));
    expect(s.byStreak[0].n).toBe(2);
    expect(s.byStreak[1].n).toBe(1);
  });

  it('buckets games by how many came before them in the session', () => {
    const s = sessionStats(session(0, ['W', 'W', 'W', 'L', 'L', 'L', 'L']));
    expect(s.bySessionGame['1-3'].n).toBe(3);
    expect(s.bySessionGame['4-6'].n).toBe(3);
    expect(s.bySessionGame['7-10'].n).toBe(1);
  });
});

describe('stopRule', () => {
  it('recommends stopping after the streak where results fall off', () => {
    const games = [];
    let t = 0;
    // 40 sessions of W L L L: after 0 losses 100%, after 1 loss 0%, after 2 losses 0%
    for (let i = 0; i < 40; i++) { games.push(...session(t, ['W', 'L', 'L', 'L'])); t += 24 * 60 * MIN; }
    // plus plenty of fresh-start wins so the baseline is high
    for (let i = 0; i < 40; i++) { games.push(...session(t, ['W', 'W'])); t += 24 * 60 * MIN; }
    const r = stopRule(sessionStats(games));
    expect(r?.afterLosses).toBe(1);
    expect(r!.scoreAfter).toBeLessThan(r!.baseline);
  });

  it('says nothing without enough games per bucket', () => {
    const r = stopRule(sessionStats(session(0, ['W', 'L', 'L', 'L'])));
    expect(r).toBeNull();
    expect(MIN_BUCKET).toBeGreaterThanOrEqual(30);
  });

  it('says nothing when losses don’t change the next result', () => {
    const games = [];
    let t = 0;
    // W L W: after 0 losses 50%, after 1 loss 100%
    for (let i = 0; i < 60; i++) { games.push(...session(t, ['W', 'L', 'W'])); t += 24 * 60 * MIN; }
    expect(stopRule(sessionStats(games))).toBeNull();
  });
});
