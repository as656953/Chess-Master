/** Board look, chosen once and used by every board in the app: piece set, square colours, coordinates. */

export interface BoardPrefs {
  pieces: 'staunty' | 'standard';
  theme: 'green' | 'brown' | 'blue';
  coords: boolean;
}

/** [light, dark] squares. Green is chess.com's; brown and blue are the classic alternatives. */
export const BOARD_THEMES: Record<BoardPrefs['theme'], [string, string]> = {
  green: ['#ebecd0', '#739552'],
  brown: ['#f0d9b5', '#b58863'],
  blue: ['#dee3e6', '#8ca2ad'],
};

export const DEFAULT_BOARD: BoardPrefs = { pieces: 'staunty', theme: 'green', coords: true };
const KEY = 'cc:board';

/** Stored prefs may be from an older build or hand-edited: keep each field only if it's valid. */
export function parseBoardPrefs(raw: string | null): BoardPrefs {
  let o: Record<string, unknown> = {};
  try {
    const v = raw ? JSON.parse(raw) : {};
    if (v && typeof v === 'object') o = v;
  } catch {
    return { ...DEFAULT_BOARD };
  }
  return {
    pieces: o.pieces === 'standard' || o.pieces === 'staunty' ? o.pieces : DEFAULT_BOARD.pieces,
    theme: typeof o.theme === 'string' && o.theme in BOARD_THEMES ? (o.theme as BoardPrefs['theme']) : DEFAULT_BOARD.theme,
    coords: typeof o.coords === 'boolean' ? o.coords : DEFAULT_BOARD.coords,
  };
}

export function boardPrefs(): BoardPrefs {
  try {
    return parseBoardPrefs(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_BOARD };
  }
}

function saveBoardPrefs(p: BoardPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable: applies for this visit only */ }
}

/** Square colours go through the --lt / --dk tokens, which every board reads. */
export function applyBoardPrefs(p: BoardPrefs = boardPrefs()): void {
  const [lt, dk] = BOARD_THEMES[p.theme];
  document.documentElement.style.setProperty('--lt', lt);
  document.documentElement.style.setProperty('--dk', dk);
}

export function pieceSprite(p: BoardPrefs = boardPrefs()): string {
  return `pieces/${p.pieces}.svg`;
}

export function settingsPanel(): string {
  const p = boardPrefs();
  const opt = (name: string, value: string, label: string, on: boolean) =>
    `<label class="seg-opt"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
  return `<fieldset class="seg"><legend>Pieces</legend>${opt('pieces', 'staunty', 'Staunty', p.pieces === 'staunty')}${opt('pieces', 'standard', 'Standard', p.pieces === 'standard')}</fieldset>
    <fieldset class="seg"><legend>Board</legend>${(Object.keys(BOARD_THEMES) as BoardPrefs['theme'][]).map((t) =>
      opt('theme', t, `<i class="sw" style="background:linear-gradient(90deg, ${BOARD_THEMES[t][0]} 50%, ${BOARD_THEMES[t][1]} 50%)"></i>${t[0].toUpperCase()}${t.slice(1)}`, p.theme === t)).join('')}</fieldset>
    <label class="check"><input type="checkbox" name="coords" ${p.coords ? 'checked' : ''}><span>Show coordinates</span></label>`;
}

/** Live-apply changes. Colours apply through the tokens; onRedraw runs only when pieces or coordinates change. */
export function bindSettings(el: HTMLElement, onRedraw: () => void): void {
  el.addEventListener('change', () => {
    const picked = (n: string) => el.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value;
    const coords = el.querySelector<HTMLInputElement>('input[name="coords"]')?.checked;
    const next = parseBoardPrefs(JSON.stringify({ pieces: picked('pieces'), theme: picked('theme'), coords }));
    const prev = boardPrefs();
    saveBoardPrefs(next);
    applyBoardPrefs(next);
    if (next.pieces !== prev.pieces || next.coords !== prev.coords) onRedraw();
  });
}
