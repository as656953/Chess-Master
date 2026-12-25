/** #wrapped: the year in chess as swipeable cards (scroll-snap), each one shareable as an image. */
import type { Game, Source } from '../types';
import { buildWrapped, wrappedCards, MIN_WRAPPED_GAMES, type WrappedCard } from './stats';
import { drawWrappedCard } from './image';
import { shareImage, shareUrl } from '../report/share';
import { esc, plural } from '../report/format';

const SITE: Record<Source, string> = { chesscom: 'chess.com', lichess: 'Lichess' };

export interface WrappedCtx {
  site: Source;
  name: string;
  games: readonly Game[];
  year: number;
  root: HTMLElement;
  toast: (msg: string) => void;
}

let stopKeys: (() => void) | null = null;

/** Remove the page's keyboard listener; call before drawing any other screen. */
export function leaveWrapped(): void {
  stopKeys?.();
  stopKeys = null;
}

/** Short figures ("12", "+121") get the full size; month names a step down; opening names the smallest. */
const sizeClass = (big: string) => (big.length > 9 ? ' long' : big.length > 5 ? ' mid' : '');

function cardHtml(c: WrappedCard, i: number, n: number): string {
  const actions = c.id === 'next'
    ? '<div class="row wc-actions"><a class="btn" href="#report">See your report</a><a class="link" href="#train">Start training</a></div>'
    : '';
  return `<article class="wcard tone-${c.tone}" data-card="${c.id}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${n}">
    <p class="wc-eye">${esc(c.eyebrow)}</p>
    <p class="wc-big${sizeClass(c.big)}">${esc(c.big)}</p>
    <p class="wc-line">${esc(c.line)}</p>
    ${c.sub ? `<p class="wc-sub">${esc(c.sub)}</p>` : ''}
    ${actions}
  </article>`;
}

function emptyHtml(ctx: WrappedCtx): string {
  const n = ctx.games.filter((g) => new Date(g.end).getFullYear() === ctx.year).length;
  return `<section class="band wrapped-empty"><div class="wrap narrow">
    <h1>Your ${ctx.year} in chess</h1>
    <p class="lead">A year in review needs at least ${plural(MIN_WRAPPED_GAMES, 'game')} finished in ${ctx.year}. ${esc(ctx.name)} has ${plural(n, 'game')} that year.</p>
    <div class="row"><a class="btn" href="#report">See the report</a></div>
  </div></section>`;
}

/** The report's notice that the year in review is ready (no green: the poster below owns the primary action). */
export function wrappedBanner(year: number): string {
  return `<aside class="band wr-band" aria-label="Your ${year} in chess"><div class="wrap wr-banner">
    <p><strong>Your ${year} in chess is ready.</strong> <span class="mut">Your rating arc, best month and biggest upset, as cards you can share.</span></p>
    <a class="link wr-go" href="#wrapped">See your year →</a>
  </div></aside>`;
}

export function renderWrapped(ctx: WrappedCtx): void {
  leaveWrapped();
  const data = buildWrapped(ctx.games, ctx.year);
  if (!data) { ctx.root.innerHTML = emptyHtml(ctx); return; }
  const cards = wrappedCards(data);
  ctx.root.innerHTML = `<section class="band wrapped"><div class="wrap wr">
    <h1 class="sr">Your ${data.year} in chess</h1>
    <div class="wr-track" id="wr-track" tabindex="0" aria-roledescription="carousel" aria-label="Your ${data.year} in chess, ${cards.length} cards">
      ${cards.map((c, i) => cardHtml(c, i, cards.length)).join('')}
    </div>
    <div class="wr-nav">
      <button type="button" class="ghost icon-btn" id="wr-prev" aria-label="Previous card">‹</button>
      <ol class="wr-dots" aria-hidden="true">${cards.map((_, i) => `<li${i === 0 ? ' class="on"' : ''}></li>`).join('')}</ol>
      <span class="sr" id="wr-count" aria-live="polite">Card 1 of ${cards.length}</span>
      <button type="button" class="ghost icon-btn" id="wr-next" aria-label="Next card">›</button>
      <button type="button" class="ghost share-btn" id="wr-share">Share this card</button>
    </div>
  </div></section>`;
  bind(ctx, cards);
}

function bind(ctx: WrappedCtx, cards: WrappedCard[]) {
  const track = ctx.root.querySelector('#wr-track') as HTMLElement;
  const dots = [...ctx.root.querySelectorAll('.wr-dots li')];
  const count = ctx.root.querySelector('#wr-count') as HTMLElement;
  const prev = ctx.root.querySelector('#wr-prev') as HTMLButtonElement;
  const next = ctx.root.querySelector('#wr-next') as HTMLButtonElement;
  const share = ctx.root.querySelector('#wr-share') as HTMLButtonElement;
  const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const index = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const go = (i: number) => track.scrollTo({ left: Math.max(0, Math.min(cards.length - 1, i)) * track.clientWidth, behavior: smooth() });

  let shown = 0;
  const sync = () => {
    const i = index();
    if (i === shown) return;
    shown = i;
    dots.forEach((d, j) => d.classList.toggle('on', j === i));
    count.textContent = `Card ${i + 1} of ${cards.length}`;
    prev.disabled = i === 0;
    next.disabled = i === cards.length - 1;
  };
  prev.disabled = true;
  track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  prev.addEventListener('click', () => go(index() - 1));
  next.addEventListener('click', () => go(index() + 1));

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index() + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index() - 1); }
  };
  document.addEventListener('keydown', onKey);
  stopKeys = () => document.removeEventListener('keydown', onKey);

  share.addEventListener('click', async () => {
    const card = cards[index()];
    share.disabled = true;
    try {
      const blob = await drawWrappedCard(card, ctx.name, SITE[ctx.site], location.host);
      const url = shareUrl(location.origin, ctx.site, ctx.name, true);
      const msg = await shareImage(blob, `chess-coach-${ctx.year}-${card.id}.png`, { title: `My ${ctx.year} in chess`, text: `${card.eyebrow}: ${card.big}`, url }, 'your year in chess');
      if (msg) ctx.toast(msg);
    } catch (e) {
      console.error('Sharing a Wrapped card failed', e);
      ctx.toast('Couldn’t make the image in this browser. You can still copy the address bar link.');
    } finally {
      share.disabled = false;
    }
  });
}
