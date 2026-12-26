/**
 * Sharing a report: a link that opens the same player's report ("#p/lichess/EricRosen"; their games are public),
 * and a 1200×630 card image in the report's own look (the clock face with their two scores).
 */
import type { Source } from '../types';
import { checkUsername } from '../ingest/common';

const SITE_NAME: Record<Source, string> = { chesscom: 'chess.com', lichess: 'Lichess' };

/** "#p/<site>/<name>" opens that player's report; "#p/<site>/<name>/wrapped" their year in chess. */
export function parseShareHash(hash: string): { site: Source; name: string; wrapped?: true } | null {
  const m = /^#p\/(chesscom|lichess)\/([^/?#]+)(\/wrapped)?$/.exec(hash);
  if (!m) return null;
  try {
    const out = { site: m[1] as Source, name: checkUsername(decodeURIComponent(m[2])) };
    return m[3] ? { ...out, wrapped: true } : out;
  } catch {
    return null;
  }
}

export function shareUrl(origin: string, site: Source, name: string, wrapped = false): string {
  return `${origin}/#p/${site}/${encodeURIComponent(name)}${wrapped ? '/wrapped' : ''}`;
}

export interface CardInput {
  name: string;
  site: Source;
  timeClass: string;
  /** score % under 10 s and with time; null when the clock data isn't there */
  low: number | null;
  notLow: number | null;
  games: number;
  headline: string;
}

export interface CardLines {
  headline: string;
  big: [string, string] | null;
  caption: string;
  who: string;
  site: string;
}

export function cardLines(c: CardInput): CardLines {
  const big = c.low !== null && c.notLow !== null ? [`${Math.round(c.low)}%`, `${Math.round(c.notLow)}%`] as [string, string] : null;
  return {
    headline: c.headline,
    big,
    caption: big
      ? `${c.timeClass} score under 10 seconds vs with time · ${c.games.toLocaleString('en-US')} games`
      : `${c.games.toLocaleString('en-US')} games`,
    who: c.name,
    site: SITE_NAME[c.site],
  };
}

// ---------------------------------------------------------------- drawing (browser only)

const W = 1200, H = 630;
export const C = { bg: '#312e2b', ink: '#f4f2ec', mut: '#c3c2c1', caseBg: '#191816', glass: '#c5cbb0', seg: '#1c1e16', lose: '#5c130b', red: '#fa412d', lt: '#ebecd0', dk: '#739552' };
export const DISPLAY = '"Archivo Variable", "Arial Narrow", sans-serif';
export const BODY = '"Atkinson Hyperlegible Next Variable", system-ui, sans-serif';

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** The app's mark: a 2×2 board corner and the name, top-left at (x, y). */
export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = C.lt; ctx.fillRect(x, y, 18, 18); ctx.fillRect(x + 18, y + 18, 18, 18);
  ctx.fillStyle = C.dk; ctx.fillRect(x + 18, y, 18, 18); ctx.fillRect(x, y + 18, 18, 18);
  ctx.fillStyle = C.ink;
  ctx.font = `800 26px ${DISPLAY}`;
  ctx.fillText('Chess Coach', x + 52, y + 27);
}

