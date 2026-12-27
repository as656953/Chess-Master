/** Interactive board: cm-chessboard (MIT) for drawing/input, chess.js for legality. */
import { Chess, type Square } from 'chess.js';
import { Chessboard, COLOR, INPUT_EVENT_TYPE, BORDER_TYPE } from 'cm-chessboard/src/Chessboard.js';
import { Markers, MARKER_TYPE } from 'cm-chessboard/src/extensions/markers/Markers.js';
import { Arrows, ARROW_TYPE } from 'cm-chessboard/src/extensions/arrows/Arrows.js';
import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from 'cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js';
import { Accessibility } from 'cm-chessboard/src/extensions/accessibility/Accessibility.js';
import type { Color } from '../types';
import { boardPrefs, pieceSprite } from '../review/settings';
import { play, cueFor, buzz } from './sound';
import { attachAnnotator, type Annotator, type Annotations } from './annotate';
import 'cm-chessboard/assets/chessboard.css';
import 'cm-chessboard/assets/extensions/markers/markers.css';
import 'cm-chessboard/assets/extensions/arrows/arrows.css';
import 'cm-chessboard/assets/extensions/promotion-dialog/promotion-dialog.css';

const ASSETS = `${import.meta.env.BASE_URL}cm/`;
/** Yellow squares on the last move played, like most chess sites. */
const LAST_MOVE = { class: 'marker-lastmove', slice: 'markerSquare' };
/** Red square under a king in check. */
const CHECK = { class: 'marker-check', slice: 'markerSquare' };
/** A quick green / red wash on the square an answer landed on. */
const FLASH_OK = { class: 'marker-flash-ok', slice: 'markerSquare' };
const FLASH_BAD = { class: 'marker-flash-bad', slice: 'markerSquare' };
const BADGE_ICON = {
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>',
};

export interface PlayBoard {
  /** current position (chess.js) */
  game: Chess;
  setFen(fen: string, animate?: boolean): Promise<void>;
  /** let the player move; resolves with the move in UCI. `free`: either side may move (analysis) */
  awaitMove(opts?: { free?: boolean }): Promise<string>;
  /** play a move for the other side, animated */
  playUci(uci: string): Promise<void>;
  arrow(from: string, to: string, kind: 'good' | 'bad'): void;
  mark(square: string, kind: 'good' | 'bad'): void;
  clearMarks(): void;
  /** yellow last-move squares, like most chess sites */
  highlight(from: string, to: string): void;
  /** turn the board around */
  flip(): Promise<void>;
  /** verdict on a square: ✓ / ✗ badge, a flash, and a buzz on phones */
  feedback(square: string, ok: boolean): void;
  disable(): void;
  destroy(): void;
  readonly gone: boolean;
  /** the player's own arrows and circles (right-click, or Draw mode on touch) */
  readonly annotations: Annotator;
}

export interface BoardOptions {
  /** keep the player's marks when a move is played (the viewer keeps them per move itself); training boards clear them */
  keepAnnotations?: boolean;
  /** hears every change the player makes to their marks */
  onAnnotate?: (a: Annotations) => void;
}

