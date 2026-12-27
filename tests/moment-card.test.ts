import { describe, expect, it } from 'vitest';
import { boardSvg, spriteInner } from '../src/review/moment-card';

const SPRITE = '<?xml version="1.0"?><!-- license --><svg viewBox="0 0 40 40"><g id="wk"><path d="M0"/></g></svg>';
const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('moment card board', () => {
  it('takes only the symbols out of the sprite', () => {
    expect(spriteInner(SPRITE)).toBe('<g id="wk"><path d="M0"/></g>');
  });

  it('draws 64 squares, every piece, both moves tinted and two arrows', () => {
    const svg = boardSvg(START, 'white', ['e2', 'e4'], ['d2', 'd4'], SPRITE);
    expect(svg.match(/<use /g)).toHaveLength(32);
    expect(svg.match(/rgba\(250,65,45/g)).toHaveLength(2);
    expect(svg.match(/rgba\(60,130,220/g)).toHaveLength(2);
    expect(svg.match(/<line /g)).toHaveLength(2);
    expect(svg).toContain('<defs><g id="wk">');
  });

  it('puts a1 bottom-left for White and top-right for Black', () => {
    const w = boardSvg(START, 'white', ['e2', 'e4'], null, SPRITE);
    const b = boardSvg(START, 'black', ['e2', 'e4'], null, SPRITE);
    expect(w).toContain('<use href="#wr" x="0" y="280"');
    expect(b).toContain('<use href="#wr" x="280" y="0"');
  });
});
