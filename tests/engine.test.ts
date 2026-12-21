/** Runs the real Stockfish 19 lite WASM engine (same file the browser loads) under Node. */
import { afterAll, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { UciEngine, type Transport } from '../src/engine/uci';
import { reviewGame } from '../src/engine/review';
import { verifyMoments } from '../src/engine/verify';
import type { Game } from '../src/types';

const require = createRequire(import.meta.url);

function nodeTransport(): Transport {
  const path = require('stockfish').findEngine('lite-single');
  const child = spawn(process.execPath, [path], { stdio: 'pipe' });
  let buf = '';
  const listeners: ((l: string) => void)[] = [];
  child.stdout.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) listeners.forEach((f) => f(line));
    }
  });
  return {
    send: (c) => child.stdin.write(c + '\n'),
    onLine: (f) => listeners.push(f),
    terminate: () => child.kill(),
  };
}

const engine = new UciEngine(nodeTransport());
afterAll(() => engine.terminate());

const game: Game = {
  id: 'q', url: 'u', source: 'chesscom', end: 0, color: 'white', timeClass: 'blitz', control: '180+2',
  rated: true, outcome: 'L', how: 'resigned', rating: 1000, oppRating: 1000, opp: 'x', opening: 'x',
  plies: 6, clocks: [],
  pgn: '[Event "t"]\n\n1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 *',
};

describe('real engine', () => {
  it('evaluates the start position as roughly equal', async () => {
    await engine.init();
    const e = await engine.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 10);
    expect(e.mate).toBeNull();
    expect(Math.abs(e.cp!)).toBeLessThan(80);
    expect(e.pv.length).toBeGreaterThan(0);
  });

  it('labels a queen sacrifice for nothing (3.Qxf7+?? Kxf7) as a blunder', async () => {
    const r = await reviewGame(game, engine, { depth: 10 });
    const qxf7 = r.moves.find((m) => m.san === 'Qxf7+')!;
    expect(qxf7.mover).toBe('user');
    expect(qxf7.label).toBe('blunder');
    expect(qxf7.cpAfter).toBeLessThan(-500);
  });

  it('verify keeps a real blunder and attaches a SAN refutation line', async () => {
    const r = await reviewGame(game, engine, { depth: 10 });
    const qxf7 = r.moves.find((m) => m.san === 'Qxf7+')!;
    const kept = await verifyMoments([{ game, move: qxf7 }], engine, { depth: 14 });
    expect(kept).toHaveLength(1);
    expect(kept[0].refutation[0]).toBe('Kxf7');
  });
});

describe('mistake deck + answer check (real engine)', async () => {
  const { buildMistakeDeck } = await import('../src/train/deck');
  const { checkMove } = await import('../src/train/answer');

  it('builds a tagged card from a real blunder and accepts the right answer only', async () => {
    const r = await reviewGame(game, engine, { depth: 10 });
    const qxf7 = r.moves.find((m) => m.san === 'Qxf7+')!;
    const deck = await buildMistakeDeck(
      [{ game: { id: game.id, url: game.url, color: game.color, end: 0, opening: 'x' }, move: qxf7, punish: false }],
      [], engine,
    );
    expect(deck).toHaveLength(1);
    const card = deck[0];
    expect(card.kind).toBe('mistake');
    expect(card.themes).toContain('hangingPiece');
    expect(card.prompt).toContain('Qxf7+');
    // replaying the blunder is wrong; the engine's move is right
    const wrong = await checkMove(card.fen, 'h5f7', card.solution[0], engine);
    expect(wrong.correct).toBe(false);
    const right = await checkMove(card.fen, card.solution[0], card.solution[0], engine);
    expect(right.correct).toBe(true);
    // a second build keeps the card (and its schedule) instead of duplicating it
    expect(await buildMistakeDeck([{ game: { id: game.id, url: game.url, color: game.color, end: 0, opening: 'x' }, move: qxf7, punish: false }], deck, engine)).toHaveLength(1);
  });
});

describe('play mode (real engine)', () => {
  it('limits strength and returns a legal move', async () => {
    const { Chess } = await import('chess.js');
    await engine.setOption('UCI_LimitStrength', true);
    await engine.setOption('UCI_Elo', 1400);
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const mv = await engine.bestMove(fen, 100);
    expect(mv).toBeTruthy();
    expect(() => new Chess(fen).move({ from: mv!.slice(0, 2), to: mv!.slice(2, 4), promotion: mv![4] })).not.toThrow();
    await engine.setOption('UCI_LimitStrength', false);
  });
});

describe('Clock Sense (real engine)', () => {
  it('analyseMulti returns two lines, best first, and leaves analyse single-line', async () => {
    // Black just played 2...Nc6?? style: here White has one winning move (Qxf7#) and nothing close
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const lines = await engine.analyseMulti(fen, 10, 2);
    expect(lines).toHaveLength(2);
    expect(lines[0].pv[0]).toBe('h5f7');
    expect(lines[0].mate).toBe(1);
    expect(lines[1].mate).toBeNull();
    const single = await engine.analyse(fen, 10);
    expect(single.pv[0]).toBe('h5f7');
  });

  it('reviewGame marks the player’s moves with gap, legal count and time spent', async () => {
    const timed: Game = { ...game, pgn: '[Event "t"]\n\n1. e4 {[%clk 0:03:01]} e5 {[%clk 0:03:00]} 2. Qh5 {[%clk 0:02:55]} Nc6 {[%clk 0:02:58]} 3. Qxf7+ {[%clk 0:02:50]} Kxf7 {[%clk 0:02:59]} *' };
    const r = await reviewGame(timed, engine, { depth: 8 });
    const user = r.moves.filter((m) => m.mover === 'user');
    const opp = r.moves.filter((m) => m.mover === 'opp');
    expect(user.every((m) => m.think && m.think.legal > 1 && m.think.gap !== null)).toBe(true);
    expect(opp.every((m) => m.think === undefined)).toBe(true);
    expect(user.map((m) => m.think!.secs)).toEqual([1, 8, 7]);
  });

  it('think: false skips the extra search', async () => {
    const r = await reviewGame(game, engine, { depth: 8, think: false });
    expect(r.moves.filter((m) => m.mover === 'user').every((m) => m.think!.gap === null)).toBe(true);
  });
});
