/** Openings page: repertoire by color, where results drop, engine check of usual moves, drills, opening puzzles. */
import type { Color, Game } from '../types';
import { esc } from '../report/format';
import { getItem, setItem } from '../store';
import { buildTree, resultDrops, mainLine, bookName, userDecisions, type Book } from '../openings/tree';
import { judgeDecision, openingCards, numbered, puzzleTagsFor, openingTagFor, type DecisionVerdict } from '../openings/repertoire';
import { loadTrain, saveTrain } from './state';
import type { TrainCtx } from './view';
import { claimView, alive } from './drills';

const MIN_NODE = 15;
const DECISIONS_PER_COLOR = 8;

let bookCache: Book | null = null;
async function loadBook(): Promise<Book> {
  if (bookCache) return bookCache;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}openings/book.json`);
    bookCache = res.ok ? await res.json() : {};
  } catch (e) {
    console.warn('Opening book failed to load', e);
    bookCache = {};
  }
  return bookCache as Book;
}

let puzzleIndex: { openings: string[] } | null = null;
async function shippedOpeningTags(): Promise<Set<string>> {
  if (!puzzleIndex) {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}puzzles/index.json`);
      puzzleIndex = res.ok ? await res.json() : { openings: [] };
    } catch {
      puzzleIndex = { openings: [] };
    }
  }
  return new Set(puzzleIndex!.openings);
}

async function openingPuzzleTag(name: string): Promise<string | null> {
  const have = await shippedOpeningTags();
  return puzzleTagsFor(name).find((t) => have.has(t)) ?? null;
}

/** Puzzle shard for an opening family as the report names it ("Caro Kann Defense Advance"). */
export async function openingTagForFamily(family: string): Promise<string | null> {
  return openingTagFor(family, [...(await shippedOpeningTags())]);
}

type Verdicts = (DecisionVerdict & { n: number; score: number })[];

