import { describe, expect, it } from 'vitest';
import { scrubUrl } from '../src/observe';

describe('scrubUrl: no usernames or game ids leave the browser in reports or analytics', () => {
  it.each([
    ['https://coach.app/#p/lichess/EricRosen', 'https://coach.app/#p'],
    ['https://coach.app/#games/6b49f0ae-fb71-11f1?ply=69', 'https://coach.app/#games/game'],
    ['https://coach.app/#train/learn?family=Sicilian+Defense&color=black', 'https://coach.app/#train/learn'],
    ['https://api.chess.com/pub/player/magmuscarlsun/games/2026/12', 'https://api.chess.com/pub/player/[user]/games/2026/12'],
    ['https://lichess.org/api/games/user/EricRosen?max=1000', 'https://lichess.org/api/games/user/[user]'],
    ['https://coach.app/#report', 'https://coach.app/#report'],
    ['https://coach.app/', 'https://coach.app/'],
  ])('%s → %s', (input, out) => expect(scrubUrl(input)).toBe(out));
  it('leaves things that are not URLs alone', () => {
    expect(scrubUrl('not a url')).toBe('not a url');
  });
});
