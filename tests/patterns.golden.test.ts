/**
 * Golden test for the cross-game aggregation: feed the Python prototype's engine output
 * (Stockfish 19 depth 16 on 64 games) through the TS patterns code; it must reproduce
 * reference/patterns.json. Fixture is local-only (gitignored).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { buildPatterns } from '../src/engine/patterns';
import { outcomeOf } from '../src/ingest/normalize';
import type { GameReview, MoveRow } from '../src/engine/review';
import type { Game } from '../src/types';

const file = new URL('./fixtures/golden/analysis.json', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('../reference/patterns.json', import.meta.url), 'utf8'));

function load(): GameReview[] {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  return raw.map((g: any): GameReview => {
    const game = {
      id: g.url, url: g.url, source: 'chesscom', end: g.end_time * 1000, color: g.color, timeClass: 'blitz',
      control: '180+2', rated: true, outcome: outcomeOf(g.result), how: g.result, rating: g.my_rating,
      oppRating: g.opp_rating, opp: g.opp, opening: g.opening, plies: g.moves.length, clocks: [], pgn: '',
    } as Game;
    const moves = g.moves.map((m: any): MoveRow => ({
      ply: m.ply, moveNo: m.move_no, mover: m.mover, fen: m.fen, san: m.san, from: '', to: '',
      best: m.best, bestFrom: null, bestTo: null, pv: m.pv, cpBefore: m.cp_before, cpAfter: m.cp_after,
      cpl: m.cpl, winDrop: m.win_drop, label: m.label, clock: m.clock, phase: m.phase,
      replyCaptures: m.best_reply_captures,
    }));
    return { game, moves };
  });
}

describe.runIf(existsSync(file))('patterns match the Python prototype', () => {
  // loaded in beforeAll: a skipped describe still runs its body to collect tests, so no file reads up here
  let p!: ReturnType<typeof buildPatterns>;
  beforeAll(() => { p = buildPatterns(load()); });

  it('counts moves, labels and ACPL', () => {
    expect(p.games).toBe(expected.games);
    expect(p.userMoves).toBe(expected.user_moves);
    expect(p.acpl).toBe(expected.acpl);
    expect(p.labels).toEqual(expected.labels);
  });

  it('splits by phase and clock bucket', () => {
    for (const [k, v] of Object.entries<any>(expected.by_phase)) {
      expect(p.byPhase[k as 'opening']).toMatchObject({ moves: v.moves, acpl: v.acpl, blunders: v.blunders, blunderRate: v.blunder_rate_per_100 });
    }
    for (const [k, v] of Object.entries<any>(expected.by_clock)) {
      expect(p.byClock[k]).toMatchObject({ moves: v.moves, acpl: v.acpl, blunderRate: v.blunder_rate_per_100 });
    }
    expect(p.avgClockAfterMove15).toBe(expected.avg_clock_after_move15);
  });

  it('finds hung material, missed punishments and thrown wins', () => {
    expect(p.blundersAllowingCapture).toEqual(expected.blunders_allowing_capture);
    expect(p.oppBlunders).toBe(expected.opp_blunders);
    expect(p.missedPunish).toBe(expected.missed_punish);
    expect(p.thrown).toBe(expected['games_with_+3_not_won']);
    expect(p.thrownHow).toEqual(expected.thrown_how);
  });

  it('ranks the same worst moments', () => {
    const want = expected.worst.slice(0, 8).map((w: any) => [w.move_no, w.san]);
    expect(p.worst.slice(0, 8).map((c) => [c.move.moveNo, c.move.san])).toEqual(want);
  });
});
