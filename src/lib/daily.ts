import { createRng } from './rng';
import { CATEGORIES, generateFresh, type Category, type Level, type Problem } from './problems';

/** Puzzle #1 was this day. Bump only if you want to renumber. */
const LAUNCH = Date.UTC(2026, 0, 1);
const DAY = 86_400_000;

/** Local calendar date as YYYY-MM-DD (the user's "today"). */
export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dateFromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function puzzleNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - LAUNCH) / DAY) + 1;
}

export function shiftKey(key: string, days: number): string {
  const d = dateFromKey(key);
  d.setDate(d.getDate() + days);
  return todayKey(d);
}

export function prettyDate(key: string): string {
  return dateFromKey(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/** Difficulty ramp for the 10 daily problems. */
export const DAILY_LEVELS: Level[] = [0, 0, 0, 1, 1, 1, 1, 2, 2, 2];

/**
 * Everyone gets the same 10 problems for a given date: the RNG is seeded from
 * the date string only, and categories rotate so every topic shows up.
 */
export function dailyProblems(key: string): Problem[] {
  const rng = createRng(`mental-math-daily:${key}`);
  const seen = new Set<string>();
  const cats: Category[] = [];
  while (cats.length < DAILY_LEVELS.length) {
    const order = [...CATEGORIES];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    cats.push(...order);
  }
  return DAILY_LEVELS.map((level, i) => generateFresh(rng, cats[i], level, seen));
}
