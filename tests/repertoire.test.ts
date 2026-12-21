import { describe, expect, it } from 'vitest';
import { fenAfter, puzzleTagsFor, judgeDecision } from '../src/openings/repertoire';
import type { Analyzer } from '../src/engine/uci';

describe('repertoire helpers', () => {
  it('replays a SAN path to a FEN and its UCI move', () => {
    const r = fenAfter('e4 c6 d4 d5 e5', 'Bf5')!;
    expect(r.fen.startsWith('rn1qkbnr/pp2pppp/2p5/3pPb2/3P4')).toBe(false); // FEN is before Bf5
    expect(r.fen.split(' ')[1]).toBe('b');
    expect(r.uci).toBe('c8f5');
    expect(fenAfter('e4 e4', 'Nf3')).toBeNull(); // illegal path
  });

  it('maps opening names to Lichess puzzle tags, most specific first', () => {
    expect(puzzleTagsFor('Caro-Kann Defense: Advance Variation, Short Variation')).toEqual([
      'Caro-Kann_Defense_Advance_Variation_Short_Variation', 'Caro-Kann_Defense_Advance_Variation', 'Caro-Kann_Defense',
    ]);
    expect(puzzleTagsFor("King's Pawn Game")).toEqual(['Kings_Pawn_Game']);
  });

  it('calls a usual move dubious when the engine finds clearly better', async () => {
    // fake engine: before = +40 for the mover, after the usual move = opponent +120 (i.e. -120 for us)
    const an: Analyzer = {
      async analyse(fen) {
        return fen.includes(' b ') ? { cp: 40, mate: null, pv: ['c6c5'], depth: 1 } : { cp: 120, mate: null, pv: ['g1f3'], depth: 1 };
      },
    };
    const v = await judgeDecision('e4 c6 d4 d5 e5', 'Bf5', an, 12);
    expect(v).toMatchObject({ sound: false, bestSan: 'c5', bestUci: 'c6c5', usualUci: 'c8f5' });
    const same = await judgeDecision('e4 c6 d4 d5 e5', 'c5', an, 12);
    expect(same?.sound).toBe(true);
  });
});
