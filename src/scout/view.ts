/** The Scout screen: enter an opponent, get their openings, losses and clock habits, plus a few prep tips. */
import type { Source } from '../types';
import { loadGames } from '../pipeline';
import { UserNotFoundError, SiteError, checkUsername } from '../ingest/common';
import { parseProfileInput } from '../ingest/profile';
import { ACCOUNTS, currentAccount } from '../account/session';
import { esc, int } from '../report/format';
import { track } from '../observe';
import { recordScout, scoutAllowed, scoutReport, type ScoutOpening, type ScoutReport } from './scout';

const SITE: Record<Source, string> = { chesscom: 'chess.com', lichess: 'Lichess' };

export function renderScout(root: HTMLElement, defaultSite: Source, back: () => void): void {
  root.innerHTML = `<section class="band"><div class="wrap narrow page scout">
    <p><a href="#report" data-back>← Back</a></p>
    <h1>Scout an opponent</h1>
    <p class="lead">Before a match, see what their public games say: their openings by color, how they lose, and what happens when their clock runs low.</p>
    <form id="scout-form" class="scout-form" novalidate>
      <fieldset class="site"><legend class="sr">Site</legend>
        <label><input type="radio" name="scout-site" value="chesscom" ${defaultSite !== 'lichess' ? 'checked' : ''}><span>chess.com</span></label>
        <label><input type="radio" name="scout-site" value="lichess" ${defaultSite === 'lichess' ? 'checked' : ''}><span>Lichess</span></label>
      </fieldset>
      <div class="go">
        <label class="sr" for="scout-name">Opponent’s username or profile link</label>
        <input id="scout-name" name="scout-name" placeholder="Opponent’s username or profile link" autocomplete="off" autocapitalize="off" spellcheck="false" required>
        <button type="submit">Scout them</button>
      </div>
      <p class="small mut">${ACCOUNTS && !currentAccount().pro ? 'Free: one new opponent a month. Unlimited with Pro.' : 'Uses only their public games. Nothing is sent to them.'}</p>
    </form>
    <div id="scout-out" aria-live="polite"></div>
  </div></section>`;
  root.querySelector('[data-back]')?.addEventListener('click', (e) => { e.preventDefault(); back(); });
  const form = root.querySelector('#scout-form') as HTMLFormElement;
  const out = root.querySelector('#scout-out') as HTMLElement;
  const input = root.querySelector('#scout-name') as HTMLInputElement;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const parsed = parseProfileInput(input.value);
    const site = parsed.site ?? ((form.querySelector('input[name="scout-site"]:checked') as HTMLInputElement | null)?.value === 'lichess' ? 'lichess' : 'chesscom');
    if (parsed.site) (form.querySelector(`input[name="scout-site"][value="${parsed.site}"]`) as HTMLInputElement | null)?.click();
    input.value = parsed.name;
    void run(out, site, parsed.name, form);
  });
  input.focus();
}

async function run(out: HTMLElement, site: Source, name: string, form: HTMLFormElement) {
  try { checkUsername(name); } catch (e) {
    out.innerHTML = `<p class="err">${esc(e instanceof Error ? e.message : 'Enter a username.')}</p>`;
    return;
  }
  const who = `${site}:${name.toLowerCase()}`;
  const unlimited = !ACCOUNTS || currentAccount().pro;
  if (!scoutAllowed(who, unlimited)) {
    out.innerHTML = `<div class="block"><p>You’ve used this month’s free scouting report. Pro scouts as many opponents as you like.</p>
      <p><a class="btn" href="#pricing" id="scout-upsell">Scout unlimited with Pro · 7 days free</a></p></div>`;
    out.querySelector('#scout-upsell')?.addEventListener('click', () => track('upsell_clicked', { from: 'scout' }));
    return;
  }
  const btn = form.querySelector('button[type="submit"]') as HTMLButtonElement;
  btn.disabled = true;
  out.innerHTML = `<div class="progress" role="status"><div class="track"><i id="scout-bar" style="width:4%"></i></div><p class="small mut" id="scout-text">Reading ${esc(name)}’s games from ${SITE[site]}</p></div>`;
  try {
    const loaded = await loadGames(site, name, {
      refresh: false,
      onProgress: (p) => {
        const bar = document.getElementById('scout-bar');
        const text = document.getElementById('scout-text');
        if (bar && p.done !== null) bar.style.width = `${Math.max(4, p.done * 100)}%`;
        if (text) text.textContent = `${p.label} · ${int(p.games)} games`;
      },
    });
    const r = scoutReport(loaded.games);
    if (!r) { out.innerHTML = `<p class="mut">Not enough recent games from ${esc(name)} to say anything useful.</p>`; return; }
    if (!unlimited) recordScout(who);
    track('scout_opened');
    out.innerHTML = reportHtml(name, site, r);
  } catch (e) {
    console.error('Scouting failed', e);
    out.innerHTML = `<p class="err">${esc(e instanceof UserNotFoundError || e instanceof SiteError ? e.message : 'Couldn’t reach the site. Check your connection and try again.')}</p>`;
  } finally {
    btn.disabled = false;
  }
}

const openingRows = (rows: ScoutOpening[]) => rows.length
  ? `<table class="scout-t"><thead><tr><th scope="col">Opening</th><th scope="col">Games</th><th scope="col">They score</th></tr></thead><tbody>${rows.map((o) =>
    `<tr><td>${esc(o.name)}</td><td class="num">${o.n}</td><td class="num">${Math.round(o.score)}%</td></tr>`).join('')}</tbody></table>`
  : '<p class="small mut">No opening played 5 times or more.</p>';

function reportHtml(name: string, site: Source, r: ScoutReport): string {
  return `<h2>${esc(name)} on ${SITE[site]}</h2>
    <p class="small mut">Last ${int(r.games)} ${esc(r.tc)} games${r.rating ? ` · rated ${r.rating}` : ''} · scores ${Math.round(r.score)}% overall</p>
    <div class="block"><h3>How to prepare</h3><ul class="scout-tips">${r.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
    <div class="scout-grid">
      <div class="block"><h3>As White</h3>${openingRows(r.white)}</div>
      <div class="block"><h3>As Black</h3>${openingRows(r.black)}</div>
    </div>
    <div class="block"><h3>Clock and losses</h3>
      <p>${Math.round(r.timeoutShare * 100)}% of their losses were on time.</p>
      ${r.clock ? `<p>They drop under 10 seconds in ${Math.round(r.clock.share * 100)}% of games; they score ${Math.round(r.clock.scoreWhenLow)}% when they do and ${Math.round(r.clock.scoreWhenNot)}% when they don’t.</p>` : ''}
    </div>
    <p class="small mut">From results only: these are habits in public games, not a judgment of the player.</p>`;
}
