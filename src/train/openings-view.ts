/** Openings page: repertoire by color, where results drop, engine check of usual moves, drills, opening puzzles. */
import type { Color, Game } from '../types';
import { esc } from '../report/format';
import { getItem, setItem } from '../store';
import { Chess } from 'chess.js';
import { buildTree, resultDrops, mainLine, bookName, userDecisions, type Book, type Drop, type Node } from '../openings/tree';
import { gamesInOpening, studyMinNode, bookStatus } from '../openings/study';
import { boardHtml } from '../report/board';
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

type Section = {
  color: Color;
  tree: Node;
  line: Node[];
  named: { eco: string; name: string; bookPly: number } | null;
  drops: (Drop & { name: string })[];
  tag: string | null;
};

async function prepare(games: readonly Game[], color: Color, book: Book, minNode: number): Promise<Section> {
  const tree = buildTree(games, color, 14);
  const line = mainLine(tree, minNode);
  const named = line.length ? bookName(book, line.at(-1)!.path) : null;
  const drops = resultDrops(tree, minNode).slice(0, 4).map((d) => ({ ...d, name: bookName(book, d.path)?.name ?? '' }));
  const tag = named ? await openingPuzzleTag(named.name) : null;
  return { color, tree, line, named, drops, tag };
}

function dropsHtml(s: Section): string {
  return s.drops.length
    ? `<ul class="drops">${s.drops.map((d) => `<li><span>After <strong class="mono">${esc(numbered(d.path))}</strong>${d.name ? ` <span class="mut">(${esc(d.name)})</span>` : ''}</span><span class="num">${d.score}% <span class="mut">from ${d.parentScore}%, ${d.n} games</span></span></li>`).join('')}</ul>`
    : '<p class="small mut">No branch with enough games drops below the rest.</p>';
}

export async function renderOpenings(ctx: TrainCtx & { games: Game[] }, back: () => void, onPuzzles: (tag: string, name: string, color: Color) => void) {
  const token = claimView(ctx);
  ctx.root.innerHTML = `<section class="band"><div class="wrap"><p class="mut">Reading your openings…</p></div></section>`;
  const book = await loadBook();
  if (!alive(ctx, token)) return;
  const colors: Color[] = ['white', 'black'];
  const sections = await Promise.all(colors.map((color) => prepare(ctx.games, color, book, MIN_NODE)));
  if (!alive(ctx, token)) return;

  ctx.root.innerHTML = `<section class="band"><div class="wrap">
    <div class="drill-top"><h1>Your openings</h1><button type="button" class="ghost" id="op-back">Back to training</button></div>
    <p class="lead">Built from your own games: what you play, where your results drop, and whether your usual moves hold up.</p>
    <div class="session">${sections.map((s) => `<article class="block">
      <h2>As ${s.color}</h2>
      <p><strong>${esc(s.named?.name ?? 'No main line yet')}</strong>${s.line.length ? ` <span class="mut small">· ${esc(numbered(s.line.map((n) => n.san).join(' ')))} · ${s.tree.n} games, ${s.tree.score}%</span>` : ''}</p>
      ${s.named ? `<p class="small mut">You stay in named theory for ${Math.ceil(s.named.bookPly / 2)} moves on your main line.</p>` : ''}
      ${s.drops.length ? `<h3>Where your results drop</h3>${dropsHtml(s)}` : '<p class="small mut">No big drops with enough games.</p>'}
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
    const done = await checkMoves(ctx, token, s, `${ctx.site}:${ctx.name.toLowerCase()}:openings:${s.color}`, s.named?.name.split(':')[0] ?? 'Your opening');
    if (!done) return;
  }
}

/**
 * "Learn this opening": one line, from the player's games in it. Where it's usually reached, where it leaves
 * the book, where results drop, whether the usual moves hold up; then drill them or solve its puzzles.
 */
