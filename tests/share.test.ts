import { describe, expect, it } from 'vitest';
import { parseShareHash, shareUrl, cardLines } from '../src/report/share';

describe('share links', () => {
  it('parses #p/<site>/<name>', () => {
    expect(parseShareHash('#p/lichess/EricRosen')).toEqual({ site: 'lichess', name: 'EricRosen' });
    expect(parseShareHash('#p/chesscom/magmus_carlsun')).toEqual({ site: 'chesscom', name: 'magmus_carlsun' });
  });
  it('rejects other sites, bad names and other hashes', () => {
    for (const h of ['', '#report', '#p/fide/x', '#p/lichess/', '#p/lichess/a', '#p/lichess/<script>', '#p/lichess/a/b', `#p/lichess/${'x'.repeat(40)}`]) {
      expect(parseShareHash(h), h).toBeNull();
    }
  });
  it('builds the link from the page origin', () => {
    expect(shareUrl('https://coach.example', 'lichess', 'EricRosen')).toBe('https://coach.example/#p/lichess/EricRosen');
  });
  it('links to a player’s year in chess', () => {
    expect(shareUrl('https://coach.example', 'chesscom', 'bob', true)).toBe('https://coach.example/#p/chesscom/bob/wrapped');
    expect(parseShareHash('#p/chesscom/bob/wrapped')).toEqual({ site: 'chesscom', name: 'bob', wrapped: true });
    expect(parseShareHash('#p/chesscom/bob/report')).toBeNull();
  });
});

describe('share card text', () => {
  it('leads with the clock numbers when there are any', () => {
    const l = cardLines({ name: 'bob', site: 'lichess', timeClass: 'blitz', low: 31, notLow: 61, games: 2577, headline: 'You lose to your clock.' });
    expect(l.big).toEqual(['31%', '61%']);
    expect(l.caption).toBe('blitz score under 10 seconds vs with time · 2,577 games');
  });
  it('falls back to the headline alone', () => {
    const l = cardLines({ name: 'bob', site: 'chesscom', timeClass: 'rapid', low: null, notLow: null, games: 40, headline: 'Your games in numbers.' });
    expect(l.big).toBeNull();
    expect(l.site).toBe('chess.com');
  });
});
