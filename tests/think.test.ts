import { describe, it, expect } from 'vitest';
import { parseControl, timeSpent, classify, thinkProfile, FAST_SECONDS, type ThinkMove } from '../src/stats/think';
import { parseMultiInfo } from '../src/engine/uci';

describe('parseControl', () => {
  it('reads base and increment', () => {
    expect(parseControl('180+2')).toEqual({ base: 180, inc: 2 });
    expect(parseControl('600')).toEqual({ base: 600, inc: 0 });
  });
  it('gives null for daily or unknown controls', () => {
    expect(parseControl('1/86400')).toBeNull();
    expect(parseControl('-')).toBeNull();
    expect(parseControl('')).toBeNull();
  });
});

describe('timeSpent', () => {
  // White's clocks at plies 0,2,4; Black's at 1,3,5. 180+2.
  const clocks = [181, 180, 175, 170, 160.5, 171];
  const ctl = { base: 180, inc: 2 };
  it('first move: base minus remaining plus increment', () => {
    expect(timeSpent(clocks, 0, ctl)).toBe(1);
    expect(timeSpent(clocks, 1, ctl)).toBe(2);
  });
  it('later moves: previous own clock minus this one plus increment', () => {
    expect(timeSpent(clocks, 2, ctl)).toBe(8);
    expect(timeSpent(clocks, 4, ctl)).toBeCloseTo(16.5);
    expect(timeSpent(clocks, 5, ctl)).toBe(1);
  });
  it('null when clocks or control are missing, never negative', () => {
    expect(timeSpent([], 2, ctl)).toBeNull();
    expect(timeSpent(clocks, 2, null)).toBeNull();
    expect(timeSpent([100, 100, 120], 2, { base: 100, inc: 0 })).toBe(0);
  });
});

describe('classify', () => {
  const m = (o: Partial<ThinkMove>): ThinkMove => ({ gap: 0.05, legal: 30, recapture: false, secs: 5, winDrop: 0, label: null, moveNo: 20, ...o });
  it('only one legal move is routine', () => expect(classify(m({ legal: 1, gap: null }))).toBe('routine'));
  it('a big gap between best and second-best is critical', () => expect(classify(m({ gap: 0.2 }))).toBe('critical'));
  it('a critical recapture is still critical', () => expect(classify(m({ gap: 0.3, recapture: true }))).toBe('critical'));
  it('a plain recapture is routine', () => expect(classify(m({ recapture: true }))).toBe('routine'));
  it('nearly equal alternatives are routine', () => expect(classify(m({ gap: 0.01 }))).toBe('routine'));
  it('in between is normal', () => expect(classify(m({ gap: 0.08 }))).toBe('normal'));
  it('without a gap reading it is normal', () => expect(classify(m({ gap: null }))).toBe('normal'));
});

describe('thinkProfile', () => {
  const m = (o: Partial<ThinkMove>): ThinkMove => ({ gap: 0.08, legal: 30, recapture: false, secs: 5, winDrop: 0, label: null, moveNo: 20, ...o });
  const games = [{
    id: 'g1', url: 'u1', moves: [
      m({ gap: 0.3, secs: 2, label: 'blunder', winDrop: 0.4 }), // fast critical blunder
      m({ gap: 0.3, secs: 20 }),                                  // slow critical, fine
      m({ recapture: true, secs: 30 }),                          // slow routine
      m({ gap: 0.01, secs: 3 }),                                  // fast routine
      m({ secs: 5 }),                                             // normal
      m({ secs: null }),                                          // no clock: ignored for time
    ],
  }];
  const p = thinkProfile(games);

  it('splits thinking time by kind', () => {
    // total = 2+20+30+3+5 = 60; routine = 33
    expect(p.totalSecs).toBe(60);
    expect(p.routineShare).toBeCloseTo(33 / 60);
    expect(p.criticalShare).toBeCloseTo(22 / 60);
  });
  it('counts fast critical moves and the errors among them', () => {
    expect(p.critical).toBe(2);
    expect(p.fastCritical).toBe(1);
    expect(p.fastCriticalErrors).toBe(1);
    expect(p.slowCriticalErrors).toBe(0);
  });
  it('counts errors overall and long thinks on routine moves', () => {
    expect(p.errors).toBe(1);
    expect(p.slowRoutine).toBe(1);
  });
  it('gives medians', () => {
    expect(p.medianCritical).toBe(11);
    expect(p.medianAll).toBe(5);
  });
  it('keeps a per-game strip', () => {
    expect(p.games[0].moves.map((x) => x.kind)).toEqual(['critical', 'critical', 'routine', 'routine', 'normal', 'normal']);
  });
  it('handles no data', () => {
    const e = thinkProfile([]);
    expect(e.totalSecs).toBe(0);
    expect(e.routineShare).toBe(0);
    expect(e.medianCritical).toBeNull();
  });
  it('exposes the fast threshold', () => expect(FAST_SECONDS).toBeGreaterThan(0));
});

describe('parseMultiInfo', () => {
  it('reads the multipv index and score', () => {
    const r = parseMultiInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 100 pv e7e5 g1f3');
    expect(r).toEqual({ k: 2, ev: { cp: -35, mate: null, pv: ['e7e5', 'g1f3'], depth: 12 } });
  });
  it('treats a line without multipv as line 1', () => {
    expect(parseMultiInfo('info depth 5 score mate 3 pv h5f7')?.k).toBe(1);
  });
  it('ignores bound-only lines', () => {
    expect(parseMultiInfo('info depth 12 multipv 1 score cp 20 lowerbound pv e2e4')).toBeNull();
  });
});

describe('report text', async () => {
  const { thinkSummary, budgetRule, pickStrips } = await import('../src/report/think');
  const many = (o: Partial<ThinkMove>, n: number): ThinkMove[] =>
    Array.from({ length: n }, (_, i) => ({ gap: 0.08, legal: 30, recapture: false, secs: 5, winDrop: 0, label: null, moveNo: i + 1, ...o }));
  const p = thinkProfile([
    { id: 'a', url: 'ua', moves: [...many({ gap: 0.3, secs: 2, label: 'blunder' }, 3), ...many({}, 40)] },
    { id: 'b', url: 'ub', moves: [...many({ gap: 0.3, secs: 20 }, 2), ...many({ recapture: true, secs: 1 }, 20)] },
  ]);

  it('summarises with the player’s own numbers', () => {
    const s = thinkSummary(p).join(' ');
    expect(s).toMatch(/3 of your 5 critical moments got less than 5 seconds/);
    expect(s).toMatch(/3 of those ended in a mistake or blunder/);
  });
  it('stays quiet with too few timed moves', () => {
    expect(thinkSummary(thinkProfile([{ id: 'x', url: 'u', moves: many({}, 10) }]))).toEqual([]);
  });
  it('gives a concrete time rule', () => expect(budgetRule(p)).toMatch(/under \d+ seconds.*at least \d+ seconds/));
  it('draws the games with fast critical mistakes first', () => expect(pickStrips(p)[0].id).toBe('a'));
});
