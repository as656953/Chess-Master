import { describe, expect, it } from 'vitest';
import { saveVariation, removeVariation, numbered, variationsAfter, MAX_VARIATIONS, type Variation } from '../src/review/variations';
import { moveList, type ListPly } from '../src/review/movelist';

const v = (id: string, ply: number, sans: string[], at = 1): Variation => ({ id, ply, sans, at });

describe('saveVariation', () => {
  it('adds a new line and keeps the input unchanged', () => {
    const list: Variation[] = [];
    const out = saveVariation(list, v('a', 4, ['Nf3']));
    expect(out).toHaveLength(1);
    expect(list).toHaveLength(0);
  });
  it('replaces the line with the same id (the line being edited)', () => {
    const out = saveVariation([v('a', 4, ['Nf3'])], v('a', 4, ['Nf3', 'Nc6']));
    expect(out).toEqual([v('a', 4, ['Nf3', 'Nc6'])]);
  });
  it('an empty line removes it', () => {
    expect(saveVariation([v('a', 4, ['Nf3'])], v('a', 4, []))).toEqual([]);
  });
  it('drops a different line with the same moves from the same move', () => {
    const out = saveVariation([v('a', 4, ['Nf3', 'Nc6'])], v('b', 4, ['Nf3', 'Nc6']));
    expect(out.map((x) => x.id)).toEqual(['b']);
  });
  it('keeps the list sorted by move and capped, dropping the oldest', () => {
    let list: Variation[] = [];
    for (let i = 0; i < MAX_VARIATIONS + 3; i++) list = saveVariation(list, v(`id${i}`, 40 - i, ['e4'], i));
    expect(list).toHaveLength(MAX_VARIATIONS);
    expect(list.some((x) => x.id === 'id0')).toBe(false);
    expect(list.map((x) => x.ply)).toEqual([...list.map((x) => x.ply)].sort((a, b) => a - b));
  });
});

describe('removeVariation', () => {
  it('removes by id', () => {
    expect(removeVariation([v('a', 1, ['e4']), v('b', 2, ['d4'])], 'a').map((x) => x.id)).toEqual(['b']);
  });
});

describe('numbered', () => {
  it('numbers a line that starts after White’s move (Black to move)', () => {
    // ply 0 is 1. e4; a line after it starts with Black's 1st move
    expect(numbered(0, ['c5', 'Nf3'])).toBe('1… c5 2. Nf3');
  });
  it('numbers a line from the start position', () => {
    expect(numbered(-1, ['d4', 'd5'])).toBe('1. d4 d5');
  });
});

describe('variationsAfter / moveList', () => {
  const p = (ply: number): ListPly => ({ ply, san: `m${ply}`, grade: null, book: false, forced: false, time: { secs: null, kind: null } });
  it('groups lines by the move they branch from', () => {
    const m = variationsAfter([v('a', 2, ['x']), v('b', 2, ['y']), v('c', 5, ['z'])]);
    expect(m.get(2)?.map((x) => x.id)).toEqual(['a', 'b']);
    expect(m.get(5)?.map((x) => x.id)).toEqual(['c']);
  });
  it('shows a saved line indented under the row of its move, with jump and delete buttons', () => {
    const html = moveList([p(0), p(1), p(2), p(3)], [v('a', 1, ['Nf3', 'Nc6'])]);
    const rows = html.split('<li');
    expect(rows[2]).toContain('class="mv-var"');
    expect(html).toContain('data-var="a"');
    expect(html).toContain('data-var-del="a"');
    expect(html).toContain('2. Nf3 Nc6');
  });
});
