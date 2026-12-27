/**
 * The player's own arrows and circles, drawn as on chess.com and Lichess:
 * right-drag draws an arrow, right-click circles a square, modifiers pick the color,
 * drawing the same mark again removes it, a plain left click clears them all.
 * On touch screens the same works with one finger while "Draw" mode is on.
 *
 * Kept apart from the engine's own arrows (other CSS classes), so clearing the
 * player's marks never removes the engine's and the reverse.
 */

/** green, red, blue, orange */
export type AnnColor = 'g' | 'r' | 'b' | 'o';
export interface AnnArrow { from: string; to: string; color: AnnColor }
export interface AnnCircle { square: string; color: AnnColor }
export interface Annotations { readonly arrows: readonly AnnArrow[]; readonly circles: readonly AnnCircle[] }

export const EMPTY: Annotations = Object.freeze({ arrows: Object.freeze([]), circles: Object.freeze([]) }) as Annotations;

export interface Modifiers { shift?: boolean; ctrl?: boolean; alt?: boolean; meta?: boolean }

/** Shift (or Ctrl) = red, Alt (or ⌘) = blue, both = orange, none = green. */
export function colorFor(m: Modifiers): AnnColor {
  const red = !!(m.shift || m.ctrl);
  const blue = !!(m.alt || m.meta);
  return red && blue ? 'o' : red ? 'r' : blue ? 'b' : 'g';
}

export function isEmpty(a: Annotations): boolean {
  return a.arrows.length === 0 && a.circles.length === 0;
}

export function toggleArrow(a: Annotations, from: string, to: string, color: AnnColor): Annotations {
  if (from === to) return a;
  const same = a.arrows.find((x) => x.from === from && x.to === to);
  const rest = a.arrows.filter((x) => x !== same);
  if (same?.color === color) return { ...a, arrows: rest };
  return { ...a, arrows: [...rest, { from, to, color }] };
}

export function toggleCircle(a: Annotations, square: string, color: AnnColor): Annotations {
  const same = a.circles.find((x) => x.square === square);
  const rest = a.circles.filter((x) => x !== same);
  if (same?.color === color) return { ...a, circles: rest };
  return { ...a, circles: [...rest, { square, color }] };
}

/* ---------------- drawing on a cm-chessboard ---------------- */

const COLORS: readonly AnnColor[] = ['g', 'r', 'b', 'o'];
/** one type object per color, so cm-chessboard's type matching works by reference and by class */
const ARROW = Object.fromEntries(COLORS.map((c) => [c, { class: `ann-arrow ann-${c}` }])) as Record<AnnColor, { class: string }>;
const CIRCLE = Object.fromEntries(COLORS.map((c) => [c, { class: `ann-circle ann-${c}`, slice: 'markerCircle' }])) as Record<AnnColor, { class: string; slice: string }>;
const PREVIEW = { class: 'ann-arrow ann-preview' };

/** The slice of cm-chessboard's API the annotator needs (Arrows + Markers extensions). */
export interface DrawTarget {
  addArrow(type: unknown, from: string, to: string): void;
  removeArrows(type?: unknown): void;
  addMarker(type: unknown, square: string): void;
  removeMarkers(type?: unknown): void;
}

export interface Annotator {
  get(): Annotations;
  set(a: Annotations): void;
  clear(): void;
  /** touch screens: one finger draws instead of moving pieces */
  setDrawMode(on: boolean): void;
  readonly drawMode: boolean;
  destroy(): void;
}

function squareAt(x: number, y: number, root: HTMLElement): string | null {
  const hit = document.elementFromPoint(x, y);
  if (!hit || !root.contains(hit)) return null;
  return hit.closest('[data-square]')?.getAttribute('data-square') ?? null;
}

/**
 * Wire mouse and touch drawing on `el` (the board's container).
 * `onChange` hears every change the player makes, so a viewer can keep marks per move.
 */
export function attachAnnotator(el: HTMLElement, target: () => DrawTarget | null, onChange?: (a: Annotations) => void): Annotator {
  let state: Annotations = EMPTY;
  let drawMode = false;
  let drag: { from: string; color: AnnColor; pointer: number } | null = null;

  const render = () => {
    const t = target();
    if (!t) return;
    for (const c of COLORS) {
      t.removeArrows(ARROW[c]);
      t.removeMarkers(CIRCLE[c]);
    }
    for (const a of state.arrows) t.addArrow(ARROW[a.color], a.from, a.to);
    for (const c of state.circles) t.addMarker(CIRCLE[c.color], c.square);
  };
  const preview = (to: string | null) => {
    const t = target();
    if (!t) return;
    t.removeArrows(PREVIEW);
    if (drag && to && to !== drag.from) t.addArrow(PREVIEW, drag.from, to);
  };
  const commit = (next: Annotations) => {
    if (next === state) return;
    state = next;
    render();
    onChange?.(state);
  };

  const isDrawPointer = (e: PointerEvent) => (e.pointerType === 'mouse' ? e.button === 2 : drawMode);

  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 0 && !isEmpty(state)) {
      // a plain left click clears the player's marks; the click still reaches the board
      commit(EMPTY);
      return;
    }
    if (!isDrawPointer(e)) return;
    const from = squareAt(e.clientX, e.clientY, el);
    if (!from) return;
    // keep the board's own drag-to-move from starting
    e.preventDefault();
    e.stopPropagation();
    drag = { from, color: colorFor({ shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey }), pointer: e.pointerId };
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    e.preventDefault();
    preview(squareAt(e.clientX, e.clientY, el));
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const d = drag;
    drag = null;
    preview(null);
    const to = squareAt(e.clientX, e.clientY, el) ?? d.from;
    commit(to === d.from ? toggleCircle(state, d.from, d.color) : toggleArrow(state, d.from, to, d.color));
  };
  const cancel = () => { drag = null; preview(null); };
  const noMenu = (e: Event) => e.preventDefault();
  /** cm-chessboard listens to mouse and touch events on its own; stop them before they reach it while drawing */
  const block = (e: Event) => {
    const touchDraw = drawMode && e.type.startsWith('touch');
    const rightMouse = e.type === 'mousedown' && (e as MouseEvent).button === 2;
    if (touchDraw || rightMouse) e.stopPropagation();
    if (touchDraw && e.cancelable) e.preventDefault();
  };

  el.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  el.addEventListener('contextmenu', noMenu);
  for (const t of ['mousedown', 'touchstart', 'touchmove']) el.addEventListener(t, block, { capture: true, passive: false });

  return {
    get: () => state,
    set(a) { state = a; render(); },
    clear() { if (!isEmpty(state)) { state = EMPTY; render(); } },
    setDrawMode(on) {
      drawMode = on;
      el.classList.toggle('draw-mode', on);
    },
    get drawMode() { return drawMode; },
    destroy() {
      el.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      el.removeEventListener('contextmenu', noMenu);
      for (const t of ['mousedown', 'touchstart', 'touchmove']) el.removeEventListener(t, block, true);
    },
  };
}
