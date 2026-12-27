/**
 * Your own lines off a game (from free analysis), kept per game like a Lichess study: shown indented under
 * the move they branch from, reopened with a click. The game itself stays the main line: it's what was played.
 */
import { getItem, setItem } from '../store';

export interface Variation {
  id: string;
  /** the game move the line starts after; -1 = from the start position */
  ply: number;
  sans: string[];
  /** when it was last changed (ms), to drop the oldest past the cap */
  at: number;
}

export const MAX_VARIATIONS = 20;

/** Save or replace the line with this id; an empty line removes it; an identical line from the same move is dropped. */
export function saveVariation(list: readonly Variation[], v: Variation): Variation[] {
  const key = (x: Variation) => `${x.ply}|${x.sans.join(' ')}`;
  const rest = list.filter((x) => x.id !== v.id && key(x) !== key(v));
  const next = v.sans.length ? [...rest, v] : rest;
  const kept = next.length > MAX_VARIATIONS ? [...next].sort((a, b) => b.at - a.at).slice(0, MAX_VARIATIONS) : next;
  return kept.sort((a, b) => a.ply - b.ply || a.at - b.at);
}

export function removeVariation(list: readonly Variation[], id: string): Variation[] {
  return list.filter((x) => x.id !== id);
}

/** "12… Nf6 13. Bxf6": move numbers for a line that starts after game ply `ply`. */
export function numbered(ply: number, sans: readonly string[]): string {
  return sans.map((san, i) => {
    const p = ply + 1 + i;
    const no = Math.floor(p / 2) + 1;
    if (p % 2 === 0) return `${no}. ${san}`;
    return i === 0 ? `${no}… ${san}` : san;
  }).join(' ');
}

export function variationsAfter(list: readonly Variation[]): Map<number, Variation[]> {
  const m = new Map<number, Variation[]>();
  for (const v of list) m.set(v.ply, [...(m.get(v.ply) ?? []), v]);
  return m;
}

/** Under the player's prefix, so removing the player deletes them too (pipeline.ts forgetPlayer). */
const key = (site: string, name: string, gameId: string) => `${site}:${name.toLowerCase()}:var:${gameId}`;
/** where the first v0.8 build kept them */
const oldKey = (site: string, name: string, gameId: string) => `var:${site}:${name.toLowerCase()}:${gameId}`;

export async function loadVariations(site: string, name: string, gameId: string): Promise<Variation[]> {
  try {
    const v = (await getItem<Variation[]>(key(site, name, gameId))) ?? (await getItem<Variation[]>(oldKey(site, name, gameId)));
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string' && Number.isInteger(x.ply) && Array.isArray(x.sans)) : [];
  } catch (e) {
    console.warn('Could not read saved lines', e);
    return [];
  }
}

export async function storeVariations(site: string, name: string, gameId: string, list: readonly Variation[]): Promise<void> {
  try {
    await setItem(key(site, name, gameId), list);
  } catch (e) {
    console.warn('Could not save lines', e);
  }
}
