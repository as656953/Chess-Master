/** When the player was last here, per player: IndexedDB for the times, sessionStorage to tell a new visit. */
import type { Source } from '../types';
import { getItem, setItem } from '../store';
import { rollVisit, type Visit } from './logic';

const key = (site: Source, name: string) => `${site}:${name.toLowerCase()}:visit`;

function valid(v: unknown): v is Visit {
  if (!v || typeof v !== 'object') return false;
  const x = v as Record<string, unknown>;
  return typeof x.seenAt === 'number' && (x.prevAt === null || typeof x.prevAt === 'number');
}

/**
 * Record this visit; call each time a player's games are opened. `returning` is true for the first open in a new
 * browser session by a player seen before: that visit starts on Today.
 */
export async function touchVisit(site: Source, name: string, now = Date.now()): Promise<{ visit: Visit; returning: boolean }> {
  const flag = `cc:visit:${key(site, name)}`;
  let fresh = true;
  try { fresh = sessionStorage.getItem(flag) === null; sessionStorage.setItem(flag, '1'); } catch { /* private mode: every load is a visit */ }
  const raw = await getItem<unknown>(key(site, name)).catch(() => null);
  const v = rollVisit(valid(raw) ? raw : null, now, fresh);
  await setItem(key(site, name), v).catch((e) => console.warn('Saving the visit time failed', e));
  return { visit: v, returning: fresh && v.prevAt !== null };
}

export async function readVisit(site: Source, name: string): Promise<Visit | null> {
  const raw = await getItem<unknown>(key(site, name)).catch(() => null);
  return valid(raw) ? raw : null;
}
