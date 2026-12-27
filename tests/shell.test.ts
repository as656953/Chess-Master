import { describe, expect, it } from 'vitest';
import { goTarget, isAppRoute, notFoundPage } from '../src/shell';

describe('isAppRoute', () => {
  it('knows the start screen, the tabs with their sub-routes, and the year in chess', () => {
    for (const h of ['', '#', '#report', '#report?tc=rapid', '#train', '#train/cards', '#games', '#games/abc123', '#games/abc123/14', '#wrapped', '#today']) {
      expect(isAppRoute(h), h).toBe(true);
    }
  });
  it('rejects anything else', () => {
    for (const h of ['#reports', '#trainer', '#gamesx', '#wrapped/2025', '#settings', '#nope', '#about-us']) {
      expect(isAppRoute(h), h).toBe(false);
    }
  });
});

describe('goTarget', () => {
  it('maps the second key of a "g" sequence to a tab', () => {
    expect(goTarget('r')).toBe('#report');
    expect(goTarget('g')).toBe('#games');
    expect(goTarget('t')).toBe('#train');
    expect(goTarget('d')).toBe('#today');
    expect(goTarget('x')).toBeNull();
  });
});

describe('notFoundPage', () => {
  it('leads back to the report when a player is loaded, else to the start page', () => {
    expect(notFoundPage(true)).toContain('href="#report"');
    expect(notFoundPage(false)).toContain('href="#"');
    expect(notFoundPage(false)).toContain('That page doesn’t exist.');
  });
});