export async function renderOpeningStudy(
  ctx: TrainCtx & { games: Game[] }, family: string, color: Color,
  nav: { back: () => void; repertoire: () => void; onPuzzles: (tag: string, name: string, color: Color) => void },
) {
  const token = claimView(ctx);
  ctx.root.innerHTML = `<section class="band"><div class="wrap"><p class="mut">Reading your games in the ${esc(family)}…</p></div></section>`;
  const games = gamesInOpening(ctx.games, family, color);
  const [book, tag] = await Promise.all([loadBook(), openingTagForFamily(family)]);
  if (!alive(ctx, token)) return;
  const s = await prepare(games, color, book, studyMinNode(games.length));
  if (!alive(ctx, token)) return;
  const overall = ctx.h.byColor[color]?.score;
  const end = s.line.at(-1);
  const fen = end ? fenOf(end.path) : null;
  const moves = bookStatus(s.line, book);
  const leaves = moves.findIndex((m) => !m.inBook);
  const Color = color === 'white' ? 'White' : 'Black';

  ctx.root.innerHTML = `<section class="band"><div class="wrap">
    <div class="drill-top"><h1>The ${esc(family)}, as ${Color}</h1><button type="button" class="ghost" id="op-back">Back to training</button></div>
    <p class="lead">${games.length
      ? `From your ${games.length} game${games.length === 1 ? '' : 's'} in this line you score <b>${s.tree.score}%</b>${overall !== undefined ? `, against <b>${overall}%</b> in all your games as ${Color}` : ''}.`
      : 'No games in this line yet.'}</p>
    <div class="study${fen ? '' : ' no-board'}">
      ${fen && end ? `<figure class="study-board">${boardHtml(fen, color, {}, `The position you reach most often in the ${family}`)}
        <figcaption class="small mut">The position you reach most often: after <span class="mono">${esc(numbered(end.path))}</span>, in ${end.n} games, scoring ${end.score}%.</figcaption></figure>` : ''}
      <div class="study-text">
        <h2>Your main line</h2>
        ${moves.length ? `<ol class="line">${moves.map((m) => `<li class="${m.inBook ? 'book' : 'own'}"><span class="mut">${m.ply % 2 ? `${Math.ceil(m.ply / 2)}.` : `${Math.ceil(m.ply / 2)}…`}</span> <span class="mono">${esc(m.san)}</span></li>`).join('')}</ol>
          <p class="small mut">${leaves === -1 ? 'Every move of it is a named opening position.' : leaves === 0 ? 'The opening book has no name for this line.' : `The opening book names this line for ${Math.ceil(leaves / 2)} move${Math.ceil(leaves / 2) === 1 ? '' : 's'}${s.named ? ` (${esc(s.named.name)})` : ''}. Moves in amber go past its last named position.`}</p>`
          : `<p class="mut">Not enough games in one line to show a main line yet${games.length ? ` (${games.length} so far)` : ''}.</p>`}
        <h2>Where your results drop</h2>
        ${dropsHtml(s)}
        <h2>Your usual moves, checked by Stockfish</h2>
        <div id="check-${color}" class="small mut">${games.length ? 'Checking…' : 'Play a few games in this line first.'}</div>
        <div class="row">
          <button type="button" id="drill-${color}" disabled>Drill these moves</button>
          ${tag ? `<button type="button" class="ghost" id="pz-study">Puzzles from the ${esc(family)}</button>` : ''}
          <button type="button" class="ghost" id="op-all">Your full repertoire</button>
        </div>
      </div>
    </div>
  </div></section>`;
  ctx.root.querySelector('#op-back')?.addEventListener('click', nav.back);
  ctx.root.querySelector('#op-all')?.addEventListener('click', nav.repertoire);
  if (tag) ctx.root.querySelector('#pz-study')?.addEventListener('click', () => nav.onPuzzles(tag, family, color));
  if (games.length) await checkMoves(ctx, token, s, `${ctx.site}:${ctx.name.toLowerCase()}:openings:study:${color}:${family}`, family);
}

function fenOf(path: string): string | null {
  const board = new Chess();
  try {
    for (const san of path.split(' ')) board.move(san);
    return board.fen();
  } catch {
    return null;
  }
}

/**
 * Engine check of the player's usual moves in a section, cached per player, then a button that turns them into
 * spaced-repetition cards. Returns false when the player left the page.
 */
async function checkMoves(ctx: TrainCtx, token: number, s: Section, cacheKey: string, deckName: string): Promise<boolean> {
  // your moves where results drop first (most useful), then your most frequent positions
  const all = userDecisions(s.tree, s.color, 8);
  const dropPaths = s.drops.flatMap((d) => [d.path, d.path.split(' ').slice(0, -1).join(' ')]);
  const atDrops = all.filter((d) => dropPaths.includes(d.path));
  const decisions = [...atDrops, ...all.filter((d) => !atDrops.includes(d))].slice(0, DECISIONS_PER_COLOR);
  const sig = decisions.map((d) => `${d.path}>${d.move}`).join('|');
  const cached = await getItem<{ sig: string; verdicts: Verdicts }>(cacheKey);
  let verdicts: Verdicts;
  const box = ctx.root.querySelector(`#check-${s.color}`) as HTMLElement | null;
  if (cached?.sig === sig) {
    verdicts = cached.verdicts;
  } else {
    verdicts = [];
    for (let i = 0; i < decisions.length; i++) {
      if (!alive(ctx, token)) return false; // left the page: stop queueing engine work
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
  if (!alive(ctx, token) || !box) return false;
  const bad = verdicts.filter((v) => !v.sound);
  const shown = [...bad, ...verdicts.filter((v) => v.sound)]; // fixes first
  box.classList.remove('mut');
  box.innerHTML = verdicts.length ? `<ul class="drops">${shown.map((v) => `<li><span>${v.path ? `<span class="mono">${esc(numbered(v.path))}</span>` : 'Move 1'} → <strong class="mono">${esc(v.usualSan)}</strong> <span class="mut">${v.n}×, ${v.score}%</span></span><span class="${v.sound ? 'ok-t' : 'bad-t'}">${v.sound ? 'Sound' : `Engine prefers ${esc(v.bestSan ?? '?')}`}</span></li>`).join('')}</ul>
    <p class="small mut">${bad.length ? `${bad.length} move${bad.length === 1 ? '' : 's'} to fix.` : 'All your usual moves hold up.'} Drilling adds them to your spaced-repetition deck.</p>` : '<p>Not enough games yet.</p>';
  const btn = ctx.root.querySelector<HTMLButtonElement>(`#drill-${s.color}`);
  if (btn && verdicts.length) {
    btn.disabled = false;
    btn.addEventListener('click', async () => {
      const cards = await openingCards(verdicts, s.color, deckName);
      const state = await loadTrain(ctx.site, ctx.name, 1200);
      const have = new Set(state.deck.map((c) => c.id));
      state.deck.push(...cards.filter((c) => !have.has(c.id)));
      await saveTrain(ctx.site, ctx.name, state);
      btn.textContent = `Added ${cards.length} cards ✓`;
      btn.disabled = true;
    });
  }
  return true;
}
