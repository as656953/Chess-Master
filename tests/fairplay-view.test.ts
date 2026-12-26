import { describe, expect, it } from 'vitest';
import { fairPlayNote, verdictBadge } from '../src/fairplay/view';

describe('fairPlayNote', () => {
  it('is empty when no game was against a flagged account', () => {
    expect(fairPlayNote('chesscom', { games: 0, losses: 0, ids: new Set() }, false)).toBe('');
  });
  it('uses the site’s own verdict, singular and plural', () => {
    const one = fairPlayNote('lichess', { games: 1, losses: 1, ids: new Set(['a']) }, false);
    expect(one).toContain('was against an account Lichess later marked for breaking its terms of service, including 1 loss');
    expect(one).toContain('Leave it out of my numbers');
    const many = fairPlayNote('chesscom', { games: 3, losses: 2, ids: new Set(['a', 'b', 'c']) }, true);
    expect(many).toContain('were against accounts chess.com later closed for fair-play violations, including 2 losses');
    expect(many).toContain('They are left out of your record');
    expect(many).toContain('aria-pressed="true"');
  });
});

describe('verdictBadge', () => {
  it('names the site’s decision', () => {
    expect(verdictBadge('chesscom')).toContain('Closed for fair play');
    expect(verdictBadge('lichess')).toContain('Marked by Lichess');
  });
});
