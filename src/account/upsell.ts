/**
 * In-context Pro lines: one short, dismissible sentence at the moment the free limit shows, never a wall.
 * Only when accounts are on and the player isn't Pro.
 */
import { ACCOUNTS, currentAccount } from './session';
import { PRO_LIMITS } from './plan';
import { track } from '../observe';

const KEY = 'cc:upsell:deeper';

function hidden(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

/** Under a finished deep review: "Your last 50 games are checked. Pro checks 200, deeper." */
export function deeperReviewLine(checked: number): string {
  if (!ACCOUNTS || currentAccount().pro || hidden() || checked >= PRO_LIMITS.reviewGames) return '';
  return `<section class="band"><div class="wrap upsell" id="upsell-deeper"><p class="small">Your last ${checked} games are checked. Pro checks your last ${PRO_LIMITS.reviewGames}, deeper. <a href="#pricing" data-upsell="deeper">Try it 7 days free</a> <button type="button" class="link" id="upsell-hide">Hide</button></p></div></section>`;
}

export function bindUpsell(root: ParentNode = document): void {
  root.querySelector('[data-upsell="deeper"]')?.addEventListener('click', () => track('upsell_clicked', { from: 'deeper' }));
  root.querySelector('#upsell-hide')?.addEventListener('click', () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* private mode: hides for now only */ }
    root.querySelector('#upsell-deeper')?.closest('section')?.remove();
  });
}
