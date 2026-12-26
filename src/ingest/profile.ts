/** Read what someone typed or pasted in the username box: a plain name, "@name", or a profile link. */
import type { Source } from '../types';

export interface ProfileInput {
  name: string;
  /** set when the text was a link (or a link without the scheme) to one site's profile */
  site?: Source;
}

const NAME = '([A-Za-z0-9][A-Za-z0-9_-]{0,49})';
const CHESSCOM = [
  new RegExp(`^chess\\.com/(?:member|players)/${NAME}(?:[/?#]|$)`, 'i'),
  new RegExp(`^chess\\.com/stats/[a-z]+/[a-z0-9_]+/${NAME}(?:[/?#]|$)`, 'i'),
  new RegExp(`^chess\\.com/games/archive/${NAME}(?:[/?#]|$)`, 'i'),
];
const LICHESS = [new RegExp(`^lichess\\.org/@/${NAME}(?:[/?#]|$)`, 'i')];

export function parseProfileInput(raw: string): ProfileInput {
  const text = raw.trim();
  const bare = text.replace(/^https?:\/\//i, '').replace(/^(?:www\.|m\.)/i, '');
  for (const re of CHESSCOM) {
    const m = bare.match(re);
    if (m) return { name: m[1], site: 'chesscom' };
  }
  for (const re of LICHESS) {
    const m = bare.match(re);
    if (m) return { name: m[1], site: 'lichess' };
  }
  return { name: text.replace(/^@/, '') };
}

export const OTHER_SITE: Record<Source, Source> = { chesscom: 'lichess', lichess: 'chesscom' };
