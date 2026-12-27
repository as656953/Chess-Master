/**
 * Share one key moment as an image: the position with the move played (red) and the engine's move (blue), what
 * happened in words, and where to find your own. 1200×630, in the report card's look.
 */
import type { Color } from '../types';
import { C, BODY, DISPLAY, drawMark, shareImage, wrap } from '../report/share';

export interface MomentCardInput {
  fen: string;
  orientation: Color;
  played: [string, string];
  best: [string, string] | null;
  title: string;
  lines: string[];
  who: string;
  site: string;
}

const FILES = 'abcdefgh';

/** The inside of the piece sprite (its symbols), so a standalone board SVG can `<use>` them. */
export function spriteInner(sprite: string): string {
  const body = sprite.replace(/<\?xml[^>]*\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const open = body.indexOf('>', body.indexOf('<svg'));
  const close = body.lastIndexOf('</svg>');
  return open > 0 && close > open ? body.slice(open + 1, close) : '';
}

const center = (sq: string, o: Color) => {
  const f = FILES.indexOf(sq[0]), r = Number(sq[1]) - 1;
  const x = o === 'white' ? f : 7 - f, y = o === 'white' ? 7 - r : r;
  return [x * 40 + 20, y * 40 + 20] as const;
};

function arrow(from: string, to: string, o: Color, color: string): string {
  const [x1, y1] = center(from, o), [x2, y2] = center(to, o);
  const a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1) - 10;
  const ex = x1 + Math.cos(a) * len, ey = y1 + Math.sin(a) * len;
  const head = (d: number) => `${ex + Math.cos(a + d) * -9},${ey + Math.sin(a + d) * -9}`;
  return `<g opacity="0.85"><line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${color}" stroke-width="6" stroke-linecap="round"/><polygon points="${x2 - Math.cos(a) * 4},${y2 - Math.sin(a) * 4} ${head(0.5)} ${head(-0.5)}" fill="${color}"/></g>`;
}

/** A standalone 320×320 board SVG: squares, the two moves' squares tinted, pieces, and arrows. */
export function boardSvg(fen: string, o: Color, played: [string, string], best: [string, string] | null, sprite: string): string {
  const rows = fen.split(' ')[0].split('/').map((r) => r.replace(/\d/g, (d) => '.'.repeat(Number(d))).split(''));
  const tint = new Map<string, string>([[played[0], 'rgba(250,65,45,.45)'], [played[1], 'rgba(250,65,45,.45)']]);
  if (best) { tint.set(best[0], 'rgba(60,130,220,.45)'); tint.set(best[1], 'rgba(60,130,220,.45)'); }
  const cells: string[] = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + (8 - r);
      const x = (o === 'white' ? f : 7 - f) * 40, y = (o === 'white' ? r : 7 - r) * 40;
      cells.push(`<rect x="${x}" y="${y}" width="40" height="40" fill="${(r + f) % 2 ? C.dk : C.lt}"/>`);
      const t = tint.get(sq);
      if (t) cells.push(`<rect x="${x}" y="${y}" width="40" height="40" fill="${t}"/>`);
      const pc = rows[r]?.[f] ?? '.';
      if (pc !== '.') cells.push(`<use href="#${pc === pc.toUpperCase() ? 'w' : 'b'}${pc.toLowerCase()}" x="${x}" y="${y}" width="40" height="40"/>`);
    }
  }
  const arrows = (best ? arrow(best[0], best[1], o, '#3c82dc') : '') + arrow(played[0], played[1], o, C.red);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 320 320" width="960" height="960"><defs>${spriteInner(sprite)}</defs>${cells.join('')}${arrows}</svg>`;
}

async function svgImage(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

const W = 1200, H = 630;

export async function drawMomentCard(m: MomentCardInput, spriteUrl: string, host: string): Promise<Blob> {
  const [sprite] = await Promise.all([
    fetch(spriteUrl).then((r) => { if (!r.ok) throw new Error(`Piece sprite ${r.status}`); return r.text(); }),
    document.fonts.load(`820 48px ${DISPLAY}`).catch(() => undefined),
    document.fonts.load(`400 26px ${BODY}`).catch(() => undefined),
  ]);
  const board = await svgImage(boardSvg(m.fen, m.orientation, m.played, m.best, sprite));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(board, 64, 64, 502, 502);

  const x = 620, textW = W - x - 64;
  drawMark(ctx, x, 64);
  ctx.fillStyle = C.ink;
  ctx.font = `820 46px ${DISPLAY}`;
  let y = 190;
  for (const t of wrap(ctx, m.title, textW).slice(0, 3)) { ctx.fillText(t, x, y); y += 54; }
  ctx.font = `400 26px ${BODY}`;
  ctx.fillStyle = C.mut;
  y += 12;
  for (const line of m.lines) for (const t of wrap(ctx, line, textW).slice(0, 3)) { ctx.fillText(t, x, y); y += 36; }
  ctx.font = `700 22px ${BODY}`;
  ctx.fillText(`${m.who} · ${m.site}`, x, H - 92);
  ctx.font = `400 22px ${BODY}`;
  ctx.fillText(`Find your moments at ${host}`, x, H - 60);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card'))), 'image/png'));
}

export async function shareMoment(m: MomentCardInput, spriteUrl: string, url: string): Promise<string> {
  const blob = await drawMomentCard(m, spriteUrl, location.host);
  return shareImage(blob, 'chess-coach-moment.png', { title: m.title, text: m.lines[0] ?? m.title, url }, 'Chess Coach');
}
