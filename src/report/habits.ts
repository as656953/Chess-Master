/**
 * Rule-based coaching: turn the numbers into the three habits costing the most points.
 * Each candidate gets a severity = estimated share of game-points lost to it, so
 * candidates are comparable. Every sentence quotes the player's own numbers.
 */
import type { History } from '../stats/history';
import type { Color } from '../types';
import type { Patterns } from '../engine/patterns';
import { thinkSignal, type ThinkProfile } from '../stats/think';
import { stopRule, type StopRule } from '../stats/stoprule';

export type HabitId = 'clock' | 'think' | 'hanging' | 'conversion' | 'punish' | 'opening' | 'tilt' | 'endgame';

export interface Habit {
  id: HabitId;
  title: string;
  body: string;
  /** one short drill for the 2-week plan */
  drill: string;
  severity: number;
  /** the one number that proves it, shown large on the report */
  figure?: { value: string; label: string };
  /** for the opening habit: the line to repair */
  opening?: { name: string; color: Color };
}

const MIN_OPENING_GAMES = 25;

/** A concrete clock rule per time class. */
const CLOCK_RULES: Record<string, string> = {
  ultraBullet: 'Premove in simple positions and never stop to calculate: speed is the whole game.',
  bullet: 'Never think longer than 3 seconds. Below 15 seconds, premove recaptures and keep the position simple.',
  blitz: 'Below one minute, play simple safe moves; above it, no single think longer than 15 seconds unless it\'s checks or captures.',
  rapid: 'Keep at least 2 minutes for the last 20 moves. No single think longer than 90 seconds unless it\'s checks or captures.',
  classical: 'Budget your time: aim to reach move 30 with a third of your clock left.',
};

const pct = (x: number) => `${Math.round(x)}%`;
const NUM: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three' };

/** "After 2 losses in a row you score 34%, against 52% when you're not on a losing streak." */
export function stopRuleText(r: StopRule): string {
  const streak = r.afterLosses === 1 ? 'a loss' : `${r.afterLosses}${r.afterLosses === 3 ? ' or more' : ''} losses in a row`;
  const cap = r.sessionCap ? ` Long sessions hurt too: from game ${r.sessionCap.from.split(/[-+]/)[0]} of a session you score ${pct(r.sessionCap.score)}, against ${pct(r.sessionCap.fresh)} in your first three.` : '';
  return `After ${streak} you score ${pct(r.scoreAfter)}, against ${pct(r.baseline)} when you’re not on a losing streak (${r.games} games).${cap}`;
}

