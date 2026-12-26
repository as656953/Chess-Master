/** Games tab: every game, newest first, filterable. Reviewed ones show your accuracy; any opens in the viewer. */
import type { TrainCtx } from '../train/view';
import { claimView, alive } from '../train/drills';
import { storedReviews } from '../pipeline';
import { gameAccuracy } from '../engine/accuracy';
import { esc, int } from '../report/format';
import { DEFAULT_FILTER, filterGames, type GameFilter } from './filters';
import { gameHref } from './route';
import { verdictBadge } from '../fairplay/view';

const PAGE = 50;
/** The filter survives going into a game and back. */
let filter: GameFilter = { ...DEFAULT_FILTER };
let shown = PAGE;

/** Open the list on games against flagged opponents only (the report's "See these games"). */
export function showFlaggedGames(): void {
  filter = { ...DEFAULT_FILTER, flagged: true };
  shown = PAGE;
}

export async function renderGames(ctx: TrainCtx): Promise<void> {
  const token = claimView(ctx);
  const flagged = ctx.flagged?.() ?? new Set<string>();
  if (!flagged.size) filter = { ...filter, flagged: false };
  const classes = [...new Set(ctx.games.map((g) => g.timeClass))].sort();
  const seg = (name: keyof GameFilter, opts: [string, string][]) =>
    `<fieldset class="seg"><legend class="sr">${name}</legend>${opts.map(([v, l]) =>
      `<label class="seg-opt"><input type="radio" name="${name}" value="${v}" ${filter[name] === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>`;

  ctx.root.innerHTML = `<section class="band"><div class="wrap">
    <h1>Your games</h1>
    <p class="lead">Open any game to step through it with the engine. Reviewed games show your accuracy.</p>
    <form class="gfilters" id="gfilters" role="search">
      <label class="gsel"><span class="sr">Time control</span><select name="timeClass">
        <option value="all">All time controls</option>${classes.map((c) => `<option value="${esc(c)}" ${filter.timeClass === c ? 'selected' : ''}>${esc(c[0].toUpperCase() + c.slice(1))}</option>`).join('')}
      </select></label>
      ${seg('result', [['all', 'All'], ['W', 'Wins'], ['D', 'Draws'], ['L', 'Losses']])}
      ${seg('color', [['all', 'Both'], ['white', 'White'], ['black', 'Black']])}
      ${flagged.size ? `<label class="check gflag"><input type="checkbox" name="flagged" ${filter.flagged ? 'checked' : ''}><span>Only vs accounts ${ctx.site === 'lichess' ? 'Lichess marked' : 'closed for fair play'}</span></label>` : ''}
      <label class="gsearch"><span class="sr">Search opening or opponent</span><input type="search" name="query" value="${esc(filter.query)}" placeholder="Opening or opponent" autocomplete="off"></label>
    </form>
    <p class="small mut" id="gcount" aria-live="polite"></p>
    <ol class="glist" id="glist"></ol>
    <div class="row"><button type="button" class="ghost" id="gmore" hidden>Show ${PAGE} more</button></div>
  </div></section>`;

  const form = ctx.root.querySelector('#gfilters') as HTMLFormElement;
  const list = ctx.root.querySelector('#glist') as HTMLElement;
  const more = ctx.root.querySelector('#gmore') as HTMLButtonElement;
  const count = ctx.root.querySelector('#gcount') as HTMLElement;

  const draw = async () => {
    const all = filterGames(ctx.games, filter, flagged);
    const page = all.slice(0, shown);
    count.textContent = `${int(all.length)} game${all.length === 1 ? '' : 's'}`;
    more.hidden = all.length <= shown;
    list.innerHTML = page.map((g) => `<li><a class="grow" href="${esc(gameHref(g.id))}">
      <span class="res res-${g.outcome}" title="${g.outcome === 'W' ? 'Win' : g.outcome === 'L' ? 'Loss' : 'Draw'}">${g.outcome === 'W' ? 'Won' : g.outcome === 'L' ? 'Lost' : 'Draw'}</span>
      <span class="g-main"><strong>vs ${esc(g.opp)} <span class="mut">(${int(g.oppRating)})</span></strong>${flagged.has(g.opp.toLowerCase()) ? verdictBadge(ctx.site) : ''}<span class="small mut">${esc(g.opening)}</span></span>
      <span class="g-meta small mut">${esc(g.timeClass)} · ${g.color} · ${esc(new Date(g.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}</span>
      <span class="g-acc" data-id="${esc(g.id)}"><span class="small mut">Not reviewed</span></span>
    </a></li>`).join('') || '<li class="mut">No games match these filters.</li>';
    // accuracy for the visible page only: one IndexedDB read for all of them
    const reviews = await storedReviews(ctx.site, ctx.name, page);
    if (!alive(ctx, token)) return;
    for (const [id, r] of reviews) {
      const a = gameAccuracy(r.moves);
      const mine = r.game.color === 'white' ? a.white : a.black;
      const el = list.querySelector(`.g-acc[data-id="${CSS.escape(id)}"]`);
      if (el && mine !== null) el.innerHTML = `<span class="acc-n">${mine.toFixed(1)}</span><span class="small mut">accuracy</span>`;
    }
  };

  const read = () => {
    const fd = new FormData(form);
    const pick = <T extends string>(k: string, ok: readonly T[], d: T): T => (ok as readonly string[]).includes(String(fd.get(k))) ? fd.get(k) as T : d;
    filter = {
      timeClass: classes.includes(String(fd.get('timeClass'))) ? String(fd.get('timeClass')) : 'all',
      result: pick('result', ['all', 'W', 'D', 'L'] as const, 'all'),
      color: pick('color', ['all', 'white', 'black'] as const, 'all'),
      query: String(fd.get('query') ?? '').slice(0, 60),
      flagged: fd.get('flagged') === 'on',
    };
    shown = PAGE;
    void draw();
  };
  form.addEventListener('change', read);
  form.addEventListener('input', (e) => { if ((e.target as HTMLInputElement).name === 'query') read(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  more.addEventListener('click', () => { shown += PAGE; void draw(); });
  await draw();
}
