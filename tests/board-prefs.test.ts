import { describe, expect, it } from 'vitest';
import { parseBoardPrefs, DEFAULT_BOARD, BOARD_THEMES } from '../src/review/settings';

describe('board preferences', () => {
  it('defaults to the familiar green board, Standard pieces, coordinates on', () => {
    expect(DEFAULT_BOARD).toEqual({ pieces: 'standard', theme: 'green', coords: true, size: 'medium', moments: 'you' });
    expect(BOARD_THEMES.green).toEqual(['#ebecd0', '#739552']);
  });
  it('keeps valid stored values and replaces anything else with the default', () => {
    expect(parseBoardPrefs('{"pieces":"standard","theme":"brown","coords":false}')).toEqual({ pieces: 'standard', theme: 'brown', coords: false, size: 'medium', moments: 'you' });
    expect(parseBoardPrefs('{"pieces":"comic","theme":"pink","coords":"yes","moments":"everyone"}')).toEqual(DEFAULT_BOARD);
    expect(parseBoardPrefs('{"moments":"both"}').moments).toBe('both');
    expect(parseBoardPrefs('{"size":"large"}').size).toBe('large');
    expect(parseBoardPrefs('{"size":"huge"}').size).toBe('medium');
    expect(parseBoardPrefs('not json')).toEqual(DEFAULT_BOARD);
    expect(parseBoardPrefs(null)).toEqual(DEFAULT_BOARD);
  });
  it('moves anyone who chose Staunty (non-commercial licence, removed) to Standard, keeping their other choices', () => {
    expect(parseBoardPrefs('{"pieces":"staunty","theme":"blue","coords":false}')).toEqual({ pieces: 'standard', theme: 'blue', coords: false, size: 'medium', moments: 'you' });
  });
});
