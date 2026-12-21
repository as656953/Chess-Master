/** Spaced repetition via ts-fsrs v6 (FSRS). Grades come from correctness and solve time, not self-rating. */
import { DefaultScheduler, Rating } from 'ts-fsrs';

/**
 * The fields we read; the rest of the scheduler's card travels along untouched (plain data,
 * safe for IndexedDB). ts-fsrs 6.0.1's typings for newCard() and review() disagree about FSRS-7's
 * `stabilityFast`, so the library is called through this wrapper only and the casts stay here.
 */
export interface SrsCard {
  dueAt: Date;
  lastReviewAt: Date | null;
  reps: number;
  lapses: number;
  stability: number;
  difficulty: number;
  [k: string]: unknown;
}

export const GRADE = { Again: Rating.Again, Hard: Rating.Hard, Good: Rating.Good, Easy: Rating.Easy } as const;
export type Grade = (typeof GRADE)[keyof typeof GRADE];

type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
let scheduler: Scheduler | null = null;
async function sched(): Promise<Scheduler> {
  scheduler ??= await DefaultScheduler();
  return scheduler;
}

/** Wrong = Again. Right: under 8s Easy, under 45s Good, slower Hard. */
export function gradeFor(correct: boolean, seconds: number): Grade {
  if (!correct) return GRADE.Again;
  if (seconds < 8) return GRADE.Easy;
  if (seconds < 45) return GRADE.Good;
  return GRADE.Hard;
}

export async function newSrsCard(now = new Date()): Promise<SrsCard> {
  return (await sched()).newCard({ now }) as unknown as SrsCard;
}

export async function reviewSrs(card: SrsCard, grade: Grade, now = new Date()): Promise<SrsCard> {
  const s = await sched();
  return s.review({ card: card as never, grade, now }).card as unknown as SrsCard;
}

export function isDue(card: SrsCard, now = new Date()): boolean {
  return new Date(card.dueAt).getTime() <= now.getTime();
}
