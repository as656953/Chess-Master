import { describe, expect, it } from 'vitest';
import { parseBoardPrefs, DEFAULT_BOARD, BOARD_THEMES } from '../src/review/settings';

describe('board preferences', () => {
  it('defaults to the familiar green board, Staunty pieces, coordinates on', () => {
    expect(DEFAULT_BOARD).toEqual({ pieces: 'staunty', theme: 'green', coords: true });
    expect(BOARD_THEMES.green).toEqual(['#ebecd0', '#739552']);
  });
  it('keeps valid stored values and replaces anything else with the default', () => {
    expect(parseBoardPrefs('{"pieces":"standard","theme":"brown","coords":false}')).toEqual({ pieces: 'standard', theme: 'brown', coords: false });
    expect(parseBoardPrefs('{"pieces":"comic","theme":"pink","coords":"yes"}')).toEqual(DEFAULT_BOARD);
    expect(parseBoardPrefs('not json')).toEqual(DEFAULT_BOARD);
    expect(parseBoardPrefs(null)).toEqual(DEFAULT_BOARD);
  });
});
