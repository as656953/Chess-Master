/** Report section: "Where your time went" (Clock Sense). */
import type { ThinkProfile, StripMove } from '../stats/think';
import { gameHref } from '../review/route';
import { esc } from './format';
import { term } from './toc';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const secs = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${Math.round(s)}s`);

/** The two or three sentences at the top of the section. Empty when there's nothing to say. */
export function thinkSummary(p: ThinkProfile): string[] {
  if (p.timedMoves < 50) return [];
  const out = [`You spent ${pct(p.routineShare)} of your thinking time on routine moves (recaptures, forced replies, positions where almost anything works) and ${pct(p.criticalShare)} on critical ones, where only one move held.`];
  if (p.timedCritical) {
    out.push(`${p.fastCritical} of your ${p.timedCritical} critical moments got less than ${p.fast} seconds${p.fastCriticalErrors ? `, and ${p.fastCriticalErrors} of those ended in a mistake or blunder` : ''}.`);
  }
  if (p.errors && p.fastCriticalErrors) out.push(`That’s ${pct(p.fastCriticalErrors / p.errors)} of all your mistakes, from moves played fast when it mattered most.`);
  return out;
}

/** A personal time rule: fast on routine moves, a real think on critical ones. */
export function budgetRule(p: ThinkProfile): string {
  const routine = Math.max(1, Math.round(p.fast / 2));
  const critical = Math.max(p.fast * 2, Math.round((p.medianCritical ?? p.fast) * 1.5));
  return `Routine moves in under ${routine} second${routine === 1 ? '' : 's'}. When a capture, check or threat is on the board, take at least ${critical} seconds and find their best reply first.`;
}

/** The games worth drawing: most fast critical mistakes first, then the most critical moments. */
export function pickStrips(p: ThinkProfile, n = 4): ThinkProfile['games'] {
  const fastErr = (g: ThinkProfile['games'][number]) =>
    g.moves.filter((m) => m.kind === 'critical' && m.secs !== null && m.secs < p.fast && (m.label === 'mistake' || m.label === 'blunder')).length;
  const crit = (g: ThinkProfile['games'][number]) => g.moves.filter((m) => m.kind === 'critical').length;
  return [...p.games]
    .filter((g) => g.moves.some((m) => m.secs !== null))
    .sort((a, b) => fastErr(b) - fastErr(a) || crit(b) - crit(a))
    .slice(0, n);
}

function strip(moves: readonly StripMove[], cap: number): string {
  const W = 8, GAP = 2, H = 70, TOP = 12;
  const width = moves.length * (W + GAP);
  const bars = moves.map((m, i) => {
    const x = i * (W + GAP);
    const s = m.secs ?? 0;
    const h = Math.max(2, (Math.min(s, cap) / cap) * (H - TOP));
    const err = m.label === 'mistake' || m.label === 'blunder';
    const title = `Move ${m.moveNo}: ${m.secs === null ? 'no clock' : secs(s)} · ${m.kind}${err ? ` · ${m.label}` : ''}`;
    return `<g><title>${esc(title)}</title><rect x="${x}" y="${H - h}" width="${W}" height="${h}" rx="1.5" class="k-${m.kind}"/>${err ? `<rect x="${x}" y="${Math.max(0, H - h - 7)}" width="${W}" height="4" rx="1" class="err-dot"/>` : ''}</g>`;
  }).join('');
  return `<svg class="think-strip" viewBox="0 0 ${Math.max(width, 10)} ${H}" preserveAspectRatio="none" role="img" aria-label="Seconds spent on each of your moves">${bars}</svg>`;
}

export function thinkSection(p: ThinkProfile | undefined): string {
  if (!p) return '';
  const summary = thinkSummary(p);
  if (!summary.length) {
    return `<section class="band" id="think"><div class="wrap"><h2 data-toc="Clock Sense">Where your time went</h2>
      <p class="mut">Your reviewed games don’t carry enough clock data to split your thinking time. Daily games have no clock.</p></div></section>`;
  }
  const strips = pickStrips(p);
  const all = strips.flatMap((g) => g.moves.map((m) => m.secs ?? 0)).sort((a, b) => a - b);
  const cap = Math.max(p.fast * 4, all[Math.floor(all.length * 0.95)] ?? 10);
  const figs: [string, string][] = [
    [p.medianCritical !== null ? secs(p.medianCritical) : '–', 'typical think on a critical move'],
    [p.medianRoutine !== null ? secs(p.medianRoutine) : '–', 'typical think on a routine move'],
    [String(p.slowRoutine), `long thinks (${p.fast * 3}s+) on routine moves`],
  ];
  return `<section class="band" id="think"><div class="wrap">
    <h2 data-toc="Clock Sense">Clock Sense: where your time went</h2>
    ${summary.map((s, i) => `<p class="${i === 0 ? 'lead' : ''}">${esc(s)}</p>`).join('')}
    <div class="figs think-figs">${figs.map(([n, l]) => `<div class="fig"><div class="n">${esc(n)}</div><div class="small mut">${esc(l)}</div></div>`).join('')}</div>
    <div class="rule-box"><strong>Your time rule</strong><p>${esc(budgetRule(p))}</p></div>
    <h3>Your games, move by move</h3>
    <p class="small mut legend think-legend"><span><i class="k-critical"></i>${term('Critical', 'A move where only one move kept the position. These deserve your time; routine moves don’t.')}</span><span><i class="k-normal"></i>Normal</span><span><i class="k-routine"></i>Routine</span><span><i class="err-dot"></i>Mistake or blunder</span><span>Bar height = time spent</span></p>
    <div class="strips">${strips.map((g) => `<figure class="strip-fig">${strip(g.moves, cap)}<figcaption class="small"><a href="${esc(gameHref(g.id))}">Step through this game</a> · ${g.moves.length} of your moves</figcaption></figure>`).join('')}</div>
  </div></section>`;
}
