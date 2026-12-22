/** Interactive board: cm-chessboard (MIT) for drawing/input, chess.js for legality. */
import { Chess, type Square } from 'chess.js';
import { Chessboard, COLOR, INPUT_EVENT_TYPE, BORDER_TYPE } from 'cm-chessboard/src/Chessboard.js';
import { Markers, MARKER_TYPE } from 'cm-chessboard/src/extensions/markers/Markers.js';
import { Arrows, ARROW_TYPE } from 'cm-chessboard/src/extensions/arrows/Arrows.js';
import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from 'cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js';
import type { Color } from '../types';
import { boardPrefs, pieceSprite } from '../review/settings';
import { play, cueFor } from './sound';
import 'cm-chessboard/assets/chessboard.css';
import 'cm-chessboard/assets/extensions/markers/markers.css';
import 'cm-chessboard/assets/extensions/arrows/arrows.css';
import 'cm-chessboard/assets/extensions/promotion-dialog/promotion-dialog.css';

const ASSETS = `${import.meta.env.BASE_URL}cm/`;
/** Yellow squares on the last move played, like most chess sites. */
const LAST_MOVE = { class: 'marker-lastmove', slice: 'markerSquare' };

export interface PlayBoard {
  /** current position (chess.js) */
  game: Chess;
  setFen(fen: string, animate?: boolean): Promise<void>;
  /** let the player move; resolves with the move in UCI */
  awaitMove(): Promise<string>;
  /** play a move for the other side, animated */
  playUci(uci: string): Promise<void>;
  arrow(from: string, to: string, kind: 'good' | 'bad'): void;
  mark(square: string, kind: 'good' | 'bad'): void;
  clearMarks(): void;
  /** yellow last-move squares, like most chess sites */
  highlight(from: string, to: string): void;
  /** turn the board around */
  flip(): Promise<void>;
  disable(): void;
  destroy(): void;
  readonly gone: boolean;
}

export function createBoard(el: HTMLElement, fen: string, orientation: Color): PlayBoard {
  const game = new Chess(fen);
  const board = new Chessboard(el, {
    position: fen,
    orientation: orientation === 'white' ? COLOR.white : COLOR.black,
    assetsUrl: ASSETS,
    style: { borderType: BORDER_TYPE.thin, pieces: { file: pieceSprite() }, showCoordinates: boardPrefs().coords, animationDuration: 200 },
    extensions: [{ class: Markers, props: { autoMarkers: MARKER_TYPE.square } }, { class: Arrows }, { class: PromotionDialog }],
  });
  const color = orientation === 'white' ? COLOR.white : COLOR.black;
  let pending: { resolve: (uci: string) => void; reject: (e: Error) => void } | null = null;
  let destroyed = false;

  const handler = (event: any) => {
    if (event.type === INPUT_EVENT_TYPE.movingOverSquare) return;
    if (event.type !== INPUT_EVENT_TYPE.moveInputFinished) event.chessboard.removeLegalMovesMarkers?.();
    if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
      const moves = game.moves({ square: event.squareFrom as Square, verbose: true });
      event.chessboard.addLegalMovesMarkers?.(moves);
      return moves.length > 0;
    }
    if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
      const from = event.squareFrom as Square, to = event.squareTo as Square;
      const legal = game.moves({ square: from, verbose: true });
      const promo = legal.find((m) => m.to === to && m.promotion);
      if (promo) {
        board.showPromotionDialog(to, color, (r: any) => {
          if (r.type === PROMOTION_DIALOG_RESULT_TYPE.pieceSelected) {
            finish(`${from}${to}${String(r.piece).charAt(1)}`);
          } else {
            void board.setPosition(game.fen(), true);
            board.enableMoveInput(handler, color);
          }
        });
        return true;
      }
      if (!legal.some((m) => m.to === to)) return false;
      board.state.moveInputProcess.then(() => finish(`${from}${to}`));
      return true;
    }
    return undefined;
  };

  const lastMove = (from: string, to: string) => {
    if (destroyed) return;
    board.removeMarkers(LAST_MOVE);
    board.addMarker(LAST_MOVE, from);
    board.addMarker(LAST_MOVE, to);
  };

  const finish = (uci: string) => {
    if (destroyed) return;
    const m = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    play(cueFor(m));
    lastMove(m.from, m.to);
    board.disableMoveInput();
    void board.setPosition(game.fen(), true);
    const p = pending;
    pending = null;
    p?.resolve(uci);
  };

  return {
    game,
    async setFen(f, animate = false) {
      game.load(f);
      if (destroyed) return;
      board.removeMarkers(LAST_MOVE);
      await board.setPosition(f, animate);
    },
    awaitMove() {
      if (destroyed) return Promise.reject(new BoardGone());
      return new Promise<string>((resolve, reject) => {
        pending = { resolve, reject };
        board.enableMoveInput(handler, color);
      });
    },
    async playUci(uci) {
      const m = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (destroyed) return;
      play(cueFor(m));
      lastMove(m.from, m.to);
      await board.setPosition(game.fen(), true);
    },
    arrow(from, to, kind) {
      if (!destroyed) board.addArrow(kind === 'good' ? ARROW_TYPE.success : ARROW_TYPE.danger, from, to);
    },
    mark(square, kind) {
      if (!destroyed) board.addMarker(kind === 'good' ? MARKER_TYPE.framePrimary : MARKER_TYPE.frameDanger, square);
    },
    /** Remove arrows and hint frames; the last-move highlight stays. */
    clearMarks() {
      if (destroyed) return;
      board.removeArrows();
      board.removeMarkers(MARKER_TYPE.framePrimary);
      board.removeMarkers(MARKER_TYPE.frameDanger);
    },
    highlight(from, to) {
      lastMove(from, to);
    },
    async flip() {
      if (destroyed) return;
      await board.setOrientation(board.getOrientation() === COLOR.white ? COLOR.black : COLOR.white);
    },
    disable() {
      pending = null;
      if (!destroyed) board.disableMoveInput();
    },
    /** Safe to call more than once; a pending move wait rejects with BoardGone. */
    destroy() {
      if (destroyed) return;
      destroyed = true;
      const p = pending;
      pending = null;
      p?.reject(new BoardGone());
      board.destroy();
    },
    get gone() {
      return destroyed;
    },
  };
}

/** The board was destroyed (the player left the screen) while something waited on it. */
export class BoardGone extends Error {
  constructor() {
    super('Board closed');
    this.name = 'BoardGone';
  }
}
