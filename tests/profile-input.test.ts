import { describe, expect, it } from 'vitest';
import { parseProfileInput } from '../src/ingest/profile';

describe('parseProfileInput', () => {
  it('keeps a plain username and drops a leading @', () => {
    expect(parseProfileInput('  Hikaru ')).toEqual({ name: 'Hikaru' });
    expect(parseProfileInput('@DrNykterstein')).toEqual({ name: 'DrNykterstein' });
  });

  it('reads chess.com profile links in their usual shapes', () => {
    for (const url of [
      'https://www.chess.com/member/hikaru',
      'chess.com/member/hikaru/',
      'https://chess.com/players/hikaru?tab=games',
      'https://www.chess.com/stats/live/blitz/hikaru',
      'https://www.chess.com/games/archive/hikaru',
      'http://m.chess.com/member/hikaru#top',
    ]) expect(parseProfileInput(url)).toEqual({ name: 'hikaru', site: 'chesscom' });
  });

  it('reads Lichess profile links', () => {
    expect(parseProfileInput('https://lichess.org/@/EricRosen')).toEqual({ name: 'EricRosen', site: 'lichess' });
    expect(parseProfileInput('lichess.org/@/Eric_Rosen-2/all')).toEqual({ name: 'Eric_Rosen-2', site: 'lichess' });
  });

  it('leaves game links and other text for the username check to reject', () => {
    expect(parseProfileInput('https://lichess.org/abcd1234').site).toBeUndefined();
    expect(parseProfileInput('https://www.chess.com/game/live/12345').site).toBeUndefined();
  });
});
