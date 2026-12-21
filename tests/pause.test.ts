import { describe, it, expect } from 'vitest';
import { pausePositions, pickPauseSession, scorePause, pauseReveal, routineLimit, type PausePosition } from '../src/train/pause';
import type { GameReview, MoveRow } from '../src/engine/review';
import type { Game } from '../src/types';

const game = { id: 'g1', url: 'https://x/g1', color: 'white', control: '180+2', timeClass: 'blitz' } as Game;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function row(o: Partial<MoveRow> & { think?: MoveRow['think'] }): MoveRow {
  return {
    ply: 0, moveNo: 10, mover: 'user', fen: START, san: 'e4', from: 'e2', to: 'e4', best: 'd4', bestFrom: 'd2', bestTo: 'd4',
    pv: [], cpBefore: 20, cpAfter: 10, cpl: 10, winDrop: 0, label: null, clock: 100, phase: 'middlegame', replyCaptures: null,
    think: { gap: 0.3, legal: 20, recapture: false, secs: 2 }, ...o,
  } as MoveRow;
}

describe('pausePositions', () => {
  const reviews: GameReview[] = [{
    game,
    moves: [
      row({ ply: 20, think: { gap: 0.3, legal: 20, recapture: false, secs: 2 }, label: 'blunder' }), // fast critical error: first
      row({ ply: 22, think: { gap: 0.3, legal: 20, recapture: false, secs: 30 } }),                   // slow critical
      row({ ply: 24, think: { gap: 0.01, legal: 20, recapture: false, secs: 25 } }),                  // slow routine: first routine
      row({ ply: 26, think: { gap: 0.01, legal: 20, recapture: false, secs: 1 } }),                   // fast routine
      row({ ply: 28, think: { gap: null, legal: 1, recapture: false, secs: 1 } }),                    // forced: skipped
      row({ ply: 29, mover: 'opp', think: undefined }),                                               // opponent: skipped
      row({ ply: 30, think: { gap: 0.08, legal: 20, recapture: false, secs: 5 } }),                   // normal: skipped
    ],
  }];
  const ps = pausePositions(reviews, 5);

  it('keeps critical and routine positions only, best ones first', () => {
    expect(ps.filter((p) => p.kind === 'critical').map((p) => p.id)).toEqual(['g1:20', 'g1:22']);
    expect(ps.filter((p) => p.kind === 'routine').map((p) => p.id)).toEqual(['g1:24', 'g1:26']);
  });

  it('stores the engine move as UCI and the clock before the move', () => {
    const p = ps.find((x) => x.id === 'g1:20')!;
    expect(p.best).toBe('d2d4');
    expect(p.clockBefore).toBe(100); // 100 left after + 2 spent − 2 increment
    expect(p.playedError).toBe(true);
    expect(p.orientation).toBe('white');
  });
});

describe('pickPauseSession', () => {
  const mk = (id: string, kind: PausePosition['kind']) => ({ id, kind } as PausePosition);
  const pool = [mk('c1', 'critical'), mk('c2', 'critical'), mk('c3', 'critical'), mk('r1', 'routine'), mk('r2', 'routine'), mk('r3', 'routine')];
  it('mixes both kinds and prefers unseen positions', () => {
    const s = pickPauseSession(pool, new Set(['c1', 'r1']), 4, () => 0.5);
    expect(s.filter((p) => p.kind === 'critical')).toHaveLength(2);
    expect(s.filter((p) => p.kind === 'routine')).toHaveLength(2);
    expect(s.map((p) => p.id)).not.toContain('c1');
    expect(s.map((p) => p.id)).not.toContain('r1');
  });
  it('falls back to seen positions when unseen run out', () => {
    expect(pickPauseSession(pool, new Set(pool.map((p) => p.id)), 4, () => 0.5)).toHaveLength(4);
  });
});

describe('scorePause', () => {
  it('critical: right move = full point; routine: right and fast = full, right and slow = half', () => {
    const lim = routineLimit(5);
    const r = scorePause([
      { kind: 'critical', correct: true, secs: 30 },
      { kind: 'critical', correct: false, secs: 1 },
      { kind: 'routine', correct: true, secs: lim - 1 },
      { kind: 'routine', correct: true, secs: lim + 5 },
    ], 5);
    expect(r.points).toBe(2.5);
    expect(r.pct).toBe(63);
  });
  it('a bullet player still gets a humane routine limit', () => expect(routineLimit(2)).toBeGreaterThanOrEqual(3));
});

describe('pauseReveal', () => {
  const base = { kind: 'critical', bestSan: 'Nd5', played: 'Qb3', playedError: true, secs: 2, cpBefore: 50 } as unknown as PausePosition;
  it('explains a critical moment with what happened in the game', () => {
    const t = pauseReveal(base, { correct: false, secs: 3 });
    expect(t).toMatch(/critical/i);
    expect(t).toMatch(/Nd5/);
    expect(t).toMatch(/Qb3/);
    expect(t).toMatch(/2s/);
  });
  it('explains a routine moment', () => {
    const t = pauseReveal({ ...base, kind: 'routine', playedError: false, secs: 25 }, { correct: true, secs: 12 });
    expect(t).toMatch(/routine/i);
    expect(t).toMatch(/25s/);
  });
});
