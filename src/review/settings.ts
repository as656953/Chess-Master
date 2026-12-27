import { getVolume, isMuted, play, setMuted, setVolume } from '../train/sound';
/** Board look, chosen once and used by every board in the app: piece set, square colours, coordinates. */

export interface BoardPrefs {
  /** one set today; the field stays so another commercially licensed set can be added */
  pieces: 'standard';
  theme: 'green' | 'brown' | 'blue';
  coords: boolean;
  /** how wide the game viewer's board is on a desktop screen */
  size: 'small' | 'medium' | 'large';
  /** whose key moments the game viewer steps through */
  moments: 'you' | 'opp' | 'both';
}

/** [light, dark] squares. Green is chess.com's; brown and blue are the classic alternatives. */
export const BOARD_THEMES: Record<BoardPrefs['theme'], [string, string]> = {
  green: ['#ebecd0', '#739552'],
  brown: ['#f0d9b5', '#b58863'],
  blue: ['#dee3e6', '#8ca2ad'],
};

/** max board width in the game viewer, per size */
export const BOARD_SIZES: Record<BoardPrefs['size'], number> = { small: 480, medium: 620, large: 780 };

export const DEFAULT_BOARD: BoardPrefs = { pieces: 'standard', theme: 'green', coords: true, size: 'medium', moments: 'you' };
const MOMENT_FILTERS: readonly BoardPrefs['moments'][] = ['you', 'opp', 'both'];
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
    // Staunty was removed (CC BY-NC-SA: non-commercial); anyone who chose it gets Standard
    pieces: DEFAULT_BOARD.pieces,
    theme: typeof o.theme === 'string' && o.theme in BOARD_THEMES ? (o.theme as BoardPrefs['theme']) : DEFAULT_BOARD.theme,
    coords: typeof o.coords === 'boolean' ? o.coords : DEFAULT_BOARD.coords,
    size: typeof o.size === 'string' && o.size in BOARD_SIZES ? (o.size as BoardPrefs['size']) : DEFAULT_BOARD.size,
    moments: MOMENT_FILTERS.includes(o.moments as BoardPrefs['moments']) ? (o.moments as BoardPrefs['moments']) : DEFAULT_BOARD.moments,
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

export function setMomentFilter(moments: BoardPrefs['moments']): void {
  saveBoardPrefs({ ...boardPrefs(), moments });
}

/** Square colours go through the --lt / --dk tokens, which every board reads. */
export function applyBoardPrefs(p: BoardPrefs = boardPrefs()): void {
  const [lt, dk] = BOARD_THEMES[p.theme];
  document.documentElement.style.setProperty('--lt', lt);
  document.documentElement.style.setProperty('--dk', dk);
  document.documentElement.style.setProperty('--vw-board', `${BOARD_SIZES[p.size]}px`);
}

export function pieceSprite(p: BoardPrefs = boardPrefs()): string {
  return `pieces/${p.pieces}.svg`;
}

export function settingsPanel(): string {
  const p = boardPrefs();
  const opt = (name: string, value: string, label: string, on: boolean) =>
    `<label class="seg-opt"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
  return `<fieldset class="seg"><legend>Board</legend>${(Object.keys(BOARD_THEMES) as BoardPrefs['theme'][]).map((t) =>
      opt('theme', t, `<i class="sw" style="background:linear-gradient(90deg, ${BOARD_THEMES[t][0]} 50%, ${BOARD_THEMES[t][1]} 50%)"></i>${t[0].toUpperCase()}${t.slice(1)}`, p.theme === t)).join('')}</fieldset>
    <fieldset class="seg size-set"><legend>Board size</legend>${(Object.keys(BOARD_SIZES) as BoardPrefs['size'][]).map((z) =>
      opt('size', z, `${z[0].toUpperCase()}${z.slice(1)}`, p.size === z)).join('')}</fieldset>
    <label class="check"><input type="checkbox" name="coords" ${p.coords ? 'checked' : ''}><span>Show coordinates</span></label>
    <fieldset class="seg sound-set"><legend>Sound</legend>
      <label class="check"><input type="checkbox" name="sound" ${isMuted() ? '' : 'checked'}><span>Board sounds</span></label>
      <label class="vol"><span>Volume</span><input type="range" name="volume" min="0" max="100" step="5" value="${Math.round(getVolume() * 100)}" aria-label="Volume"></label>
      <button type="button" class="ghost small-btn" data-sound-test>Test</button>
    </fieldset>`;
}

/** Gear icon for the buttons that open this panel. */
export const GEAR_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

/** Live-apply changes. Colours apply through the tokens; onRedraw runs only when pieces or coordinates change. */
export function bindSettings(el: HTMLElement, onRedraw: () => void): void {
  el.querySelector('[data-sound-test]')?.addEventListener('click', () => play('capture'));
  // the slider sets the volume as it moves; a soft click on release lets you hear the level
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'volume') setVolume(Number(t.value) / 100);
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'volume') { play('move'); return; }
    if (t.name === 'sound') { setMuted(!t.checked); if (t.checked) play('move'); return; }
    const picked = (n: string) => el.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value;
    const coords = el.querySelector<HTMLInputElement>('input[name="coords"]')?.checked;
    const prev = boardPrefs();
    // the panel only sets the board's look: keep everything else stored with it (the key-moment filter)
    const next = parseBoardPrefs(JSON.stringify({ ...prev, pieces: picked('pieces'), theme: picked('theme'), size: picked('size'), coords }));
    saveBoardPrefs(next);
    applyBoardPrefs(next);
    if (next.pieces !== prev.pieces || next.coords !== prev.coords) onRedraw();
  });
}