export async function renderOpenings(ctx: TrainCtx & { games: Game[] }, back: () => void, onPuzzles: (tag: string, name: string, color: Color) => void) {
  const token = claimView(ctx);
  ctx.root.innerHTML = `<section class="band"><div class="wrap"><p class="mut">Reading your openings…</p></div></section>`;
  const book = await loadBook();
  if (!alive(ctx, token)) return;
  const colors: Color[] = ['white', 'black'];
  const sections = await Promise.all(colors.map(async (color) => {
    const tree = buildTree(ctx.games, color, 14);
    const line = mainLine(tree, MIN_NODE);
    const named = line.length ? bookName(book, line.at(-1)!.path) : null;
    const drops = resultDrops(tree, MIN_NODE).slice(0, 4).map((d) => ({ ...d, name: bookName(book, d.path)?.name ?? '' }));
    const tag = named ? await openingPuzzleTag(named.name) : null;
    return { color, tree, line, named, drops, tag };
  }));
  if (!alive(ctx, token)) return;

  ctx.root.innerHTML = `<section class="band"><div class="wrap">
    <div class="drill-top"><h1>Your openings</h1><button type="button" class="ghost" id="op-back">Back to training</button></div>
    <p class="lead">Built from your own games: what you play, where your results drop, and whether your usual moves hold up.</p>
    <div class="session">${sections.map((s) => `<article class="block">
      <h2>As ${s.color}</h2>
      <p><strong>${esc(s.named?.name ?? 'No main line yet')}</strong>${s.line.length ? ` <span class="mut small">· ${esc(numbered(s.line.map((n) => n.san).join(' ')))} · ${s.tree.n} games, ${s.tree.score}%</span>` : ''}</p>
      ${s.named ? `<p class="small mut">You stay in named theory for ${Math.ceil(s.named.bookPly / 2)} moves on your main line.</p>` : ''}
      ${s.drops.length ? `<h3>Where your results drop</h3><ul class="drops">${s.drops.map((d) => `<li><span>After <strong>${esc(numbered(d.path))}</strong>${d.name ? ` <span class="mut">(${esc(d.name)})</span>` : ''}</span><span class="num">${d.score}% <span class="mut">from ${d.parentScore}%, ${d.n} games</span></span></li>`).join('')}</ul>` : '<p class="small mut">No big drops with enough games.</p>'}
      <h3>Your usual moves, checked by Stockfish</h3>
      <div id="check-${s.color}" class="small mut">Checking…</div>
      <div class="row">
        <button type="button" id="drill-${s.color}" disabled>Drill these moves</button>
        ${s.tag ? `<button type="button" class="ghost" id="pz-${s.color}">Puzzles from the ${esc(s.named!.name.split(':')[0])}</button>` : ''}
      </div>
    </article>`).join('')}</div>
  </div></section>`;
  ctx.root.querySelector('#op-back')?.addEventListener('click', back);
  for (const s of sections) {
    if (s.tag) ctx.root.querySelector(`#pz-${s.color}`)?.addEventListener('click', () => onPuzzles(s.tag!, s.named!.name, s.color));
  }

  for (const s of sections) {
    // your moves where results drop first (most useful), then your most frequent positions
    const all = userDecisions(s.tree, s.color, 8);
    const dropPaths = s.drops.flatMap((d) => [d.path, d.path.split(' ').slice(0, -1).join(' ')]);
    const atDrops = all.filter((d) => dropPaths.includes(d.path));
    const decisions = [...atDrops, ...all.filter((d) => !atDrops.includes(d))].slice(0, DECISIONS_PER_COLOR);
    const cacheKey = `${ctx.site}:${ctx.name.toLowerCase()}:openings:${s.color}`;
    const sig = decisions.map((d) => `${d.path}>${d.move}`).join('|');
    const cached = await getItem<{ sig: string; verdicts: Verdicts }>(cacheKey);
    let verdicts: Verdicts;
    const box = ctx.root.querySelector(`#check-${s.color}`) as HTMLElement | null;
    if (cached?.sig === sig) {
      verdicts = cached.verdicts;
    } else {
      verdicts = [];
      for (let i = 0; i < decisions.length; i++) {
        if (!alive(ctx, token)) return; // left the page: stop queueing engine work
        if (box) box.textContent = `Checking position ${i + 1} of ${decisions.length}…`;
        try {
          const v = await judgeDecision(decisions[i].path, decisions[i].move, ctx.engine());
          if (v) verdicts.push({ ...v, n: decisions[i].n, score: decisions[i].score });
        } catch (e) {
          console.warn('Opening check failed', e);
        }
      }
      await setItem(cacheKey, { sig, verdicts });
    }
    if (!alive(ctx, token) || !box) return;
    const bad = verdicts.filter((v) => !v.sound);
    const shown = [...bad, ...verdicts.filter((v) => v.sound)]; // fixes first
    box.classList.remove('mut');
    box.innerHTML = verdicts.length ? `<ul class="drops">${shown.map((v) => `<li><span>${v.path ? esc(numbered(v.path)) : 'Move 1'} → <strong>${esc(v.usualSan)}</strong> <span class="mut">${v.n}×, ${v.score}%</span></span><span class="${v.sound ? 'ok-t' : 'bad-t'}">${v.sound ? 'Sound' : `Engine prefers ${esc(v.bestSan ?? '?')}`}</span></li>`).join('')}</ul>
      <p class="small mut">${bad.length ? `${bad.length} move${bad.length === 1 ? '' : 's'} to fix.` : 'All your usual moves hold up.'} Drilling adds them to your spaced-repetition deck.</p>` : '<p>Not enough games yet.</p>';
    const btn = ctx.root.querySelector<HTMLButtonElement>(`#drill-${s.color}`);
    if (btn && verdicts.length) {
      btn.disabled = false;
      btn.addEventListener('click', async () => {
        const cards = await openingCards(verdicts, s.color, s.named?.name.split(':')[0] ?? 'Your opening');
        const state = await loadTrain(ctx.site, ctx.name, 1200);
        const have = new Set(state.deck.map((c) => c.id));
        state.deck.push(...cards.filter((c) => !have.has(c.id)));
        await saveTrain(ctx.site, ctx.name, state);
        btn.textContent = `Added ${cards.length} cards ✓`;
        btn.disabled = true;
      });
    }
  }
}