export function createBoard(el: HTMLElement, fen: string, orientation: Color, opts: BoardOptions = {}): PlayBoard {
  const game = new Chess(fen);
  const board = new Chessboard(el, {
    position: fen,
    orientation: orientation === 'white' ? COLOR.white : COLOR.black,
    assetsUrl: ASSETS,
    style: { borderType: BORDER_TYPE.thin, pieces: { file: pieceSprite() }, showCoordinates: boardPrefs().coords, animationDuration: 200 },
    extensions: [
      { class: Markers, props: { autoMarkers: MARKER_TYPE.square } }, { class: Arrows }, { class: PromotionDialog },
      // screen readers: the position as a table, and a from/to form to make a move without a mouse
      { class: Accessibility, props: { language: 'en', brailleNotationInAlt: true, movePieceForm: true, boardAsTable: true, piecesAsList: false, visuallyHidden: true } },
    ],
  });
  const own = orientation === 'white' ? COLOR.white : COLOR.black;
  /** the side whose pieces can be moved right now: the player's, or in free mode the side to move */
  let color = own;
  let pending: { resolve: (uci: string) => void; reject: (e: Error) => void } | null = null;
  let destroyed = false;
  const annotations = attachAnnotator(el, () => (destroyed ? null : board), opts.onAnnotate);
  /** a move on a training board clears the player's marks, so they never hide a hint */
  const moved = () => { if (!opts.keepAnnotations) annotations.clear(); };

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
      if (!legal.some((m) => m.to === to)) {
        if (from !== to) play('illegal');
        return false;
      }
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

  const markCheck = () => {
    if (destroyed) return;
    board.removeMarkers(CHECK);
    if (!game.inCheck()) return;
    const turn = game.turn();
    for (const row of game.board()) for (const p of row) if (p?.type === 'k' && p.color === turn) board.addMarker(CHECK, p.square);
  };

  const clearBadges = () => el.querySelectorAll('.sq-badge').forEach((b) => b.remove());

  /** Put a badge on a square's top-right corner, measured from the rendered board so orientation is free. */
  const badge = (square: string, ok: boolean) => {
    const sq = el.querySelector(`[data-square="${square}"]`) as SVGGraphicsElement | null;
    if (!sq) return;
    const r = sq.getBoundingClientRect(), box = el.getBoundingClientRect();
    const b = document.createElement('span');
    b.className = `sq-badge ${ok ? 'ok' : 'bad'}`;
    b.innerHTML = BADGE_ICON[ok ? 'ok' : 'bad'];
    const size = Math.max(18, Math.round(r.width * 0.42));
    b.style.cssText = `width:${size}px;height:${size}px;left:${r.right - box.left - size * 0.7}px;top:${r.top - box.top - size * 0.3}px`;
    el.append(b);
  };

  const finish = (uci: string) => {
    if (destroyed) return;
    const m = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    play(cueFor(m, true));
    moved();
    lastMove(m.from, m.to);
    board.disableMoveInput();
    void board.setPosition(game.fen(), true).then(markCheck);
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
      markCheck();
    },
    awaitMove(opts) {
      if (destroyed) return Promise.reject(new BoardGone());
      color = opts?.free ? (game.turn() === 'w' ? COLOR.white : COLOR.black) : own;
      return new Promise<string>((resolve, reject) => {
        pending = { resolve, reject };
        board.enableMoveInput(handler, color);
      });
    },
    async playUci(uci) {
      const m = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (destroyed) return;
      play(cueFor(m, false));
      moved();
      lastMove(m.from, m.to);
      await board.setPosition(game.fen(), true);
      markCheck();
    },
    arrow(from, to, kind) {
      if (!destroyed) board.addArrow(kind === 'good' ? ARROW_TYPE.success : ARROW_TYPE.danger, from, to);
    },
    mark(square, kind) {
      if (!destroyed) board.addMarker(kind === 'good' ? MARKER_TYPE.framePrimary : MARKER_TYPE.frameDanger, square);
    },
    /** Remove the engine's arrows and hint frames; the last-move highlight and the player's own marks stay. */
    clearMarks() {
      if (destroyed) return;
      board.removeArrows(ARROW_TYPE.success);
      board.removeArrows(ARROW_TYPE.danger);
      board.removeMarkers(MARKER_TYPE.framePrimary);
      board.removeMarkers(MARKER_TYPE.frameDanger);
      board.removeMarkers(FLASH_OK);
      board.removeMarkers(FLASH_BAD);
      clearBadges();
    },
    feedback(square, ok) {
      if (destroyed) return;
      board.removeMarkers(FLASH_OK);
      board.removeMarkers(FLASH_BAD);
      board.addMarker(ok ? FLASH_OK : FLASH_BAD, square);
      clearBadges();
      badge(square, ok);
      buzz(ok);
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
      clearBadges();
      annotations.destroy();
      board.destroy();
    },
    get gone() {
      return destroyed;
    },
    annotations,
  };
}

/** The board was destroyed (the player left the screen) while something waited on it. */
export class BoardGone extends Error {
  constructor() {
    super('Board closed');
    this.name = 'BoardGone';
  }
}
