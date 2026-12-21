/** Regression tests for issues found in code review. */
import { describe, expect, it } from 'vitest';
import { UciEngine, type Transport } from '../src/engine/uci';
import { loadTrain } from '../src/train/state';

/** A transport that answers the UCI handshake but never answers searches (a hung worker). */
function silentAfterHandshake(): Transport {
  const listeners: ((l: string) => void)[] = [];
  return {
    send: (c) => {
      if (c === 'uci') setTimeout(() => listeners.forEach((f) => f('uciok')));
      if (c === 'isready') setTimeout(() => listeners.forEach((f) => f('readyok')));
    },
    onLine: (f) => listeners.push(f),
    terminate: () => undefined,
  };
}

describe('engine never hangs forever', () => {
  it('terminate() rejects a pending search (was: deck build stuck after "Another player")', async () => {
    const e = new UciEngine(silentAfterHandshake());
    const p = e.analyse('8/8/8/8/8/8/8/K6k w - - 0 1', 10);
    await new Promise((r) => setTimeout(r, 20));
    e.terminate();
    await expect(p).rejects.toThrow('Engine stopped');
    await expect(e.analyse('8/8/8/8/8/8/8/K6k w - - 0 1', 10)).rejects.toThrow('Engine stopped');
  });

  it('a search that never answers times out (was: worker crash left calls pending)', async () => {
    const old = UciEngine.TIMEOUT_MS;
    UciEngine.TIMEOUT_MS = 50;
    try {
      const e = new UciEngine(silentAfterHandshake());
      await expect(e.analyse('8/8/8/8/8/8/8/K6k w - - 0 1', 10)).rejects.toThrow('Engine timed out');
    } finally {
      UciEngine.TIMEOUT_MS = old;
    }
  });
});

describe('one live training state per player', () => {
  it('every screen gets the same object, so no save can write back a stale copy', async () => {
    const a = await loadTrain('chesscom', 'Someone', 1200);
    const b = await loadTrain('chesscom', 'someone', 1500);
    expect(a).toBe(b);
    a.playouts['eg:kq'] = { tries: 1, won: 1 };
    expect(b.playouts['eg:kq'].won).toBe(1);
  });
});
