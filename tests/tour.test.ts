import { describe, expect, it } from 'vitest';
import { placeTip, REPORT_TOUR } from '../src/tour/tour';

const view = { width: 1000, height: 800 };
const tip = { width: 300, height: 150 };

describe('placeTip', () => {
  it('goes under the target, centred on it', () => {
    expect(placeTip({ top: 100, left: 400, width: 200, height: 40 }, tip, view)).toEqual({ top: 152, left: 350 });
  });
  it('goes above when there is no room below', () => {
    expect(placeTip({ top: 600, left: 400, width: 200, height: 100 }, tip, view)).toEqual({ top: 438, left: 350 });
  });
  it('stays inside the screen sideways', () => {
    expect(placeTip({ top: 100, left: 0, width: 40, height: 40 }, tip, view).left).toBe(12);
    expect(placeTip({ top: 100, left: 980, width: 20, height: 40 }, tip, view).left).toBe(688);
  });
  it('pins to the bottom when the target fills the screen (a phone tab bar, a tall element)', () => {
    expect(placeTip({ top: 10, left: 0, width: 1000, height: 780 }, tip, view)).toEqual({ top: 638, left: 350 });
  });
});

describe('the report tour', () => {
  it('has three steps: the habit, the button that fixes it, Train', () => {
    expect(REPORT_TOUR.map((s) => s.target)).toEqual(['.poster h1', '.poster .cta-row .btn', 'a.tab[href="#train"]']);
  });
});
