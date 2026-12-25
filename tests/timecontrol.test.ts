import { describe, expect, it } from 'vitest';
import { gamesFor, parseTc, resolveTc, tcHref, tcOptions, hashTab, isClockTimed, viewFor } from '../src/report/timecontrol';
import type { History } from '../src/stats/history';
import type { Review } from '../src/pipeline';
import type { Game } from '../src/types';

const g = (id: string, timeClass: string): Game => ({
  id, url: `u/${id}`, source: 'lichess', end: Number(id.slice(1)), color: 'white', timeClass, control: '180+2',
  rated: true, outcome: 'W', how: 'resigned', rating: 1500, oppRating: 1500, opp: 'x', opening: 'x', plies: 40, clocks: [], pgn: 'pgn',
});
const games = [g('g1', 'blitz'), g('g2', 'rapid'), g('g3', 'blitz'), g('g4', 'daily'), g('g5', 'blitz'), g('g6', 'bullet')];

describe('tcOptions', () => {
  it('lists the time controls the player has, fastest first, with counts, then All', () => {
    expect(tcOptions(games)).toEqual([
      { tc: 'bullet', games: 1 }, { tc: 'blitz', games: 3 }, { tc: 'rapid', games: 1 }, { tc: 'daily', games: 1 }, { tc: 'all', games: 6 },
    ]);
  });

  it('puts Lichess classical between rapid and daily, and an unknown class after the known ones', () => {
    const tcs = tcOptions([g('g1', 'daily'), g('g2', 'classical'), g('g3', 'chess960ish'), g('g4', 'ultraBullet')]).map((o) => o.tc);
    expect(tcs).toEqual(['ultraBullet', 'classical', 'daily', 'chess960ish', 'all']);
  });

  it('offers no All when there is only one time control (it would be the same report)', () => {
    expect(tcOptions([g('g1', 'blitz'), g('g2', 'blitz')])).toEqual([{ tc: 'blitz', games: 2 }]);
  });
});

describe('parseTc', () => {
  it('reads tc from the report and train hashes', () => {
    expect(parseTc('#report?tc=rapid')).toBe('rapid');
    expect(parseTc('#train?tc=all')).toBe('all');
    expect(parseTc('#train?tc=ultraBullet')).toBe('ultraBullet');
  });

  it('ignores other hashes and malformed values', () => {
    for (const h of ['#report', '#train', '#games?tc=rapid', '#train/speed?tc=rapid', '#report?tc=', '#report?tc=<script>', '#report?tc=' + 'a'.repeat(30), '#report?x=rapid']) {
      expect(parseTc(h)).toBeNull();
    }
  });
});

describe('resolveTc', () => {
  const opts = tcOptions(games);
  it('takes the address first, then the saved choice, then the main time control', () => {
    expect(resolveTc('rapid', 'daily', opts, 'blitz')).toBe('rapid');
    expect(resolveTc(null, 'daily', opts, 'blitz')).toBe('daily');
    expect(resolveTc(null, null, opts, 'blitz')).toBe('blitz');
  });

  it('never picks a time control the player has no games in', () => {
    expect(resolveTc('classical', 'correspondence', opts, 'blitz')).toBe('blitz');
    expect(resolveTc('all', null, [{ tc: 'blitz', games: 2 }], 'blitz')).toBe('blitz');
  });
});

describe('gamesFor and links', () => {
  it('filters to one time control, or keeps every game for All', () => {
    expect(gamesFor(games, 'blitz').map((x) => x.id)).toEqual(['g1', 'g3', 'g5']);
    expect(gamesFor(games, 'all')).toHaveLength(6);
  });

  it('builds the tab link with the time control', () => {
    expect(tcHref('report', 'rapid')).toBe('#report?tc=rapid');
    expect(tcHref('train', 'all')).toBe('#train?tc=all');
  });

  it('hashTab ignores the query so #report?tc=x is still the report', () => {
    expect(hashTab('#report?tc=rapid')).toBe('#report');
    expect(hashTab('#train')).toBe('#train');
    expect(hashTab('#train/speed')).toBe('#train/speed');
  });

  it('daily clocks are days between turns, not thinking time', () => {
    expect(isClockTimed('daily')).toBe(false);
    expect(isClockTimed('blitz')).toBe(true);
    expect(isClockTimed('all')).toBe(true);
  });
});

describe('viewFor', () => {
  const h = { total: 5, timeTrouble: { daily: { games: 5 } }, avgClockAfter15: 86_000 } as unknown as History;
  const review = { ids: ['g1'], think: { fast: 30 }, pause: [{ id: 'p' }], moments: [] } as unknown as Review;

  it('leaves a timed control untouched', () => {
    const v = viewFor('blitz', h, review);
    expect(v.h).toBe(h);
    expect(v.review).toBe(review);
  });

  it('drops the clock-based parts for daily and keeps the rest', () => {
    const v = viewFor('daily', h, review);
    expect(v.h.timeTrouble).toEqual({});
    expect(v.h.avgClockAfter15).toBeNull();
    expect(v.h.total).toBe(5);
    expect(v.review?.think).toBeUndefined();
    expect(v.review?.pause).toEqual([]);
    expect(v.review?.ids).toEqual(['g1']);
    expect(viewFor('daily', h, null).review).toBeNull();
  });
});
