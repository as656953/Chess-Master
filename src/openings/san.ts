/** "1. e4 c6 2. d4 d5 3. e5" -> "e4 c6 d4 d5 e5" (shared by the build tool and the app). */
export function pgnToSanPath(pgn: string): string {
  return pgn
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
    .join(' ');
}
