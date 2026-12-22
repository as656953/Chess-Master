import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { cueFor, parseVolume, DEFAULT_VOLUME } from '../src/train/sound';
import { addToday, todayDone, DAILY_GOAL } from '../src/train/state';

const moveAfter = (fen: string, san: string) => new Chess(fen).move(san);

describe('cueFor', () => {
  it('own and opponent moves sound different', () => {
    const m = new Chess().move('e4');
    expect(cueFor(m, true)).toBe('move');
    expect(cueFor(m, false)).toBe('moveOpp');
  });
  it('capture, castle, promotion, check', () => {
    expect(cueFor(moveAfter('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5'), true)).toBe('capture');
    expect(cueFor(moveAfter('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'O-O'), true)).toBe('castle');
    expect(cueFor(moveAfter('8/P6k/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q'), true)).toBe('promote');
    expect(cueFor(moveAfter('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8+'), true)).toBe('check');
  });
  it('mate ends the game', () => {
    expect(cueFor(moveAfter('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'Ra8#'), true)).toBe('gameEnd');
  });
});

describe('parseVolume', () => {
  it('reads 0..1 and falls back to the default', () => {
    expect(parseVolume('0.4')).toBe(0.4);
    expect(parseVolume('0')).toBe(0);
    expect(parseVolume('7')).toBe(1);
    expect(parseVolume('-1')).toBe(0);
    expect(parseVolume('loud')).toBe(DEFAULT_VOLUME);
    expect(parseVolume(null)).toBe(DEFAULT_VOLUME);
  });
});

describe('daily goal', () => {
  it('counts positions done today and starts over on a new day', () => {
    let t = addToday(undefined, 6, '2026-12-22');
    t = addToday(t, 5, '2026-12-22');
    expect(t).toEqual({ day: '2026-12-22', done: 11 });
    expect(todayDone(t, '2026-12-22')).toBe(11);
    expect(todayDone(t, '2026-12-23')).toBe(0);
    expect(addToday(t, 2, '2026-12-23')).toEqual({ day: '2026-12-23', done: 2 });
    expect(DAILY_GOAL).toBeGreaterThan(0);
  });
});
