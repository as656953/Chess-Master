import { describe, expect, it } from 'vitest';
import { EMPTY, colorFor, toggleArrow, toggleCircle, isEmpty } from '../src/train/annotate';

describe('colorFor (chess.com / Lichess modifiers)', () => {
  it('maps plain, shift, alt and shift+alt to green, red, blue, orange', () => {
    expect(colorFor({})).toBe('g');
    expect(colorFor({ shift: true })).toBe('r');
    expect(colorFor({ alt: true })).toBe('b');
    expect(colorFor({ shift: true, alt: true })).toBe('o');
  });
  it('treats Ctrl as Shift and Meta as Alt, like the sites do', () => {
    expect(colorFor({ ctrl: true })).toBe('r');
    expect(colorFor({ meta: true })).toBe('b');
  });
});

describe('toggleArrow', () => {
  it('adds an arrow without touching the input', () => {
    const a = toggleArrow(EMPTY, 'e2', 'e4', 'g');
    expect(a.arrows).toEqual([{ from: 'e2', to: 'e4', color: 'g' }]);
    expect(EMPTY.arrows).toEqual([]);
  });
  it('drawing the same arrow again removes it', () => {
    const a = toggleArrow(toggleArrow(EMPTY, 'e2', 'e4', 'g'), 'e2', 'e4', 'g');
    expect(isEmpty(a)).toBe(true);
  });
  it('the same squares in another color replace the color', () => {
    const a = toggleArrow(toggleArrow(EMPTY, 'e2', 'e4', 'g'), 'e2', 'e4', 'r');
    expect(a.arrows).toEqual([{ from: 'e2', to: 'e4', color: 'r' }]);
  });
  it('ignores an arrow from a square to itself', () => {
    expect(toggleArrow(EMPTY, 'e2', 'e2', 'g')).toBe(EMPTY);
  });
});

describe('toggleCircle', () => {
  it('adds, recolors and removes a circle', () => {
    const one = toggleCircle(EMPTY, 'd5', 'g');
    expect(one.circles).toEqual([{ square: 'd5', color: 'g' }]);
    expect(toggleCircle(one, 'd5', 'b').circles).toEqual([{ square: 'd5', color: 'b' }]);
    expect(isEmpty(toggleCircle(one, 'd5', 'g'))).toBe(true);
  });
});
