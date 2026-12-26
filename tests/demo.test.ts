import { describe, expect, it } from 'vitest';
import { anonymizeGames, anonymizePgn } from '../tools/demo-lib';
import { demoBanner, isDemo, validEntries, validGames, DEMO_NAME } from '../src/demo/demo';
import type { Game } from '../src/types';

const PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.01"]
[White "RealMe"]
[Black "SomeRival"]
[Result "0-1"]
[WhiteElo "900"]
[BlackElo "910"]
[TimeControl "180+2"]
[Termination "SomeRival won by resignation"]
[Link "https://www.chess.com/game/live/123"]

1. e4 {[%clk 0:03:01]} 1... e5 {[%clk 0:03:00]} 0-1
`;

function game(over: Partial<Game>): Game {
  return {
    id: 'x', url: 'https://www.chess.com/game/live/123', source: 'chesscom', end: 0, color: 'white', timeClass: 'blitz',
    control: '180+2', rated: true, outcome: 'L', how: 'resigned', rating: 900, oppRating: 910, opp: 'SomeRival',
    opening: 'Kings Pawn', plies: 2, clocks: [181, 180], pgn: PGN, ...over,
  };
}

describe('anonymizing the example games', () => {
  it('rewrites the PGN with only safe tags and the moves untouched', () => {
    const out = anonymizePgn(PGN, 'white', 'Opponent 7');
    expect(out).toContain('[White "Example player"]');
    expect(out).toContain('[Black "Opponent 7"]');
    expect(out).toContain('1. e4 {[%clk 0:03:01]} 1... e5 {[%clk 0:03:00]} 0-1');
    expect(out).not.toMatch(/RealMe|SomeRival|Link|Termination|chess\.com/i);
  });

  it('keeps the last games, numbers opponents consistently and drops links and ids', () => {
    const games = [
      game({ id: 'a', end: 3, opp: 'Rival' }), game({ id: 'b', end: 1, opp: 'Old' }),
      game({ id: 'c', end: 2, opp: 'rival' }), game({ id: 'd', end: 4, opp: 'Other' }),
    ];
    const out = anonymizeGames(games, 3);
    expect(out.map((g) => g.opp)).toEqual(['Opponent 1', 'Opponent 1', 'Opponent 2']);
    expect(out.map((g) => g.id)).toEqual(['demo-0001', 'demo-0002', 'demo-0003']);
    expect(out.every((g) => g.url === '')).toBe(true);
    expect(JSON.stringify(out)).not.toMatch(/Rival|Other|RealMe/);
  });
});

describe('the example player', () => {
  it('is never a real username', () => {
    expect(isDemo('chesscom', DEMO_NAME)).toBe(true);
    expect(isDemo('chesscom', 'example player')).toBe(true);
    expect(isDemo('lichess', DEMO_NAME)).toBe(false);
    expect(DEMO_NAME).toContain(' ');
  });

  it('writes only its own precomputed entries', () => {
    const entries = validEntries([
      ['kv', 'chesscom:example player:review:blitz', { ok: 1 }],
      ['reviews', 'chesscom:example player:m:12:r1:demo-0001', []],
      ['kv', 'chesscom:magnus:train', {}],
      ['kv', 'players', []],
      ['other', 'chesscom:example player:x', 1],
      'junk',
    ]);
    expect(entries.map((e) => e[1])).toEqual(['chesscom:example player:review:blitz', 'chesscom:example player:m:12:r1:demo-0001']);
    expect(validEntries({})).toEqual([]);
  });

  it('accepts only well-formed games', () => {
    expect(validGames([game({ id: 'demo-0001' }), { id: 1 }, null, game({ source: 'lichess' })]).length).toBe(1);
    expect(validGames('nope')).toEqual([]);
  });

  it('says it is an example and offers the real thing', () => {
    const html = demoBanner();
    expect(html).toContain('Example report.');
    expect(html).toContain('names removed');
    expect(html).toContain('id="demo-own"');
  });
});
