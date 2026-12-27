/**
 * "On this page" for the report: a sticky row of section links under the poster (the poster stays the
 * first screen), the section in view marked. Built from headings that carry a short `data-toc` label,
 * so the list stays short and new sections opt in.
 */
import { esc } from './format';

export interface TocItem { id: string; label: string }

/** Items in page order; ids are made from the label when a section has none. */
export function tocItems(heads: readonly { id: string | null; label: string }[]): TocItem[] {
  const seen = new Set<string>();
  return heads.map((h) => {
    let id = h.id || `sec-${h.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    while (seen.has(id)) id += '-2';
    seen.add(id);
    return { id, label: h.label };
  });
}

let observer: IntersectionObserver | null = null;

export function installToc(root: HTMLElement): void {
  observer?.disconnect();
  root.querySelector('.toc-band')?.remove();
  const heads = [...root.querySelectorAll<HTMLElement>('h2[data-toc]')];
  const sections = heads.map((h) => h.closest<HTMLElement>('section, .band') ?? h);
  const items = tocItems(heads.map((h, i) => ({ id: sections[i].id || null, label: h.dataset.toc! })));
  if (items.length < 3) return;
  items.forEach((it, i) => { sections[i].id = it.id; });
  // after the poster's whole band (a direct child of <main>), so the row can stick for the rest of the page
  const poster = root.querySelector('.poster')?.closest('section') ?? root.querySelector('.poster');
  if (!poster) return;
  const nav = document.createElement('nav');
  nav.className = 'band toc-band';
  nav.setAttribute('aria-label', 'On this page');
  nav.innerHTML = `<div class="wrap toc"><span class="toc-l">On this page</span>${items.map((it) =>
    `<a class="toc-a" href="#report" data-toc-to="${esc(it.id)}">${esc(it.label)}</a>`).join('')}</div>`;
  poster.after(nav);
  // the hash is the app's router: scroll in place instead of navigating
  nav.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('[data-toc-to]');
    if (!a) return;
    e.preventDefault();
    const target = document.getElementById(a.dataset.tocTo!);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    target?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  });
  heads.forEach((h) => { if (!h.hasAttribute('tabindex')) h.tabIndex = -1; });
  const links = new Map(items.map((it) => [it.id, nav.querySelector<HTMLElement>(`[data-toc-to="${it.id}"]`)!]));
  const visible = new Set<string>();
  observer = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) visible.add(en.target.id); else visible.delete(en.target.id);
    }
    const current = items.find((it) => visible.has(it.id))?.id;
    for (const [id, a] of links) {
      if (id === current) {
        a.setAttribute('aria-current', 'true');
        // keep the chip in view by scrolling the row only: scrollIntoView here would stop the page's own scroll
        const row = a.parentElement!;
        if (a.offsetLeft < row.scrollLeft || a.offsetLeft + a.offsetWidth > row.scrollLeft + row.clientWidth) {
          row.scrollLeft = a.offsetLeft - (row.clientWidth - a.offsetWidth) / 2;
        }
      } else a.removeAttribute('aria-current');
    }
  }, { rootMargin: '-80px 0px -55% 0px' });
  sections.forEach((s) => observer!.observe(s));
}

const INFO = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.2v.1" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
let termN = 0;

/** A term with a plain-language definition one tap away (native popover: keyboard and screen reader friendly). */
export function term(label: string, definition: string): string {
  const id = `term-${++termN}`;
  return `<span class="term">${esc(label)}<button type="button" class="term-i" popovertarget="${id}" aria-label="What is ${esc(label.toLowerCase())}?">${INFO}</button><span popover id="${id}" class="term-pop" role="note">${esc(definition)}</span></span>`;
}
