/**
 * Every habit on the report ends in an action: a deep link into the Train tab that opens the right drill.
 * Links are plain hashes ("#train/speed"), so they work as ordinary <a href> and survive a reload.
 */
import type { Color } from '../types';
import type { Habit } from './habits';

export type TrainRoute =
  | { kind: 'daily' | 'speed' | 'pause' | 'cards' | 'puzzles' | 'openings' | 'conversion' | 'endgame' }
  | { kind: 'lesson'; id: LessonId }
  | { kind: 'opening' | 'learn'; family: string; color: Color };

/** Lesson ids in src/train/lessons.ts; anything else in a hash is rejected. */
const LESSON_IDS = ['safety', 'discovered', 'punish', 'convert', 'clock', 'think', 'endgame'] as const;
type LessonId = (typeof LESSON_IDS)[number];
const SIMPLE = ['daily', 'speed', 'pause', 'cards', 'puzzles', 'openings', 'conversion', 'endgame'] as const;
/** Opening family names as the ingest step writes them: letters, spaces, a few separators. */
const FAMILY = /^[A-Za-z0-9 '’.,:-]{2,80}$/;

export interface Action {
  label: string;
  href: string;
}

export function routeHref(r: TrainRoute): string {
  if (r.kind === 'lesson') return `#train/lesson/${r.id}`;
  if (r.kind === 'opening' || r.kind === 'learn') return `#train/${r.kind}?${new URLSearchParams({ family: r.family, color: r.color })}`;
  return `#train/${r.kind}`;
}

/** The Train route in a location hash, or null for "#train", other tabs and anything malformed. */
export function parseTrainRoute(hash: string): TrainRoute | null {
  const m = /^#train\/([a-z]+)(?:\/([a-z]+))?(?:\?(.*))?$/.exec(hash);
  if (!m) return null;
  const [, kind, sub, query] = m;
  if ((SIMPLE as readonly string[]).includes(kind) && !sub && !query) return { kind: kind as (typeof SIMPLE)[number] };
  if (kind === 'lesson' && sub && (LESSON_IDS as readonly string[]).includes(sub) && !query) return { kind: 'lesson', id: sub as LessonId };
  if ((kind === 'opening' || kind === 'learn') && !sub && query) {
    const q = new URLSearchParams(query);
    const family = q.get('family') ?? '';
    const color = q.get('color');
    if (FAMILY.test(family) && (color === 'white' || color === 'black')) return { kind, family, color };
  }
  return null;
}

const a = (label: string, r: TrainRoute): Action => ({ label, href: routeHref(r) });

/** Primary action first. Empty when the habit has no drill (the stop rule is its own fix). */
export function habitActions(h: Habit): Action[] {
  switch (h.id) {
    case 'clock': return [a('Speed round: 15-second puzzles', { kind: 'speed' }), a('Read the clock lesson', { kind: 'lesson', id: 'clock' })];
    case 'think': return [a('Play “Pause or play?”', { kind: 'pause' }), a('Which moves deserve your time?', { kind: 'lesson', id: 'think' })];
    case 'hanging': return [a('Review your own mistakes', { kind: 'cards' }), a('The 3-second safety check', { kind: 'lesson', id: 'safety' })];
    case 'punish': return [a('Solve puzzles on your themes', { kind: 'puzzles' }), a('When they blunder: what changed?', { kind: 'lesson', id: 'punish' })];
    case 'conversion': return [a('Replay a won position', { kind: 'conversion' }), a('Converting a winning position', { kind: 'lesson', id: 'convert' })];
    case 'endgame': return [a('Play the endgame essentials', { kind: 'endgame' }), a('King and pawn basics', { kind: 'lesson', id: 'endgame' })];
    case 'opening': {
      const o = h.opening;
      if (!o) return [a('Open your repertoire', { kind: 'openings' })];
      return [a(`Learn the ${o.name}`, { kind: 'learn', family: o.name, color: o.color }), a(`${o.name} puzzles`, { kind: 'opening', family: o.name, color: o.color })];
    }
    case 'tilt': return [];
  }
}

export interface Grade {
  glyph: string;
  /** CSS modifier: grade-blunder / grade-mistake / grade-inacc */
  cls: 'blunder' | 'mistake' | 'inacc';
  label: string;
}

/** Habits are graded the way chess.com grades moves, by their place in the queue. */
export function gradeFor(rank: number): Grade {
  if (rank === 0) return { glyph: '??', cls: 'blunder', label: 'Costing you the most' };
  if (rank === 1) return { glyph: '?', cls: 'mistake', label: 'Fix next' };
  return { glyph: '?!', cls: 'inacc', label: 'Worth watching' };
}
