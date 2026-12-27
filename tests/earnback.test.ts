import { describe, expect, it } from 'vitest';
import { earnBackOffer, applyEarnBack, DAILY_GOAL, streakInfo } from '../src/train/state';

/** day keys counted back from 2026-12-20 (a Sunday): back(0) = that day */
const back = (n: number) => {
  const d = new Date(2026, 11, 20);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const now = new Date(2026, 11, 20, 12);

describe('earn back a lost streak (Duolingo)', () => {
  it('offers the day that broke the streak when the freeze is spent and a run sits behind the gap', () => {
    // missed yesterday (the weekly freeze covers it) and 5 days ago, which breaks the streak
    const days = [2, 3, 4, 6, 7, 8, 9].map(back);
    const offer = earnBackOffer(days, now);
    expect(offer).toEqual({ missed: back(5), restores: streakInfo([...days, back(5), back(0)], now).n });
    expect(offer!.restores).toBe(9); // 0 and 2–9; the frozen day itself isn't counted
  });
  it('only for a gap in the last week', () => {
    expect(earnBackOffer([...[0, 1, 2, 3, 4, 5, 6, 7].map(back), ...[9, 10, 11].map(back)], now)).toBeNull();
  });
  it('no offer when the freeze already covers yesterday', () => {
    expect(earnBackOffer([2, 3, 4, 5].map(back), now)).toBeNull();
  });
  it('no offer when yesterday was trained, or nothing came before the gap', () => {
    expect(earnBackOffer([1, 2, 3].map(back), now)).toBeNull();
    expect(earnBackOffer([], now)).toBeNull();
    expect(earnBackOffer([back(0)], now)).toBeNull();
  });
  it('a double goal today wins the missed day back; less leaves the days alone', () => {
    const days = [2, 3, 4, 6, 7, 8, 9].map(back);
    expect(applyEarnBack(days, DAILY_GOAL * 2 - 1, now)).toBe(days);
    const won = applyEarnBack(days, DAILY_GOAL * 2, now);
    expect(won).toContain(back(5));
    expect(days).not.toContain(back(5));
  });
});

describe('earn back: once a day (regression)', () => {
  it('a second session the same day doesn’t win back an older break too', () => {
    const days = [2, 3, 4, 6, 7, 8, 9].map(back);
    const first = applyEarnBack(days, DAILY_GOAL * 3, now);
    expect(first).toContain(back(5));
    expect(applyEarnBack(first, DAILY_GOAL * 3, now, back(0))).toBe(first);
  });
});
