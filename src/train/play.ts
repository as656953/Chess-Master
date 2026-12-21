/** Play a position out against a strength-limited Stockfish until it's converted (or not). */
import type { Color } from '../types';
import { createBrowserEngine } from '../engine/browser';
import { scoreToCp } from '../engine/review';
import { esc } from '../report/format';
import { createBoard } from './board';
import { playoutStatus, probeTablebase, tablebaseVerdict, type ConversionOver, type PlayoutGoal } from './conversion';
import type { TrainCtx } from './view';
import { setFocus, claimView, onLeave, alive, isGone } from './drills';

export interface Playout {
  fen: string;
  color: Color;
  title: string;
  intro: string;
  elo: number;
  goal: PlayoutGoal;
  link?: string;
}

const EVAL_DEPTH = 10;
const ENGINE_MS = 350;
const MAX_MOVES = 60;

/** Resolves true if converted. Uses its own engine worker so analysis settings stay untouched. */
export async function runPlayout(ctx: TrainCtx, p: Playout, onExit: () => void): Promise<boolean | null> {
  const token = claimView(ctx);
  setFocus(ctx, true);
  ctx.root.innerHTML = `<section class="band drill-band"><div class="wrap drill">
    <div class="drill-board"><div id="play-board" class="play-board"></div></div>
    <aside class="drill-side" aria-live="polite">
      <div class="drill-top"><span class="mut small">${esc(p.title)}</span><button type="button" class="ghost small-btn" id="drill-exit">Stop</button></div>
      <p>${esc(p.intro)}</p>
      <p class="small mut">You are ${p.color}. Stockfish plays the other side at about ${p.elo}.</p>
      <p class="status" id="status">Your move.</p>
      <p class="small mut" id="evalline"></p>
      <div id="after"></div>
    </aside></div></section>`;
  const board = createBoard(ctx.root.querySelector('#play-board') as HTMLElement, p.fen, p.color);
  const sparring = createBrowserEngine();
  let stopped = false;
  const close = () => { stopped = true; board.destroy(); sparring.terminate(); };
  onLeave(close);
  ctx.root.querySelector('#drill-exit')?.addEventListener('click', () => { close(); onExit(); });
  const gone = () => stopped || !alive(ctx, token);
  const status = ctx.root.querySelector('#status') as HTMLElement;
  const evalLine = ctx.root.querySelector('#evalline') as HTMLElement;
  const evals: number[] = [];
  let result: 'won' | 'failed' | 'continue' = 'continue';
  const myQueens = () => board.game.board().flat().filter((sq) => sq && sq.type === 'q' && sq.color === p.color[0]).length;
  const startQueens = myQueens();

  try {
    await sparring.setOption('UCI_LimitStrength', true);
    await sparring.setOption('UCI_Elo', p.elo);
    for (let n = 0; n < MAX_MOVES && result === 'continue'; n++) {
      if (gone()) return null;
      status.textContent = 'Your move.';
      await board.awaitMove();
      if (gone()) return null;
      const over = overState(board.game, true);
      if (over) { result = playoutStatus({ goal: p.goal, evals, over }); break; }
      status.textContent = 'Thinking…';
      const e = await ctx.engine().analyse(board.game.fen(), EVAL_DEPTH);
      if (gone()) return null;
      const cp = 0 - scoreToCp(e); // engine speaks for the side to move (opponent)
      evals.push(cp);
      evalLine.textContent = `Evaluation for you: ${cp >= 9000 ? 'mate coming' : (cp / 100).toFixed(1)}`;
      const tb = await probeTablebase(board.game.fen());
      if (gone()) return null;
      const tbv = tb ? tablebaseVerdict(tb, false) : null;
      result = playoutStatus({ goal: p.goal, evals, tb: tbv, promoted: myQueens() > startQueens });
      if (result !== 'continue') break;
      const reply = await sparring.bestMove(board.game.fen(), ENGINE_MS);
      if (gone()) return null;
      if (!reply) break;
      await board.playUci(reply);
      const over2 = overState(board.game, false);
      if (over2) { result = playoutStatus({ goal: p.goal, evals, over: over2 }); break; }
    }
    if (result === 'continue') result = 'failed'; // ran out of moves
  } catch (e) {
    sparring.terminate();
    if (gone() || isGone(e)) return null;
    console.error('Play-out failed', e);
    status.textContent = 'The engine stopped responding. Try again.';
    return null;
  }
  sparring.terminate();
  if (gone()) return null;
  board.disable();
  const won = result === 'won';
  const okText = p.goal === 'mate' ? 'Checkmate. That’s the technique.' : p.goal === 'promote' ? 'Promoted and still winning. Well played.' : 'Converted. That’s the technique.';
  const missText = p.goal === 'convert' ? 'Simplify: trade pieces, keep your king safe, push the passed pawn. Try it again.' : 'Watch for stalemate and keep your king close. Try it again.';
  status.outerHTML = `<div class="verdict ${won ? 'ok' : 'miss'}"><strong>${won ? okText : 'Not this time.'}</strong>
    <span class="small">${won ? 'Do it again in a few days to make sure it sticks.' : missText}</span></div>`;
  (ctx.root.querySelector('#after') as HTMLElement).innerHTML = `
    ${p.link ? `<p class="small"><a href="${esc(p.link)}" target="_blank" rel="noopener">Open the original game</a></p>` : ''}
    <div class="row"><button type="button" id="again">Try again</button><button type="button" class="ghost" id="back">Back to training</button></div>`;
  return await new Promise<boolean | null>((resolve) => {
    ctx.root.querySelector('#again')?.addEventListener('click', () => { board.destroy(); void runPlayout(ctx, p, onExit).then(resolve); });
    // resolve first so the caller records the result before the home screen re-renders
    ctx.root.querySelector('#back')?.addEventListener('click', () => { board.destroy(); resolve(won); onExit(); });
  });
}

function overState(game: { isCheckmate(): boolean; isGameOver(): boolean }, userJustMoved: boolean): ConversionOver | undefined {
  if (game.isCheckmate()) return userJustMoved ? 'userMates' : 'userMated';
  if (game.isGameOver()) return 'draw';
  return undefined;
}

/** Must-know winning endgames, each confirmed as a tablebase win for White to move. */
export const ENDGAMES: { id: string; title: string; fen: string; intro: string; goal: PlayoutGoal }[] = [
  { id: 'kq', goal: 'mate', title: 'Queen mate', fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1', intro: 'Push the king to the edge with the queen a knight’s move away, then bring your king. Watch for stalemate.' },
  { id: 'kr', goal: 'mate', title: 'Rook mate', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', intro: 'Cut the king off with the rook, use opposition with your king, and shrink the box one rank at a time.' },
  { id: 'kp', goal: 'promote', title: 'King and pawn', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', intro: 'Your king on the sixth in front of the pawn wins. Take the opposition and escort the pawn home.' },
  { id: 'lucena', goal: 'promote', title: 'Lucena position', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', intro: 'Build a bridge: check the king away, bring your rook to the fourth rank, and shield your king from checks.' },
];
