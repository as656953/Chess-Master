import { describe, expect, it } from 'vitest';
import { habitActions, parseTrainRoute, routeHref, gradeFor, type TrainRoute } from '../src/report/actions';
import { openingTagFor } from '../src/openings/repertoire';
import type { Habit, HabitId } from '../src/report/habits';

const habit = (id: HabitId, extra: Partial<Habit> = {}): Habit =>
  ({ id, title: 't', body: 'b', drill: 'd', severity: 1, ...extra });

describe('habitActions', () => {
  it('clock habit leads to the speed round, with the clock lesson second', () => {
    const [primary, second] = habitActions(habit('clock'));
    expect(primary.href).toBe('#train/speed');
    expect(primary.label).toMatch(/speed round/i);
    expect(second.href).toBe('#train/lesson/clock');
  });

  it('opening habit leads to that opening: its own learn page, then its puzzles', () => {
    const acts = habitActions(habit('opening', { opening: { name: 'Sicilian Defense', color: 'black' } }));
    expect(acts[0].label).toBe('Learn the Sicilian Defense');
    expect(parseTrainRoute(acts[0].href)).toEqual({ kind: 'learn', family: 'Sicilian Defense', color: 'black' });
    expect(acts[1].label).toBe('Sicilian Defense puzzles');
    expect(parseTrainRoute(acts[1].href)).toEqual({ kind: 'opening', family: 'Sicilian Defense', color: 'black' });
  });

  it.each<[HabitId, string]>([
    ['think', '#train/pause'],
    ['hanging', '#train/cards'],
    ['punish', '#train/puzzles'],
    ['conversion', '#train/conversion'],
    ['endgame', '#train/endgame'],
  ])('%s has a primary drill (%s) and a lesson', (id, href) => {
    const acts = habitActions(habit(id));
    expect(acts[0].href).toBe(href);
    expect(acts.some((a) => a.href.startsWith('#train/lesson/'))).toBe(true);
  });

  it('tilt has no drill: its fix is the stop rule itself', () => {
    expect(habitActions(habit('tilt'))).toEqual([]);
  });

  it('every action link parses back to a route', () => {
    const ids: HabitId[] = ['clock', 'think', 'hanging', 'punish', 'conversion', 'endgame', 'opening', 'tilt'];
    for (const id of ids) {
      for (const a of habitActions(habit(id, { opening: { name: 'Caro Kann Defense Advance', color: 'black' } }))) {
        expect(parseTrainRoute(a.href), a.href).not.toBeNull();
      }
    }
  });
});

describe('parseTrainRoute', () => {
  it('round-trips every route', () => {
    const routes: TrainRoute[] = [
      { kind: 'speed' }, { kind: 'pause' }, { kind: 'cards' }, { kind: 'puzzles' }, { kind: 'openings' },
      { kind: 'conversion' }, { kind: 'endgame' }, { kind: 'lesson', id: 'clock' },
      { kind: 'opening', family: 'Caro Kann Defense Advance', color: 'white' },
      { kind: 'learn', family: 'Sicilian Defense', color: 'black' },
    ];
    for (const r of routes) expect(parseTrainRoute(routeHref(r))).toEqual(r);
  });

  it('plain #train and other hashes are not routes', () => {
    expect(parseTrainRoute('#train')).toBeNull();
    expect(parseTrainRoute('#report')).toBeNull();
    expect(parseTrainRoute('')).toBeNull();
  });

  it('rejects anything malformed instead of guessing (hashes are user-editable)', () => {
    expect(parseTrainRoute('#train/nope')).toBeNull();
    expect(parseTrainRoute('#train/lesson/unknown')).toBeNull();
    expect(parseTrainRoute('#train/opening?family=Sicilian&color=green')).toBeNull();
    expect(parseTrainRoute('#train/opening?color=white')).toBeNull();
    expect(parseTrainRoute('#train/learn?family=Sicilian+Defense')).toBeNull();
    expect(parseTrainRoute(`#train/opening?family=${'x'.repeat(200)}&color=white`)).toBeNull();
    expect(parseTrainRoute('#train/opening?family=%3Cscript%3E&color=white')).toBeNull();
  });
});

describe('gradeFor', () => {
  it('grades the queue like moves: worst first', () => {
    expect([0, 1, 2].map(gradeFor)).toEqual([
      { glyph: '??', cls: 'blunder', label: 'Costing you the most' },
      { glyph: '?', cls: 'mistake', label: 'Fix next' },
      { glyph: '?!', cls: 'inacc', label: 'Worth watching' },
    ]);
  });
});

describe('openingTagFor', () => {
  const tags = ['Sicilian_Defense', 'Sicilian_Defense_Najdorf_Variation', 'Caro-Kann_Defense', 'Caro-Kann_Defense_Advance_Variation', 'Queens_Pawn_Game'];
  it.each([
    ['Sicilian Defense', 'Sicilian_Defense'],
    ['Caro Kann Defense Advance', 'Caro-Kann_Defense_Advance_Variation'],
    ['Caro Kann Defense Exchange', 'Caro-Kann_Defense'],
    ['Sicilian Defense Najdorf', 'Sicilian_Defense_Najdorf_Variation'],
    ["Queen's Pawn Game Zukertort", 'Queens_Pawn_Game'],
  ])('%s → %s', (family, tag) => expect(openingTagFor(family, tags)).toBe(tag));
  it('returns null when nothing matches', () => {
    expect(openingTagFor('Bongcloud Attack', tags)).toBeNull();
  });
});

describe('report sentences', () => {
  it('advice is the sentence after the number', async () => {
    const { adviceSentence, firstSentence } = await import('../src/report/poster');
    const body = 'In 15 of your last 50 games you left a piece where it could be taken (13 times it was a rook or queen). Before every move, ask: can this piece be captured? Then move.';
    expect(firstSentence(body)).toMatch(/^In 15 .*queen\)\.$/);
    expect(adviceSentence(body)).toBe('Before every move, ask: can this piece be captured?');
    expect(adviceSentence('Only one.')).toBe('Only one.');
  });
});
