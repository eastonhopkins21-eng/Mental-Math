import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { inviteUrl } from '../lib/social';
import { fmt } from '../lib/problems';
import type { Answer, Stats } from '../lib/storage';
import { copyText, drawResultCard, formatSeconds, shareImage, shareResults, shareText, tileFor, type ShareOutcome } from '../lib/share';
import { prettyDate, puzzleNumber } from '../lib/daily';

const TILE_BG = { fast: 'bg-ok', slow: 'bg-warn', miss: 'bg-miss' } as const;

export function TileRow({ answers, size = 'md' }: { answers: Answer[]; size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'h-5 w-5 rounded' : 'h-11 w-11 rounded-md text-[12px]';
  return (
    <div className="grid w-fit grid-cols-5 gap-1.5">
      {answers.map((a, i) => (
        <div key={i} className={`flex items-center justify-center font-bold text-white ${dim} ${TILE_BG[tileFor(a)]}`}>
          {size === 'md' && (a.correct ? (a.ms / 1000).toFixed(1) : '✕')}
        </div>
      ))}
    </div>
  );
}

export function ReviewList({ answers }: { answers: Answer[] }) {
  return (
    <ol className="divide-y divide-line">
      {answers.map((a, i) => {
        const t = tileFor(a);
        return (
          <li key={i} className="py-3.5">
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded text-[12px] font-bold text-white ${TILE_BG[t]}`}>{i + 1}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-[17px] font-semibold tabular-nums">
                    {a.problem.prompt} = {fmt(a.problem.answer)}
                  </div>
                  <div className="shrink-0 text-[13px] text-muted tabular-nums">{formatSeconds(a.ms)}</div>
                </div>
                {!a.correct && (
                  <div className="text-[14px] text-bad">
                    You said <span className="font-semibold tabular-nums">{a.given ? fmt(Number(a.given)) : '—'}</span>
                  </div>
                )}
                <div className="mt-1 text-[14px] leading-snug text-muted">
                  <span className="font-semibold text-fg">💡 </span>
                  {a.problem.trick}
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function useCountdownToMidnight() {
  const calc = () => {
    const now = new Date();
    const next = new Date(now);
    next.setHours(24, 0, 0, 0);
    return next.getTime() - now.getTime();
  };
  const [ms, setMs] = useState(calc);
  useEffect(() => {
    const id = window.setInterval(() => setMs(calc()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

type DailyProps = {
  date: string;
  answers: Answer[];
  totalMs: number;
  stats: Stats;
  streak: number;
  dark: boolean;
  onToast: (m: string) => void;
  onHome: () => void;
  onPractice: () => void;
  /** when signed in, shared links invite people to add you */
  inviteUsername?: string;
  /** friends leaderboard (or sign-in prompt), if accounts are enabled */
  friends?: ReactNode;
};

export function DailyResults({ date, answers, totalMs, stats, streak, dark, onToast, onHome, onPractice, inviteUsername, friends }: DailyProps) {
  const score = answers.filter((a) => a.correct).length;
  const countdown = useCountdownToMidnight();
  const text = useMemo(
    () => shareText(date, answers, totalMs, streak, inviteUsername ? inviteUrl(inviteUsername) : undefined),
    [date, answers, totalMs, streak, inviteUsername],
  );
  const fastest = answers.filter((a) => a.correct).sort((a, b) => a.ms - b.ms)[0];

  const report = (o: ShareOutcome, copiedMsg: string) => {
    if (o === 'copied') onToast(copiedMsg);
    else if (o === 'failed') onToast('Couldn’t share — try again');
  };

  const headline = score === 10 ? 'Flawless!' : score >= 8 ? 'Sharp!' : score >= 6 ? 'Nice work' : score >= 4 ? 'Not bad' : 'Tomorrow’s a new day';

  return (
    <div className="animate-fade-up">
      <section className="flex flex-col items-center pt-6 text-center">
        <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">
          Daily #{puzzleNumber(date)} · {prettyDate(date)}
        </div>
        <h1 className="mt-2 font-serif text-[34px] font-bold">{headline}</h1>
        <div className="mt-3 flex items-end gap-6 tabular-nums">
          <div>
            <div className="text-[44px] leading-none font-bold">
              {score}/{answers.length}
            </div>
            <div className="mt-1 text-[13px] text-muted">correct</div>
          </div>
          <div>
            <div className="text-[44px] leading-none font-bold">{formatSeconds(totalMs)}</div>
            <div className="mt-1 text-[13px] text-muted">total time</div>
          </div>
        </div>
        <div className="mt-5">
          <TileRow answers={answers} />
        </div>
        <div className="mt-2 text-[12px] text-muted">
          <span className="text-ok">■</span> under par <span className="ml-2 text-warn">■</span> correct <span className="ml-2 text-miss">■</span> missed
        </div>

        <div className="mt-6 flex w-full flex-col gap-2.5">
          <button
            onClick={async () => report(await shareResults(text), 'Results copied to clipboard')}
            className="flex items-center justify-center gap-2 rounded-full bg-ok py-3.5 text-[17px] font-bold text-white active:opacity-85"
          >
            Share Results
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
            </svg>
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={async () => report(await shareImage(drawResultCard(date, answers, totalMs, streak, dark), `mental-math-${puzzleNumber(date)}.png`), '')}
              className="rounded-full border-2 border-fg py-3 text-[15px] font-semibold active:bg-key"
            >
              Save Image
            </button>
            <button onClick={async () => report(await copyText(text), 'Copied!')} className="rounded-full border-2 border-fg py-3 text-[15px] font-semibold active:bg-key">
              Copy Text
            </button>
          </div>
        </div>

        <div className="mt-6 grid w-full grid-cols-3 divide-x divide-line rounded-xl bg-card py-3 tabular-nums">
          <div>
            <div className="text-[24px] font-bold">{streak}</div>
            <div className="text-[12px] text-muted">Streak</div>
          </div>
          <div>
            <div className="text-[24px] font-bold">{stats.maxStreak}</div>
            <div className="text-[12px] text-muted">Max streak</div>
          </div>
          <div>
            <div className="text-[24px] font-bold">{fastest ? formatSeconds(fastest.ms) : '—'}</div>
            <div className="text-[12px] text-muted">Fastest</div>
          </div>
        </div>

        <div className="mt-5 text-center">
          <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Next puzzle in</div>
          <div className="text-[28px] font-bold tabular-nums">{countdown}</div>
        </div>
      </section>

      {friends && (
        <section className="mt-6">
          <h2 className="mb-2 font-serif text-[22px] font-bold">Today among friends</h2>
          {friends}
        </section>
      )}

      <section className="mt-6">
        <h2 className="font-serif text-[22px] font-bold">Review &amp; tricks</h2>
        <ReviewList answers={answers} />
      </section>

      <div className="mt-4 grid grid-cols-2 gap-2.5 pb-6">
        <button onClick={onHome} className="rounded-full border-2 border-fg py-3 text-[15px] font-semibold active:bg-key">
          Home
        </button>
        <button onClick={onPractice} className="rounded-full bg-accent py-3 text-[15px] font-semibold text-accent-fg active:opacity-80">
          Keep practicing
        </button>
      </div>
    </div>
  );
}

type PracticeProps = {
  answers: Answer[];
  label: string;
  sprint: boolean;
  newBest: boolean;
  best?: number;
  onAgain: () => void;
  onSetup: () => void;
};

export function PracticeResults({ answers, label, sprint, newBest, best, onAgain, onSetup }: PracticeProps) {
  const correct = answers.filter((a) => a.correct).length;
  const totalMs = answers.reduce((s, a) => s + a.ms, 0);
  const avg = answers.length ? totalMs / answers.length : 0;
  const misses = answers.filter((a) => !a.correct);
  const [showAll, setShowAll] = useState(misses.length === 0);
  const list = showAll ? answers : misses;

  return (
    <div className="animate-fade-up">
      <section className="flex flex-col items-center pt-6 text-center">
        <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</div>
        <h1 className="mt-2 font-serif text-[34px] font-bold">{sprint ? `${correct} in 60s` : `${correct}/${answers.length}`}</h1>
        {sprint && <div className="text-[15px] text-muted">{newBest ? '🎉 New personal best!' : best ? `Best: ${best}` : ''}</div>}
        <div className="mt-4 grid w-full grid-cols-3 divide-x divide-line rounded-xl bg-card py-3 tabular-nums">
          <div>
            <div className="text-[24px] font-bold">{answers.length ? Math.round((correct / answers.length) * 100) : 0}%</div>
            <div className="text-[12px] text-muted">Accuracy</div>
          </div>
          <div>
            <div className="text-[24px] font-bold">{formatSeconds(avg)}</div>
            <div className="text-[12px] text-muted">Avg / problem</div>
          </div>
          <div>
            <div className="text-[24px] font-bold">{formatSeconds(totalMs)}</div>
            <div className="text-[12px] text-muted">Total</div>
          </div>
        </div>
        <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
          <button onClick={onSetup} className="rounded-full border-2 border-fg py-3 text-[15px] font-semibold active:bg-key">
            Change drill
          </button>
          <button onClick={onAgain} className="rounded-full bg-accent py-3 text-[15px] font-semibold text-accent-fg active:opacity-80">
            Play again
          </button>
        </div>
      </section>

      {answers.length > 0 && (
        <section className="mt-6 pb-6">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-[22px] font-bold">{showAll ? 'All problems' : `Misses (${misses.length})`}</h2>
            {misses.length > 0 && misses.length < answers.length && (
              <button onClick={() => setShowAll(!showAll)} className="text-[14px] font-semibold underline underline-offset-2">
                {showAll ? 'Show misses' : 'Show all'}
              </button>
            )}
          </div>
          <ReviewList answers={list} />
        </section>
      )}
    </div>
  );
}
