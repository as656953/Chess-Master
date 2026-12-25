import { describe, expect, it } from 'vitest';
import { moveList, timesChart, type ListPly } from '../src/review/movelist';
import { bookDepth } from '../src/openings/book';

const p = (ply: number, over: Partial<ListPly> = {}): ListPly =>
  ({ ply, san: `m${ply}`, grade: null, book: false, forced: false, time: { secs: null, kind: null }, ...over });

describe('moveList', () => {
  it('shows Book and Forced quietly, and a loud grade over either', () => {
    const html = moveList([p(0, { book: true, grade: 'best' }), p(1, { forced: true }), p(2, { book: true, grade: 'blunder' })]);
    expect(html.match(/Book move<\/span>/g)).toHaveLength(1);
    expect(html).toContain('Forced: the only legal move');
    expect(html).toContain('g-blunder');
  });

  it('shows time spent with a bar scaled to the longest think, and marks critical moves', () => {
    const html = moveList([p(0, { time: { secs: 40, kind: 'critical' } }), p(1, { time: { secs: 10, kind: null } })]);
    expect(html).toContain('<span class="mv-s">40s</span><i class="k-critical" style="width:100%">');
    expect(html).toContain('<span class="mv-s">10s</span><i class="k-opp" style="width:25%">');
    expect(html.match(/class="mv-crit"/g)).toHaveLength(1);
  });

  it('numbers the moves in pairs', () => {
    expect(moveList([p(0), p(1), p(2)]).match(/<li>/g)).toHaveLength(2);
  });
});

describe('timesChart', () => {
  it('draws a bar per timed move, White up and Black down', () => {
    const svg = timesChart([p(0, { time: { secs: 16, kind: 'routine' } }), p(1, { time: { secs: 4, kind: null } })]);
    expect(svg.match(/<rect x=/g)).toHaveLength(2);
    expect(svg).toContain('class="k-routine"><title>1. m0: 16s</title>');
    expect(svg).toContain('<title>1… m1: 4s</title>');
  });

  it('is empty without clock data', () => {
    expect(timesChart([p(0), p(1)])).toBe('');
  });
});

describe('bookDepth', () => {
  const book = { e4: ['B00', "King's Pawn"], 'e4 c5': ['B20', 'Sicilian Defense'], 'e4 c5 Nf3 d6 d4': ['B53', 'Sicilian: Open'] } as Record<string, [string, string]>;
  it('counts moves up to the deepest named position the game passes through', () => {
    expect(bookDepth(book, ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Qxd4'])).toBe(5);
    expect(bookDepth(book, ['e4', 'c5', 'Nc3'])).toBe(2);
    expect(bookDepth(book, ['d4'])).toBe(0);
  });
});