export function pickHabits(h: History, p: Omit<Patterns, 'worst'> | null, max = 3, think: ThinkProfile | null = null): Habit[] {
  const out: Habit[] = [];
  const sig = think ? thinkSignal(think) : null;
  if (think && sig && p?.games) {
    out.push({
      id: 'think',
      title: 'Slow down when it matters',
      body: `${pct((100 * think.fastCritical) / Math.max(1, think.timedCritical))} of the moments where only one move held got less than ${think.fast} seconds from you, and you went wrong in ${pct(sig.fastRate * 100)} of those, against ${pct(sig.slowRate * 100)} when you took your time. Save your thinking for positions with checks, captures and threats on the board, and play the obvious moves fast.`,
      drill: 'Play “Pause or play?” in the Train tab three times a week: your own positions, some critical, some routine.',
      severity: (think.fastCriticalErrors / p.games) * 0.5,
      figure: { value: pct((100 * think.fastCritical) / Math.max(1, think.timedCritical)), label: `of your only-move moments got under ${think.fast} s` },
    });
  }
  const tt = h.timeTrouble[h.mainTimeClass];
  if (tt && tt.hitUnder10s >= 10 && tt.scoreWhenNot - tt.scoreWhenLow >= 10) {
    const lost = (tt.hitUnder10s * (tt.scoreWhenNot - tt.scoreWhenLow)) / 100 / tt.games;
    const timeouts = h.lossHow.find(([k]) => k === 'timeout')?.[1] ?? 0;
    out.push({
      id: 'clock',
      title: 'A clock rule',
      body: `In ${h.mainTimeClass} you score ${pct(tt.scoreWhenLow)} once your clock drops under 10 seconds, and ${pct(tt.scoreWhenNot)} when it doesn't. That happens in ${pct(tt.share * 100)} of your games${timeouts ? `. ${Object.keys(h.byTimeClass).length > 1 ? 'Across all time controls, you' : 'You'} lost ${timeouts} games on time` : ''}. ${CLOCK_RULES[h.mainTimeClass] ?? CLOCK_RULES.blitz}`,
      drill: 'Before each game, say your clock rule once. Play your first two games of the day at a slower time control.',
      // Measured on the whole history (the most reliable sample) and usually the root cause of the
      // engine-found habits (blunders cluster under 2:00), so a strong clock effect always leads.
      severity: tt.share >= 0.15 && tt.scoreWhenNot - tt.scoreWhenLow >= 15 ? Math.max(lost, 1) : lost,
      figure: { value: `−${Math.round(tt.scoreWhenNot - tt.scoreWhenLow)}`, label: 'points of score once under 10 s' },
    });
  }

  if (p && p.games) {
    if (p.gamesWithHungPiece) {
      const big = (p.blundersAllowingCapture.queen ?? 0) + (p.blundersAllowingCapture.rook ?? 0);
      out.push({
        id: 'hanging',
        title: 'The 3-second safety check',
        body: `In ${p.gamesWithHungPiece} of your last ${p.games} games you left a piece where it could be taken${big ? ` (${big} times it was a rook or queen)` : ''}. Before every move, ask: can this piece be captured, and is it on a line with an enemy piece behind one of mine?`,
        drill: '10 minutes a day of puzzles themed “hanging piece” and “discovered attack”.',
        severity: (p.gamesWithHungPiece / p.games) * 0.75,
        figure: { value: `${p.gamesWithHungPiece}/${p.games}`, label: 'recent games with a piece left hanging' },
      });
    }
    if (p.thrown) {
      out.push({
        id: 'conversion',
        title: 'When winning, simplify',
        body: `${p.thrown} of your last ${p.games} games were won positions (+3 or better) that you didn't win. At +3, trade pieces, especially queens, keep your king safe and push passed pawns. Don't hunt for mate.`,
        drill: 'Twice a week, replay one of your won-but-not-won positions against the computer until you convert it.',
        severity: (p.thrown / p.games) * 0.6,
        figure: { value: String(p.thrown), label: `won positions not won, last ${p.games} games` },
      });
    }
    if (p.oppBlunders >= 10 && p.missedPunish / p.oppBlunders >= 0.25) {
      out.push({
        id: 'punish',
        title: 'Punish their mistakes',
        body: `Your opponents blundered ${p.oppBlunders} times and you answered ${p.missedPunish} of those (${pct((100 * p.missedPunish) / p.oppBlunders)}) with a mistake of your own. After every opponent move, ask: what did that move leave undefended?`,
        drill: 'In every game this week, pause one second after each opponent move and name what changed.',
        // counted per move, not per game, and overlaps the other habits: weight it low
        severity: Math.min(1, p.missedPunish / p.games) * 0.1,
        figure: { value: pct((100 * p.missedPunish) / p.oppBlunders), label: 'of their blunders went unpunished' },
      });
    }
    const eg = p.byPhase.endgame, mg = p.byPhase.middlegame;
    if (eg && mg && eg.moves >= 100 && eg.blunderRate > mg.blunderRate * 1.3) {
      out.push({
        id: 'endgame',
        title: 'Endgame technique',
        body: `You blunder ${eg.blunderRate.toFixed(1)} times per 100 endgame moves, against ${mg.blunderRate.toFixed(1)} in the middlegame. King activity and passed pawns decide endgames: bring the king in first.`,
        drill: 'Three basic endgames a week (king and pawn, rook endings) on Lichess practice.',
        severity: (eg.blunders / p.games) * 0.3,
        figure: { value: eg.blunderRate.toFixed(1), label: 'blunders per 100 endgame moves' },
      });
    }
  }

  const weak = h.openings.filter((o) => o.n >= MIN_OPENING_GAMES && o.score < 45).sort((a, b) => a.score - b.score)[0];
  if (weak) {
    out.push({
      id: 'opening',
      title: `Repair the ${weak.name}`,
      body: `As ${weak.color} in the ${weak.name} you score ${pct(weak.score)} over ${weak.n} games. Learn one solid plan for it, or switch to a line you score better in.`,
      drill: `Watch one short video on the ${weak.name} and play it in your next five games.`,
      severity: (((50 - weak.score) / 100) * weak.n) / h.total,
      figure: { value: pct(weak.score), label: `as ${weak.color} in ${weak.n} games` },
      opening: { name: weak.name, color: weak.color },
    });
  }

  const { afterLoss, afterWin } = h.tilt;
  const rule = h.sessions ? stopRule(h.sessions) : null;
  if (afterLoss.n >= 30 && afterWin.score - afterLoss.score >= 8) {
    const k = rule?.afterLosses ?? 2;
    out.push({
      id: 'tilt',
      title: `Stop after ${k === 1 ? 'a loss' : `${NUM[k]} losses`}`,
      body: rule
        ? `${stopRuleText(rule)} Right after a win you score ${pct(afterWin.score)}.`
        : `Right after a loss you score ${pct(afterLoss.score)}; right after a win, ${pct(afterWin.score)}. Two losses in a row means a 10-minute break.`,
      drill: `Set a rule: ${k === 1 ? 'a loss' : `${NUM[k]} losses in a row`} ends the session.`,
      severity: (((afterWin.score - afterLoss.score) / 100) * afterLoss.n) / h.total,
      figure: { value: pct(rule?.scoreAfter ?? afterLoss.score), label: rule ? `score after ${rule.afterLosses === 1 ? 'a loss' : `${rule.afterLosses} losses in a row`}` : 'score right after a loss' },
    });
  }

  return out.sort((a, b) => b.severity - a.severity).slice(0, max);
}

const HEADLINES: Record<HabitId, string> = {
  clock: 'You don’t lose to better players. You lose to your clock.',
  think: 'You play the moves that matter as fast as the ones that don’t.',
  hanging: 'Your games are decided by pieces left hanging.',
  conversion: 'You get winning positions. The problem is finishing them.',
  punish: 'Your opponents give you chances you don’t take.',
  opening: 'One opening is costing you more than the rest.',
  tilt: 'Your results drop right after a loss.',
  endgame: 'Your endgames are giving points away.',
};

export function headline(habits: readonly Habit[]): string {
  return habits[0] ? HEADLINES[habits[0].id] : 'Here’s how you play, in numbers.';
}
