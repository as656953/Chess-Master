import { describe, expect, it } from 'vitest';
import { addMove, cutTo, evalText, liveLines, sideLineStart } from '../src/review/analysis';
import { UciEngine, type Transport } from '../src/engine/uci';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('side line: your own moves off the game', () => {
  it('adds legal moves from the current point, as SAN, with the position after each', () => {
    let s = sideLineStart(START);
    s = addMove(s, 'e2e4')!;
    s = addMove(s, 'e7e5')!;
    expect(s.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(s.cursor).toBe(1);
    expect(s.moves[1].fen.split(' ')[1]).toBe('w');
  });

  it('refuses an illegal move', () => {
    expect(addMove(sideLineStart(START), 'e2e5')).toBeNull();
  });

  it('going back and playing something else replaces the rest of the line', () => {
    let s = addMove(addMove(addMove(sideLineStart(START), 'e2e4')!, 'e7e5')!, 'g1f3')!;
    s = cutTo(s, 0); // back to after 1.e4
    expect(s.cursor).toBe(0);
    s = addMove(s, 'c7c5')!;
    expect(s.moves.map((m) => m.san)).toEqual(['e4', 'c5']);
    expect(cutTo(s, -1).cursor).toBe(-1); // the starting position
  });
});

describe('liveLines: the engine’s top lines, readable', () => {
  it('turns UCI lines into SAN (first five moves) with the eval from White’s side', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const lines = liveLines(afterE4, [
      { cp: -30, mate: null, pv: ['c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4'], depth: 16 },
      { cp: -45, mate: null, pv: ['e7e5'], depth: 16 },
    ]);
    expect(lines[0]).toMatchObject({ white: 30, text: '+0.3', sans: ['c5', 'Nf3', 'd6', 'd4', 'cxd4'], first: 'c7c5', depth: 16 });
    expect(lines[1].text).toBe('+0.5');
  });

  it('shows mates as M and keeps lines it can read', () => {
    const lines = liveLines(START, [{ cp: null, mate: 3, pv: ['e2e4'], depth: 20 }, { cp: 10, mate: null, pv: ['zzzz'], depth: 20 }]);
    expect(lines.map((l) => l.text)).toEqual(['M3']);
  });

  it('evalText', () => {
    expect(evalText(0)).toBe('0.0');
    expect(evalText(-125)).toBe('−1.3');
    expect(evalText(9997)).toBe('M3');
    expect(evalText(-9998)).toBe('−M2');
  });
});

describe('UciEngine.stop', () => {
  it('ends a running search early; it resolves with what it found so far', async () => {
    const listeners: ((l: string) => void)[] = [];
    const emit = (l: string) => setTimeout(() => listeners.forEach((f) => f(l)));
    const t: Transport = {
      send: (c) => {
        if (c === 'uci') emit('uciok');
        if (c === 'isready') emit('readyok');
        if (c.startsWith('go')) emit('info depth 9 multipv 1 score cp 25 pv e2e4 e7e5');
        if (c === 'stop') emit('bestmove e2e4');
      },
      onLine: (f) => listeners.push(f),
      terminate: () => undefined,
    };
    const e = new UciEngine(t);
    const p = e.analyseMulti(START, 30, 3);
    await new Promise((r) => setTimeout(r, 20));
    e.stop();
    const lines = await p;
    expect(lines[0]).toMatchObject({ cp: 25, depth: 9, pv: ['e2e4', 'e7e5'] });
  });
});
