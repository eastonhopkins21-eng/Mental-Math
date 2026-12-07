import type { Problem } from './problems';
import { shiftKey } from './daily';

export type Answer = {
  problem: Problem;
  given: string;
  correct: boolean;
  ms: number;
};

export type DailyRecord = {
  date: string;
  answers: Answer[];
  totalMs: number;
  finished: boolean;
};

export type Stats = {
  played: number;
  perfect: number;
  currentStreak: number;
  maxStreak: number;
  lastDate: string | null;
  totalMs: number;
  totalCorrect: number;
  /** distribution of scores 0..10 */
  dist: number[];
};

export type Settings = {
  theme: 'light' | 'dark';
  sound: boolean;
  autoSubmit: boolean;
  tricksOnMiss: boolean;
};

const K = {
  settings: 'mm:settings',
  stats: 'mm:stats',
  daily: (d: string) => `mm:daily:${d}`,
  best: 'mm:practice-best',
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled (private mode) — the game still works */
  }
}

// ── settings ──
export function loadSettings(): Settings {
  const prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
  return read<Settings>(K.settings, {
    theme: prefersDark ? 'dark' : 'light',
    sound: true,
    autoSubmit: true,
    tricksOnMiss: true,
  });
}
export const saveSettings = (s: Settings) => write(K.settings, s);

// ── daily ──
export function loadDaily(date: string): DailyRecord | null {
  try {
    const raw = localStorage.getItem(K.daily(date));
    return raw ? (JSON.parse(raw) as DailyRecord) : null;
  } catch {
    return null;
  }
}
export const saveDaily = (r: DailyRecord) => write(K.daily(r.date), r);

// ── stats ──
const EMPTY_STATS: Stats = {
  played: 0,
  perfect: 0,
  currentStreak: 0,
  maxStreak: 0,
  lastDate: null,
  totalMs: 0,
  totalCorrect: 0,
  dist: Array(11).fill(0),
};

export function loadStats(): Stats {
  return read<Stats>(K.stats, { ...EMPTY_STATS, dist: Array(11).fill(0) });
}

/** Streak shown to the user: broken if the last finished day is before yesterday. */
export function liveStreak(stats: Stats, today: string): number {
  if (!stats.lastDate) return 0;
  return stats.lastDate === today || stats.lastDate === shiftKey(today, -1) ? stats.currentStreak : 0;
}

export function recordDailyFinish(record: DailyRecord): Stats {
  const s = loadStats();
  if (s.lastDate === record.date) return s; // already counted
  const score = record.answers.filter((a) => a.correct).length;
  const continues = s.lastDate === shiftKey(record.date, -1);
  s.currentStreak = continues ? s.currentStreak + 1 : 1;
  s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
  s.played += 1;
  if (score === record.answers.length) s.perfect += 1;
  s.totalMs += record.totalMs;
  s.totalCorrect += score;
  s.dist[score] = (s.dist[score] || 0) + 1;
  s.lastDate = record.date;
  write(K.stats, s);
  return s;
}

// ── practice personal bests (sprint mode) ──
export function loadBests(): Record<string, number> {
  return read<Record<string, number>>(K.best, {});
}
export function saveBest(key: string, value: number): boolean {
  const b = loadBests();
  if ((b[key] ?? 0) >= value) return false;
  b[key] = value;
  write(K.best, b);
  return true;
}
