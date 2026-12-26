/**
 * The static guides under /learn/: plain HTML pages for the questions people search, each answering it properly
 * and pointing to the app. The app itself uses hash routes, which search engines don't index.
 */

export interface Section { h: string; p: string[] }
export interface SeoPage {
  slug: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  sections: Section[];
  faq: { q: string; a: string }[];
  cta: string;
}

export const PAGES: SeoPage[] = [
  {
    slug: 'free-chess-game-review',
    title: 'Free chess game review for chess.com and Lichess, no sign-up',
    description: 'Review your chess.com or Lichess games free: your whole history, your clock habits and Stockfish-checked mistakes, in your browser, with no account and no daily limit.',
    h1: 'Free chess game review, without a daily limit',
    intro: 'Type your chess.com or Lichess username and Chess Coach reads your public games, checks your recent ones with Stockfish in your browser, and shows the three habits costing you the most points, with positions from your own games.',
    sections: [
      { h: 'What you get', p: [
        'A report from your whole history: how your score changes when your clock runs low, which openings score for you and which leak points, and how you play after a loss.',
        'A move-by-move review of your recent games: blunders and missed chances, each one re-checked at a deeper search before it is shown, with the engine’s better move and the idea behind it.',
        'Training built from those mistakes: the positions you got wrong come back as cards until you find the right move, alongside puzzles on the same patterns.',
      ] },
      { h: 'Why it’s free', p: [
        'The engine runs on your own device, so a review costs us nothing to run. There is no limit on how many games you review, and your games never pass through a server of ours.',
      ] },
      { h: 'How it differs from a single-game review', p: [
        'A single-game review tells you what went wrong in one game. Patterns only show across many games: losing on time in won positions, the same opening leaking points, rushing the move that decides the game. Chess Coach looks at your whole history first, then at the individual moves.',
      ] },
    ],
    faq: [
      { q: 'Do I need an account?', a: 'No. Your games are public on chess.com and Lichess; the app reads them directly in your browser.' },
      { q: 'Which engine checks the moves?', a: 'Stockfish, running in your browser. Every mistake shown has held up under a second, deeper check.' },
      { q: 'How long does it take?', a: 'The history report is ready in seconds. The engine review of your last 50 games takes a minute or two the first time; after that only new games are checked.' },
    ],
    cta: 'Review my games',
  },
  {
    slug: 'why-do-i-lose-on-time',
    title: 'Why do I keep losing on time in blitz? How to fix your clock habits',
    description: 'Losing won games on time is a habit, not bad luck. See how your score changes when your clock runs low, and the simple rules that keep you out of time trouble.',
    h1: 'Why you keep losing on time, and how to stop',
    intro: 'Most players who flag in blitz don’t lack speed. They spend too long on a few ordinary moves early on, then have to play the decisive phase with seconds left. The fix starts with seeing where your time actually goes.',
    sections: [
      { h: 'Measure it first', p: [
        'Compare your score in games where your clock dropped under 10 seconds with games where it didn’t. In our example report, a real blitz player scores 33% once their clock drops under 10 seconds and 63% when it doesn’t: the same player, the same openings, a completely different result.',
        'Chess Coach reads the clock time recorded on every move of your games, so it can show this split for your own history, and which moves you spent the most time on.',
      ] },
      { h: 'Rules that work', p: [
        'In blitz: below one minute, play simple, safe moves; above it, no single think longer than 15 seconds unless the position has checks or captures.',
        'In rapid: keep at least two minutes for your last 20 moves, and cap any single think at about 90 seconds unless something forcing is on the board.',
        'Save long thinks for the moves that deserve them: when the position changes character, when there is a tactic in the air, or when you are deciding a plan. Routine recaptures and developing moves should be fast.',
      ] },
      { h: 'Train the speed you lack', p: [
        'Fast pattern recognition is what lets you move quickly without blundering. Short timed puzzle rounds, 15 seconds each on easier positions, train exactly that.',
      ] },
    ],
    faq: [
      { q: 'Is it better to resign than flag?', a: 'Neither: the goal is to reach the end with time to play. If you are often flagging in winning positions, your clock management is costing you more points than your openings.' },
      { q: 'Does increment change anything?', a: 'Yes, it softens the problem but rarely removes it. The same habit of spending too long early shows up in increment games as poor late-game moves.' },
    ],
    cta: 'See my clock habits',
  },
  {
    slug: 'how-to-stop-blundering',
    title: 'How to stop blundering pieces in chess: a 3-second safety check',
    description: 'Most blunders are pieces left undefended or threats not noticed. A short safety check before every move, and practice on your own past mistakes, cut them down fast.',
    h1: 'How to stop blundering pieces',
    intro: 'Most blunders below master level are not deep tactical oversights. A piece is left undefended, a check is missed, or the opponent’s last move created a threat nobody looked at. These are habits, and habits can be trained.',
    sections: [
      { h: 'The 3-second safety check', p: [
        'Before you move, ask three questions: What did their last move change? Which of my pieces will be undefended after my move? What are their checks and captures?',
        'It sounds slow, but with practice it takes a few seconds, and it catches most one-move blunders.',
      ] },
      { h: 'Practice on your own mistakes', p: [
        'Generic puzzles train patterns in general. Your own blunders show which patterns you personally miss. Replaying the positions where you went wrong, until you find the right move without thinking, is the fastest way to stop repeating them.',
        'Chess Coach finds those positions in your games, checks them with Stockfish, and turns them into cards that come back at growing intervals.',
      ] },
    ],
    faq: [
      { q: 'How many blunders per game is normal?', a: 'It depends on rating and time control. What matters is your trend: track blunders per game over a few weeks of play.' },
      { q: 'Should I play slower time controls?', a: 'Slower games give the safety check time to become automatic. Many players improve fastest by mixing rapid games with their usual blitz.' },
    ],
    cta: 'Find my blunders',
  },
  {
    slug: 'scout-a-chess-opponent',
    title: 'How to prepare for a chess opponent from their public games',
    description: 'Before a league match or tournament game, look at your opponent’s public games: their openings by color, where they score badly, and how they handle a low clock.',
    h1: 'How to prepare for an opponent from their games',
    intro: 'If your opponent plays online, their public games say a lot: which openings they choose with each color, which ones score badly for them, and whether they struggle when their clock runs low.',
    sections: [
      { h: 'What to look for', p: [
        'Their openings by color, with how often they play each and how they score in it. A line they play often and score poorly in is where to steer the game.',
        'How their games end: a high share of losses on time suggests keeping the position complicated and the game long.',
        'Their best weapon: the opening they score highest with. Know your answer to it before the game.',
      ] },
      { h: 'Keep it fair', p: [
        'Preparation from public games is normal at every level. It describes habits in games, not the person, and it tells you nothing they couldn’t see about you.',
      ] },
    ],
    faq: [
      { q: 'How many games do I need?', a: 'A few dozen in the time control you will play is enough to see their main openings. Openings played fewer than five times say little.' },
    ],
    cta: 'Scout an opponent',
  },
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const shell = (title: string, description: string, canonical: string | null, body: string) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n` : ''}<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="article">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/learn/learn.css">
</head>
<body>
<header class="top"><div class="wrap"><a class="brand" href="/">Chess Coach</a><nav><a href="/learn/">Guides</a></nav></div></header>
<main class="wrap">
${body}
</main>
<footer class="foot"><div class="wrap"><a href="/">Chess Coach</a> · <a href="/learn/">Guides</a> · <a href="/#privacy">Privacy</a> · Not affiliated with chess.com or Lichess.</div></footer>
</body>
</html>
`;

/** CTA target: the scout guide opens Scout; every other guide opens the start page. */
const ctaHref = (p: SeoPage) => (p.slug === 'scout-a-chess-opponent' ? '/#scout' : '/');

export function renderPage(p: SeoPage, site: string | null): string {
  const body = `<article>
<h1>${esc(p.h1)}</h1>
<p class="lead">${esc(p.intro)}</p>
<p><a class="btn" href="${ctaHref(p)}">${esc(p.cta)}</a></p>
${p.sections.map((s) => `<h2>${esc(s.h)}</h2>\n${s.p.map((x) => `<p>${esc(x)}</p>`).join('\n')}`).join('\n')}
<h2>Questions</h2>
${p.faq.map((f) => `<h3>${esc(f.q)}</h3>\n<p>${esc(f.a)}</p>`).join('\n')}
<p class="small">Free, no sign-up. Runs in your browser; your games never pass through a server of ours.</p>
</article>`;
  return shell(p.title, p.description, site ? `${site}/learn/${p.slug}.html` : null, body);
}

export function renderIndex(pages: readonly SeoPage[], site: string | null): string {
  const body = `<h1>Chess Coach guides</h1>
<p class="lead">Short answers to the questions players ask most, and how to check them against your own games.</p>
<ul class="guides">${pages.map((p) => `<li><a href="/learn/${p.slug}.html">${esc(p.h1)}</a><span>${esc(p.description)}</span></li>`).join('')}</ul>`;
  return shell('Chess Coach guides: clock habits, blunders, game review', 'Guides for chess.com and Lichess players: free game review, losing on time, blunders, and preparing for an opponent.', site ? `${site}/learn/` : null, body);
}

export function renderSitemap(pages: readonly SeoPage[], site: string): string {
  const urls = [`${site}/`, `${site}/learn/`, ...pages.map((p) => `${site}/learn/${p.slug}.html`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
}

export const LEARN_CSS = `:root{color-scheme:dark;--bg:#312e2b;--panel:#262421;--line:#4b4847;--ink:#f4f2ec;--mut:#c3c2c1;--acc:#81b64c;--acc-hi:#95c760;--acc-sh:#45753c;--on-acc:#1a2412;--lt:#ebecd0}
*{box-sizing:border-box}
html,body{background:var(--bg);margin:0;color:var(--ink);font:400 18px/1.6 'Segoe UI',system-ui,-apple-system,sans-serif}
.wrap{max-width:720px;margin:0 auto;padding:0 20px}
.top{border-bottom:1px solid var(--line)}
.top .wrap{display:flex;justify-content:space-between;align-items:center;min-height:64px}
.brand{font-weight:800;font-size:19px;color:var(--ink);text-decoration:none}
a{color:var(--lt);text-underline-offset:3px}
nav a{display:inline-flex;align-items:center;min-height:44px}
h1{font-size:clamp(32px,6vw,48px);line-height:1.08;margin:40px 0 16px;letter-spacing:-.01em}
h2{font-size:26px;line-height:1.2;margin:36px 0 10px}
h3{font-size:19px;margin:22px 0 6px}
p{margin:0 0 14px;max-width:66ch}
.lead{font-size:20px;color:var(--mut)}
.small{font-size:15px;color:var(--mut)}
.btn{display:inline-flex;align-items:center;min-height:52px;padding:0 22px;border-radius:8px;background:var(--acc);color:var(--on-acc);font-weight:700;text-decoration:none;box-shadow:0 4px 0 var(--acc-sh);transition:background 150ms ease}
.btn:hover{background:var(--acc-hi)}
.guides{list-style:none;padding:0;display:grid;gap:18px}
.guides a{font-weight:700;font-size:20px;display:inline-flex;min-height:44px;align-items:center}
.guides span{display:block;color:var(--mut)}
.foot{border-top:1px solid var(--line);margin-top:56px;padding:20px 0;font-size:15px;color:var(--mut)}
.foot a{display:inline-flex;min-height:44px;align-items:center}
`;
