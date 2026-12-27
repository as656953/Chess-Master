/**
 * First-run tour: three short tips on the first report (the #1 habit, the button that fixes it, the Train tab).
 * Shown once per browser; Skip, Esc, finishing it or leaving the report all count as seen.
 */
const KEY = 'cc:tour';

export interface TourStep {
  target: string;
  title: string;
  text: string;
}

export const REPORT_TOUR: readonly TourStep[] = [
  { target: '.poster h1', title: 'Your biggest leak', text: 'The habit costing you the most points, worked out from your own games. The proof sits right under it.' },
  { target: '.poster .cta-row .btn', title: 'One tap to work on it', text: 'This opens a drill made for that habit, with positions from your games. It takes a few minutes.' },
  { target: 'a.tab[href="#train"]', title: 'Come back to Train', text: 'Each day’s plan lives here: mistakes to replay, puzzles and drills. Your progress is saved in this browser.' },
];

export function tourSeen(): boolean {
  try { return localStorage.getItem(KEY) === 'done'; } catch { return true; } // no storage: never nag on every visit
}

function markSeen(): void {
  try { localStorage.setItem(KEY, 'done'); } catch { /* storage unavailable */ }
}

interface Rect { top: number; left: number; width: number; height: number }

/**
 * Where the tip goes (fixed position): below the target if it fits, else above, else pinned to the bottom of the
 * screen; always inside the viewport with a margin.
 */
export function placeTip(target: Rect, tip: { width: number; height: number }, view: { width: number; height: number }, gap = 12, margin = 12): { top: number; left: number } {
  const left = Math.min(Math.max(margin, target.left + target.width / 2 - tip.width / 2), Math.max(margin, view.width - tip.width - margin));
  const below = target.top + target.height + gap;
  if (below + tip.height + margin <= view.height) return { top: below, left };
  const above = target.top - gap - tip.height;
  if (above >= margin) return { top: above, left };
  return { top: Math.max(margin, view.height - tip.height - margin), left };
}

let step = -1;
let tip: HTMLElement | null = null;
let steps: readonly TourStep[] = REPORT_TOUR;

function visibleTarget(sel: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length > 0) ?? null;
}

function position() {
  if (!tip || step < 0) return;
  const el = visibleTarget(steps[step].target);
  document.querySelectorAll('.tour-on').forEach((x) => x.classList.remove('tour-on'));
  if (!el) { tip.style.top = ''; tip.style.left = ''; tip.classList.add('tour-free'); return; }
  tip.classList.remove('tour-free');
  el.classList.add('tour-on');
  const r = el.getBoundingClientRect();
  const p = placeTip(r, { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
  tip.style.top = `${p.top}px`;
  tip.style.left = `${p.left}px`;
}

function render() {
  if (!tip) return;
  const s = steps[step];
  const last = step === steps.length - 1;
  tip.innerHTML = `<p class="tour-n small mut">${step + 1} of ${steps.length}</p>
    <h2 id="tour-h">${s.title}</h2>
    <p>${s.text}</p>
    <div class="tour-actions">
      <button type="button" class="link" data-tour="skip">${last ? 'Close' : 'Skip tour'}</button>
      <button type="button" data-tour="next">${last ? 'Got it' : 'Next'}</button>
    </div>`;
  const el = visibleTarget(s.target);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  position();
  // smooth scrolling moves the target after the first placement
  setTimeout(position, reduce ? 0 : 400);
  (tip.querySelector('[data-tour="next"]') as HTMLElement).focus({ preventScroll: true });
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && tip) { e.stopPropagation(); endTour(); }
}

/** Start the tour once, the first time a report is on screen; a later redraw just re-attaches it. */
export function maybeTour(list: readonly TourStep[] = REPORT_TOUR): void {
  if (tip) { position(); return; }
  if (tourSeen() || !visibleTarget(list[0].target)) return;
  steps = list;
  step = 0;
  tip = document.createElement('div');
  tip.className = 'tour';
  tip.setAttribute('role', 'dialog');
  tip.setAttribute('aria-labelledby', 'tour-h');
  tip.addEventListener('click', (e) => {
    const action = (e.target as HTMLElement).closest<HTMLElement>('[data-tour]')?.dataset.tour;
    if (action === 'skip') endTour();
    else if (action === 'next') {
      if (step >= steps.length - 1) endTour();
      else { step++; render(); }
    }
  });
  document.body.append(tip);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, { passive: true });
  render();
}

/** Close the tour (finished, skipped, or the report left) and remember it was seen. */
export function endTour(): void {
  if (!tip) return;
  markSeen();
  tip.remove();
  tip = null;
  step = -1;
  document.querySelectorAll('.tour-on').forEach((x) => x.classList.remove('tour-on'));
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', position);
  window.removeEventListener('scroll', position);
}