/** The card as a PNG. Waits for the report's fonts so the image matches the page. */
export async function drawCard(l: CardLines, host: string): Promise<Blob> {
  await Promise.all([
    document.fonts.load(`820 60px ${DISPLAY}`), document.fonts.load(`700 30px ${BODY}`), document.fonts.load('700 120px "DSEG7"'),
  ]).catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  drawMark(ctx, 64, 56);

  // headline, left, in the report's wide display cut where the canvas supports font-stretch
  const textW = l.big ? 560 : 1000;
  const wide = 'fontStretch' in ctx;
  if (wide) (ctx as CanvasRenderingContext2D & { fontStretch: string }).fontStretch = 'expanded';
  ctx.font = `820 ${l.big ? 52 : 64}px ${DISPLAY}`;
  const lines = wrap(ctx, l.headline, textW).slice(0, 4);
  ctx.fillStyle = C.ink;
  lines.forEach((t, i) => ctx.fillText(t, 64, 190 + i * (l.big ? 62 : 72)));
  if (wide) (ctx as CanvasRenderingContext2D & { fontStretch: string }).fontStretch = 'normal';

  // the clock, right
  if (l.big) {
    const x = 680, y = 150, w = 456, h = 280;
    roundRect(ctx, x, y, w, h, 22, C.caseBg);
    const sideW = (w - 48) / 2;
    l.big.forEach((v, i) => {
      const sx = x + 16 + i * (sideW + 16), sy = y + 16;
      roundRect(ctx, sx, sy, sideW, h - 32 - 44, 10, C.glass);
      ctx.fillStyle = C.seg;
      ctx.font = `700 20px ${BODY}`;
      ctx.fillText(i === 0 ? 'Under 10 s' : 'With time', sx + 18, sy + 34);
      ctx.font = '700 96px "DSEG7", monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(28,30,22,0.08)';
      ctx.fillText('88', sx + sideW - 18, sy + 160);
      ctx.fillStyle = i === 0 ? C.lose : C.seg;
      ctx.fillText(v.replace('%', ''), sx + sideW - 18, sy + 160);
      ctx.font = `700 18px ${BODY}`;
      ctx.fillText('% score', sx + sideW - 18, sy + 192);
      ctx.textAlign = 'left';
    });
    // the flag on the losing side
    ctx.fillStyle = C.red;
    ctx.beginPath();
    ctx.moveTo(x + 16 + sideW - 42, y + 32); ctx.lineTo(x + 16 + sideW - 18, y + 32); ctx.lineTo(x + 16 + sideW - 26, y + 42); ctx.lineTo(x + 16 + sideW - 18, y + 52); ctx.lineTo(x + 16 + sideW - 42, y + 52);
    ctx.fill();
    ctx.fillStyle = C.mut;
    ctx.font = `400 16px ${BODY}`;
    ctx.fillText(l.caption, x + 18, y + h - 16, w - 36);
  } else {
    ctx.fillStyle = C.mut;
    ctx.font = `400 26px ${BODY}`;
    ctx.fillText(l.caption, 64, 470);
  }

  // footer: whose report, and where to get your own
  ctx.fillStyle = C.mut;
  ctx.font = `700 24px ${BODY}`;
  ctx.fillText(`${l.who} · ${l.site}`, 64, H - 60);
  ctx.textAlign = 'right';
  ctx.font = `400 22px ${BODY}`;
  ctx.fillText(`Find yours at ${host}`, W - 64, H - 60);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card'))), 'image/png'));
}

/** The report's card, with a link that opens this player's report. */
export async function shareReport(l: CardLines, site: Source, name: string): Promise<string> {
  const url = shareUrl(location.origin, site, name);
  const blob = await drawCard(l, location.host);
  return shareImage(blob, `chess-coach-${name}.png`, { title: 'My Chess Coach report', text: l.headline, url }, 'your report');
}

/**
 * Share an image with the system sheet when the browser can share files (phones); otherwise download it and copy
 * the link. Returns a sentence saying what happened, for a toast ('' when the person cancelled).
 */
export async function shareImage(blob: Blob, filename: string, d: { title: string; text: string; url: string }, what: string): Promise<string> {
  const file = new File([blob], filename, { type: 'image/png' });
  const data = { files: [file], ...d };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return 'Shared.';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return '';
      // fall through to download
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  try {
    await navigator.clipboard.writeText(d.url);
    return `Image downloaded, and the link to ${what} is copied.`;
  } catch {
    return `Image downloaded. Link to ${what}: ${d.url}`;
  }
}

/** The challenge text: your leak, and an invitation to find theirs. Links to the start page, not to your report. */
export function challengeText(headline: string): string {
  return `My biggest chess leak: “${headline.replace(/[.!]$/, '')}”. Find yours, free, from your own games:`;
}

/** "Challenge a friend": the system share sheet with text and the start page, else copy both. */
export async function shareChallenge(headline: string): Promise<string> {
  const d = { title: 'Find your chess habits', text: challengeText(headline), url: `${location.origin}/` };
  if (navigator.share) {
    try {
      await navigator.share(d);
      return 'Shared.';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return '';
    }
  }
  try {
    await navigator.clipboard.writeText(`${d.text} ${d.url}`);
    return 'Challenge copied. Paste it to a friend.';
  } catch {
    return `Send this to a friend: ${d.url}`;
  }
}
