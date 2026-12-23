/** The weekly progress email, built from a synced training state. Pure: shared by the function and the tests. */

export interface WeeklyState {
  days: string[];
  deck: { srs: { dueAt: string | Date } }[];
  puzzles: { rating: number };
  progress?: { day: string; puzzleRating: number }[];
}

export interface WeeklyInput {
  player: string;
  state: WeeklyState;
  /** YYYY-MM-DD, the send day */
  today: string;
  siteUrl: string;
  unsubscribeUrl: string;
}

/** Same as LEGAL.supportEmail in src/legal.ts (edge functions can't import the app). */
const SUPPORT_EMAIL = 'as656953@gmail.com';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function daysBack(today: string, n: number): string {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export function weeklySummary(i: WeeklyInput) {
  const weekStart = daysBack(i.today, 6);
  const trained = new Set(i.state.days.filter((d) => d >= weekStart && d <= i.today)).size;
  const now = new Date(`${i.today}T23:59:59Z`).getTime();
  const due = i.state.deck.filter((c) => new Date(c.srs.dueAt).getTime() <= now).length;
  const before = (i.state.progress ?? []).filter((p) => p.day <= daysBack(i.today, 7)).at(-1)?.puzzleRating ?? null;
  const delta = before === null ? null : i.state.puzzles.rating - before;
  return { trained, due, rating: i.state.puzzles.rating, delta };
}

export function weeklyEmail(i: WeeklyInput): { subject: string; html: string; text: string } {
  const s = weeklySummary(i);
  const subject = s.trained
    ? `You trained ${s.trained} day${s.trained === 1 ? '' : 's'} this week${s.due ? `: ${s.due} card${s.due === 1 ? '' : 's'} due` : ''}`
    : `${s.due ? `${s.due} card${s.due === 1 ? '' : 's'} waiting` : 'Your week in chess'}: ten minutes keeps the streak alive`;
  const trend = s.delta === null ? '' : s.delta === 0 ? ' (no change this week)' : ` (${s.delta > 0 ? '+' : ''}${s.delta} this week)`;
  const lines = [
    `${s.trained} of 7 days trained.`,
    `${s.due} mistake card${s.due === 1 ? '' : 's'} due for review.`,
    `Puzzle rating ${s.rating}${trend}.`,
  ];
  const cta = `${i.siteUrl}/#train`;
  const html = `<!doctype html><html><body style="margin:0;background:#312e2b;font-family:Arial,sans-serif;color:#f4f2ec">
  <div style="max-width:520px;margin:0 auto;padding:28px 22px">
    <p style="font-size:13px;color:#c3c2c1;margin:0 0 6px">Chess Coach · ${esc(i.player)}</p>
    <h1 style="font-size:24px;line-height:1.2;margin:0 0 16px">${esc(subject)}</h1>
    ${lines.map((l) => `<p style="font-size:16px;margin:0 0 8px">${esc(l)}</p>`).join('')}
    <p style="margin:22px 0"><a href="${esc(cta)}" style="display:inline-block;background:#81b64c;color:#1a2412;font-weight:bold;text-decoration:none;padding:12px 20px;border-radius:8px">Start today’s training</a></p>
    <p style="font-size:12px;color:#a9a59d">You get this because you turned on the weekly email in Chess Coach. <a href="${esc(i.unsubscribeUrl)}" style="color:#c3c2c1">Unsubscribe</a> with one click. Questions: <a href="mailto:${SUPPORT_EMAIL}" style="color:#c3c2c1">${SUPPORT_EMAIL}</a></p>
  </div></body></html>`;
  const text = [`Chess Coach · ${i.player}`, '', subject, '', ...lines, '', `Start today’s training: ${cta}`, '', `Unsubscribe: ${i.unsubscribeUrl}`, `Questions: ${SUPPORT_EMAIL}`].join('\n');
  return { subject, html, text };
}
