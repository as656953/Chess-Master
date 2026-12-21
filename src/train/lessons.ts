/** Short lessons, one per habit. Each is shown with a position from the player's own games when one fits. */

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  /** habit ids (report/habits.ts) this lesson serves */
  habits: string[];
  /** tagger / puzzle themes this lesson serves; the first is drilled afterwards */
  themes: string[];
  /** the one sentence to remember */
  rule: string;
  body: string[];
}

export const LESSONS: Lesson[] = [
  {
    id: 'safety', title: 'The 3-second safety check', minutes: 3, habits: ['hanging'], themes: ['hangingPiece', 'fork'],
    rule: 'Before you let go of a piece: what can they capture, and what can they check?',
    body: [
      'Most games below 1500 are decided by a piece left where it can be taken. Not by deep tactics: by one-move captures.',
      'Before every move, look at the board from your opponent’s side for three seconds. List their checks, their captures, and anything your move stops defending.',
      'Do it especially when your move is a capture or a check. Those feel forcing, so we stop looking. Your own queen moves need the check most: a queen that lands on a square a knight or bishop covers is lost for that piece.',
      'The coach in the drills reminds you of the three questions on positions where they matter, until asking them is automatic.',
    ],
  },
  {
    id: 'discovered', title: 'Discovered attacks: watch the piece behind', minutes: 3, habits: ['hanging'], themes: ['discoveredAttack', 'pin'],
    rule: 'When their piece moves off a line, ask what the piece behind it now hits.',
    body: [
      'A discovered attack happens when one piece moves out of the way and opens a line for a bishop, rook or queen behind it. Two threats arrive at once, often a check plus an attack.',
      'The danger signal is simple: your king or queen on the same line as their long-range piece, with only one piece in between.',
      'When you see that alignment, move your king or queen off the line before it matters, or make sure the piece in between can’t move with tempo.',
      'The same pattern wins games for you: line your bishop or rook up with their king or queen, and look for a move of the blocking piece that comes with a threat.',
    ],
  },
  {
    id: 'punish', title: 'When they blunder: what changed?', minutes: 2, habits: ['punish'], themes: ['hangingPiece', 'crushing'],
    rule: 'After every opponent move, ask: what did that move stop defending?',
    body: [
      'Opponents at every level leave pieces hanging. The players who climb are the ones who notice.',
      'After each of their moves, take one breath and ask what changed: which square they left, which piece no longer guards something, which line just opened.',
      'If something is undefended, check whether taking it is safe (do your own safety check), then take it. Free material wins blitz games.',
    ],
  },
  {
    id: 'convert', title: 'Converting a winning position', minutes: 3, habits: ['conversion'], themes: ['crushing', 'rookEndgame'],
    rule: 'When you’re winning, make the game simpler, not sharper.',
    body: [
      'Being +3 is not winning yet. Positions get thrown when the winning side keeps attacking and leaves its own king or pieces loose.',
      'At +3 or more: trade pieces, especially queens. Every trade makes your extra material count for more and gives your opponent fewer tricks.',
      'Keep your king safe and your pieces defended. Then push a passed pawn or walk your king in. Slow and sure beats fast and flashy.',
      'Under time pressure, the simplest safe move is always good enough. You don’t need the best move, you need a move that keeps the advantage.',
    ],
  },
  {
    id: 'clock', title: 'Managing the clock', minutes: 2, habits: ['clock'], themes: ['mateIn1', 'hangingPiece'],
    rule: 'Spend time on the critical moves, not on the obvious ones, and never let the clock decide.',
    body: [
      'If your results fall off a cliff when your clock gets low, the problem usually started 15 moves earlier: long thinks on moves that didn’t need it.',
      'Play recaptures, forced replies and familiar opening moves fast. Save your thinking for captures, checks, and the moment the position changes character.',
      'Set yourself a budget per move and keep a reserve for the endgame. In 3+2, never let a single think go past 15 seconds unless it’s a forcing sequence.',
      'Speed rounds train the other half: recognising simple tactics instantly, so low-clock moves stay safe.',
    ],
  },
  {
    id: 'think', title: 'Which moves deserve your time?', minutes: 3, habits: ['think'], themes: ['defensiveMove', 'intermezzo'],
    rule: 'Spend your clock where only one move holds. Play the obvious moves fast.',
    body: [
      'Most moves in a game are routine: a recapture, a developing move, the only reply to a check. Almost anything sensible works, and thinking hard there just burns clock.',
      'A few moves in every game are critical: only one move keeps the balance and the rest lose. Those are the moves that decide games, and they are the ones club players tend to play quickly.',
      'The signals: a capture, a check or a threat on the board (theirs or yours), a pawn break, a moment where the position is about to open. When you see one, stop and look for their best reply before you move.',
      'Your report shows how your time split between the two. The “Pause or play?” drill trains the recognition with your own positions.',
    ],
  },
  {
    id: 'endgame', title: 'King and pawn basics: the opposition', minutes: 3, habits: ['endgame'], themes: ['pawnEndgame'],
    rule: 'In king and pawn endings, the king goes first and the pawn follows.',
    body: [
      'The kings stand in opposition when they face each other with one square between them. The side not to move must give way.',
      'With your king in front of your pawn, take the opposition and you can usually escort the pawn to promotion. With your king behind it, you usually can’t.',
      'Your king on the sixth rank in front of the pawn wins whoever is to move. The Endgame essentials drill starts from exactly that position.',
    ],
  },
];

/** Lessons ordered by the player's top habits, then by the themes of their own mistakes. */
export function lessonsFor(habitIds: readonly string[], themes: readonly string[]): Lesson[] {
  const score = (l: Lesson) => {
    const h = habitIds.findIndex((id) => l.habits.includes(id));
    const t = themes.findIndex((th) => l.themes.includes(th));
    // habits rank first; a theme only lifts lessons no habit asked for; ties keep curriculum order
    return h >= 0 ? 100 - h * 10 : t >= 0 ? 50 - t : 0;
  };
  return [...LESSONS].sort((a, b) => score(b) - score(a));
}
