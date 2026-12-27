import { describe, expect, it } from 'vitest';
import { tocItems } from '../src/report/toc';

describe('tocItems', () => {
  it('keeps existing ids and makes readable ones for the rest', () => {
    expect(tocItems([{ id: 'moments', label: 'Moments' }, { id: null, label: 'Clock Sense' }]))
      .toEqual([{ id: 'moments', label: 'Moments' }, { id: 'sec-clock-sense', label: 'Clock Sense' }]);
  });
  it('never repeats an id', () => {
    const ids = tocItems([{ id: null, label: 'Plan' }, { id: null, label: 'Plan' }]).map((x) => x.id);
    expect(new Set(ids).size).toBe(2);
  });
});
