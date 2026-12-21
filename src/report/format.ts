/** Everything from an API or a user is text, never markup. */
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export const pawns = (cp: number) => {
  if (Math.abs(cp) >= 9000) return cp > 0 ? 'mate' : 'mated';
  return `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
};

export const int = (n: number) => n.toLocaleString('en-US');

export function monthYear(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function clockText(s: number | null): string {
  if (s === null) return '';
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}
