/**
 * "Explain more" in the game viewer: a short coach's explanation written by Claude from our own engine line and
 * board facts (Pro; 3 a week free). Shown only when accounts are on.
 */
import { ACCOUNTS, callFunction, currentAccount } from '../account/session';
import { esc } from '../report/format';
import { track } from '../observe';
import { meterFor, parseExplainInput, type ExplainInput } from '../../supabase/functions/_shared/explain';

export interface ExplainReply { text: string; left: number; max: number; pro: boolean }

/** Plain sentences from the coach panel's idea lines, cleaned to what the server accepts. */
export function factsFrom(html: string): string[] {
  if (!html) return [];
  const div = document.createElement('div');
  div.innerHTML = html;
  return [...div.querySelectorAll('p, li')]
    .map((n) => (n.textContent ?? '').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 0 && t.length <= 240)
    .slice(0, 6);
}

/** The request, or null when something in it wouldn't pass the server's checks (the button then stays hidden). */
export function explainInput(i: ExplainInput): ExplainInput | null {
  const facts = i.facts.filter((f) => parseExplainInput({ ...i, facts: [f] }) !== null);
  return parseExplainInput({ ...i, facts });
}

export const canExplainMore = (): boolean => ACCOUNTS;

const LEFT_KEY = 'cc:xm-left';
const WEEK = 7 * 86_400_000;

/** The last count the server sent, for a week: "2 left" on the button before you spend one. */
export function knownLeft(raw: string | null, now = Date.now()): { left: number; max: number } | null {
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (!o || typeof o.left !== 'number' || typeof o.max !== 'number' || typeof o.at !== 'number' || now - o.at > WEEK || o.left < 0) return null;
    return { left: o.left, max: o.max };
  } catch {
    return null;
  }
}

function rememberLeft(left: number, max: number): void {
  try { localStorage.setItem(LEFT_KEY, JSON.stringify({ left, max, at: Date.now() })); } catch { /* fine */ }
}

export function explainMoreButton(): string {
  if (!ACCOUNTS) return '';
  let k: { left: number; max: number } | null = null;
  try { k = currentAccount().pro ? null : knownLeft(localStorage.getItem(LEFT_KEY)); } catch { k = null; }
  return `<button type="button" class="ghost" id="vw-xmore">Explain more${k ? ` <span class="mut">· ${k.left} of ${k.max} free left</span>` : ''}</button>`;
}

/** Ask for the explanation and show it under the move; every outcome ends in a plain sentence and a next step. */
export async function runExplainMore(panel: HTMLElement, input: ExplainInput): Promise<void> {
  panel.querySelector('.xm')?.remove();
  const box = document.createElement('div');
  box.className = 'xm';
  box.setAttribute('aria-live', 'polite');
  panel.append(box);
  if (!currentAccount().user) {
    box.innerHTML = '<p class="small">Sign in to get 3 free coach explanations a week.</p><p><a class="btn ghost" href="#account">Sign in</a></p>';
    return;
  }
  box.innerHTML = '<p class="small mut">Writing an explanation from the engine’s line…</p><p class="small mut">Only this position and the engine’s line are sent, never your username or games.</p>';
  try {
    const r = await callFunction<ExplainReply>('explain-more', { ...input });
    track('explain_more', { pro: r.pro });
    if (!r.pro) rememberLeft(r.left, r.max);
    box.innerHTML = `<p class="xm-h small mut">Coach’s explanation · written by AI from the engine line above</p>
      ${r.text.split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('')}
      ${r.pro ? '' : `<p class="small mut">${r.left} of ${r.max} free explanations left this week. <a href="#pricing" data-upsell="explain">Unlimited with Pro · 7 days free</a></p>`}`;
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Something went wrong. Please try again.';
    const limit = /free explanations used/.test(msg);
    if (limit) { track('explain_limit'); rememberLeft(0, meterFor(false).max); }
    box.innerHTML = `<p class="small">${esc(msg)}</p>${limit ? '<p><a class="btn" href="#pricing" data-upsell="explain">Get unlimited explanations with Pro · 7 days free</a></p>' : ''}`;
  }
  box.querySelectorAll('[data-upsell]').forEach((a) => a.addEventListener('click', () => track('upsell_clicked', { from: 'explain' })));
}
