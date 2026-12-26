/** Who the example report is, kept free of imports so build tools can read it too. */
import type { Source } from '../types';

export const DEMO_SITE: Source = 'chesscom';
/** Has a space, so it can never be a real chess.com or Lichess username (no clash with a saved player). */
export const DEMO_NAME = 'Example player';
