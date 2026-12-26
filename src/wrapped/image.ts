/** One Wrapped card as a 1080×1350 PNG (4:5 portrait: fits Instagram, X and Reddit feeds), in the app's look. */
import type { WrappedCard } from './stats';
import { BODY, C, DISPLAY, drawMark, wrap } from '../report/share';

const W = 1080, H = 1350, PAD = 72, TEXT_W = W - PAD * 2;
const TONE: Record<WrappedCard['tone'], string> = { neutral: C.ink, strength: '#26c2a3', leak: C.red };

type WideCtx = CanvasRenderingContext2D & { fontStretch?: string };

/** The largest display size (down to a floor) at which the figure fits on at most two lines. */
function fitBig(ctx: WideCtx, text: string): { size: number; lines: string[] } {
  for (let size = 220; size >= 72; size -= 8) {
    ctx.font = `820 ${size}px ${DISPLAY}`;
    const lines = wrap(ctx, text, TEXT_W);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= TEXT_W)) return { size, lines };
  }
  ctx.font = `820 72px ${DISPLAY}`;
  return { size: 72, lines: wrap(ctx, text, TEXT_W).slice(0, 3) };
}

export async function drawWrappedCard(card: WrappedCard, who: string, site: string, host: string): Promise<Blob> {
  await Promise.all([document.fonts.load(`820 120px ${DISPLAY}`), document.fonts.load(`700 40px ${BODY}`)]).catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d') as WideCtx | null;
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  drawMark(ctx, PAD, 72);

  let y = 360;
  ctx.fillStyle = C.mut;
  ctx.font = `700 36px ${BODY}`;
  for (const l of wrap(ctx, card.eyebrow, TEXT_W)) { ctx.fillText(l, PAD, y); y += 48; }

  const wide = 'fontStretch' in ctx;
  if (wide) ctx.fontStretch = 'expanded';
  const big = fitBig(ctx, card.big);
  ctx.fillStyle = TONE[card.tone];
  y += big.size * 0.85;
  big.lines.forEach((l, i) => { if (i) y += big.size * 0.98; ctx.fillText(l, PAD, y); });
  if (wide) ctx.fontStretch = 'normal';

  y += 96;
  ctx.fillStyle = C.ink;
  ctx.font = `400 40px ${BODY}`;
  for (const l of wrap(ctx, card.line, TEXT_W).slice(0, 5)) { ctx.fillText(l, PAD, y); y += 56; }
  if (card.sub) {
    y += 16;
    ctx.fillStyle = C.mut;
    ctx.font = `700 32px ${BODY}`;
    for (const l of wrap(ctx, card.sub, TEXT_W).slice(0, 2)) { ctx.fillText(l, PAD, y); y += 44; }
  }

  ctx.fillStyle = C.mut;
  ctx.font = `700 30px ${BODY}`;
  ctx.fillText(`${who} · ${site}`, PAD, H - 120, TEXT_W);
  ctx.font = `400 28px ${BODY}`;
  ctx.fillText(`See your year at ${host}`, PAD, H - 72, TEXT_W);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card'))), 'image/png'));
}
