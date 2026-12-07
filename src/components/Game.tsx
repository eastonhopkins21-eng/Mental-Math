import { useCallback, useEffect, useRef, useState } from 'react';
import Keypad, { type KeyName } from './Keypad';
import { PromptText, CloseIcon } from './ui';
import { fmt, isCorrect, parseAnswer, type Problem } from '../lib/problems';
import type { Answer, Settings } from '../lib/storage';
import { tileFor } from '../lib/share';
import { sfx } from '../lib/audio';

type Props = {
  mode: 'daily' | 'practice';
  title: string;
  /** called once per index; return the problem to show */
  getProblem: (index: number) => Problem;
  /** number of questions, or null for a timed sprint */
  total: number | null;
  sprintMs?: number;
  initialAnswers?: Answer[];
  settings: Settings;
  onAnswer?: (answers: Answer[]) => void;
  onFinish: (answers: Answer[]) => void;
  onQuit: () => void;
};

type Phase = 'ready' | 'play' | 'right' | 'wrong' | 'trick';

const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

const groupInt = (s: string) => {
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  const [i, d] = body.split('.');
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '−' : '') + grouped + (d !== undefined ? '.' + d : '');
};

export default function Game({ mode, title, getProblem, total, sprintMs, initialAnswers = [], settings, onAnswer, onFinish, onQuit }: Props) {
  const [answers, setAnswers] = useState<Answer[]>(initialAnswers);
  const [input, setInput] = useState('');
  const [phase, setPhase] = useState<Phase>('ready');
  const [shake, setShake] = useState(0);
  const [, setTick] = useState(0);

  const problems = useRef<Problem[]>([]);
  const qStart = useRef(0);
  const timeout = useRef<number | undefined>(undefined);
  const finished = useRef(false);

  const index = answers.length;
  if (!problems.current[index] && (total === null || index < total)) problems.current[index] = getProblem(index);
  const current: Problem | undefined = problems.current[index];

  const doneMs = answers.reduce((s, a) => s + a.ms, 0);
  const liveMs = phase === 'play' ? performance.now() - qStart.current : 0;
  const elapsed = doneMs + liveMs;

  useEffect(() => () => window.clearTimeout(timeout.current), []);

  const finish = useCallback(
    (list: Answer[]) => {
      if (finished.current) return;
      finished.current = true;
      sfx.finish();
      onFinish(list);
    },
    [onFinish],
  );

  const advance = useCallback(
    (list: Answer[]) => {
      const used = list.reduce((s, a) => s + a.ms, 0);
      if ((total !== null && list.length >= total) || (sprintMs && used >= sprintMs)) return finish(list);
      setInput('');
      setShake(0);
      setPhase('play');
      qStart.current = performance.now();
    },
    [finish, total, sprintMs],
  );

  // Ticking clock (and sprint timeout)
  useEffect(() => {
    if (phase !== 'play') return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (sprintMs && doneMs + performance.now() - qStart.current >= sprintMs) finish(answers);
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, sprintMs, doneMs, answers, finish]);

  const start = () => {
    setPhase('play');
    qStart.current = performance.now();
  };

  const submit = (value: string) => {
    if (phase !== 'play' || !current) return;
    if (parseAnswer(value) === null) {
      setShake((s) => s + 1);
      return;
    }
    let ms = Math.round(performance.now() - qStart.current);
    if (sprintMs) ms = Math.min(ms, sprintMs - doneMs);
    const correct = isCorrect(value, current.answer);
    const next = [...answers, { problem: current, given: value, correct, ms }];
    setAnswers(next);
    onAnswer?.(next);
    if (correct) {
      sfx.correct();
      setPhase('right');
      timeout.current = window.setTimeout(() => advance(next), 230);
    } else {
      sfx.wrong();
      setShake((s) => s + 1);
      if (mode === 'practice' && settings.tricksOnMiss) {
        setPhase('trick');
      } else {
        setPhase('wrong');
        timeout.current = window.setTimeout(() => advance(next), 1300);
      }
    }
  };

  const handleKey = (k: KeyName) => {
    if (phase === 'ready') {
      if (k === 'enter') start();
      return;
    }
    if (phase === 'trick') {
      if (k === 'enter') advance(answers);
      return;
    }
    if (phase !== 'play' || !current) return;
    sfx.tap();
    if (k === 'enter') return submit(input);

    let v = input;
    if (k === 'back') v = v.slice(0, -1);
    else if (k === '-') v = v.startsWith('-') ? v.slice(1) : '-' + v;
    else if (k === '.') {
      if (v.includes('.')) return;
      v = v === '' || v === '-' ? v + '0.' : v + '.';
    } else {
      if (v.replace(/[-.]/g, '').length >= 10) return;
      v = v === '0' ? k : v === '-0' ? '-' + k : v + k;
    }
    setInput(v);
    if (settings.autoSubmit && isCorrect(v, current.answer)) submit(v);
  };

  // Desktop keyboard
  const keyRef = useRef(handleKey);
  keyRef.current = handleKey;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      let k: KeyName | null = null;
      if (/^[0-9]$/.test(e.key)) k = e.key as KeyName;
      else if (e.key === '.' || e.key === ',') k = '.';
      else if (e.key === '-' || e.key === '_') k = '-';
      else if (e.key === 'Backspace' || e.key === 'Delete') k = 'back';
      else if (e.key === 'Enter' || e.key === ' ') k = 'enter';
      else if (e.key === 'Escape') {
        onQuit();
        return;
      }
      if (k) {
        e.preventDefault();
        keyRef.current(k);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onQuit]);

  const last = answers[answers.length - 1];
  const showing = phase === 'wrong' || phase === 'trick' || phase === 'right' ? last?.problem : current;
  const remainingMs = sprintMs ? Math.max(0, sprintMs - elapsed) : 0;

  const clock = sprintMs ? `${Math.ceil(remainingMs / 1000)}s` : `${(elapsed / 1000).toFixed(1)}s`;

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-md flex-col">
      {/* Header */}
      <header className="safe-top shrink-0 border-b border-line">
        <div className="flex h-12 items-center justify-between px-3">
          <button onClick={onQuit} aria-label="Quit" className="-ml-1 rounded-full p-2 text-fg active:bg-key">
            <CloseIcon />
          </button>
          <div className="text-center leading-tight">
            <div className="font-serif text-[17px] font-bold">{title}</div>
            <div className="text-[13px] text-muted">
              {total !== null ? `${Math.min(index + (phase === 'play' || phase === 'ready' ? 1 : 0), total)} of ${total}` : `${answers.filter((a) => a.correct).length} solved`}
            </div>
          </div>
          <div className={`w-16 text-right text-[17px] font-semibold tabular-nums ${sprintMs && remainingMs < 10_000 ? 'text-bad' : ''}`} aria-label="Timer">
            {clock}
          </div>
        </div>
        {/* Progress */}
        {total !== null && total <= 20 ? (
          <div className="flex gap-1 px-3 pb-2">
            {Array.from({ length: total }, (_, i) => {
              const a = answers[i];
              const t = a ? tileFor(a) : null;
              const cls = t === 'fast' ? 'bg-ok' : t === 'slow' ? 'bg-warn' : t === 'miss' ? 'bg-miss' : i === index ? 'bg-fg/40' : 'bg-line';
              return <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${cls}`} />;
            })}
          </div>
        ) : (
          <div className="mx-3 mb-2 h-1.5 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-fg transition-[width] duration-100"
              style={{ width: `${sprintMs ? (remainingMs / sprintMs) * 100 : (index / (total ?? 1)) * 100}%` }}
            />
          </div>
        )}
      </header>

      {/* Problem */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center px-5">
        {phase === 'ready' ? (
          <div className="animate-fade-up text-center">
            <h2 className="font-serif text-3xl font-bold">{initialAnswers.length ? 'Pick up where you left off' : 'Ready?'}</h2>
            <p className="mx-auto mt-2 max-w-[18rem] text-[15px] text-muted">
              {mode === 'daily'
                ? 'Ten problems, getting harder. One attempt each. The clock only runs while a problem is on screen.'
                : sprintMs
                  ? 'Solve as many as you can in 60 seconds.'
                  : `${total} problems. Misses show you the trick.`}
            </p>
            <button onClick={start} className="mt-6 rounded-full bg-accent px-10 py-3.5 text-[17px] font-semibold text-accent-fg active:opacity-80">
              {initialAnswers.length ? 'Continue' : 'Start'}
            </button>
          </div>
        ) : showing ? (
          <div className="flex w-full flex-col items-center" key={showing.id + index}>
            <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">{showing.caption}</div>
            <PromptText text={showing.prompt} />

            {/* Answer box */}
            <div
              key={shake}
              className={`mt-6 flex h-[72px] w-full max-w-[18rem] items-center justify-center rounded-xl border-2 text-[40px] font-bold tabular-nums transition-colors ${
                phase === 'right'
                  ? 'animate-pop border-ok bg-ok text-white'
                  : phase === 'wrong' || phase === 'trick'
                    ? 'animate-shake border-bad text-bad'
                    : shake
                      ? 'animate-shake border-fg'
                      : 'border-fg'
              }`}
              aria-live="polite"
            >
              {phase === 'play' ? (
                <>
                  <span>{groupInt(input)}</span>
                  <span className="caret ml-0.5 inline-block h-10 w-[3px] rounded bg-fg" />
                </>
              ) : (
                <span className={phase !== 'right' ? 'line-through decoration-2' : ''}>{groupInt(last?.given ?? '')}</span>
              )}
            </div>

            {(phase === 'wrong' || phase === 'trick') && last && (
              <div className="animate-fade-up mt-4 w-full max-w-[22rem] text-center">
                <div className="text-[17px]">
                  Answer: <span className="font-bold tabular-nums">{fmt(last.problem.answer)}</span>
                </div>
                {phase === 'trick' && (
                  <div className="mt-3 rounded-xl bg-card px-4 py-3 text-left text-[15px] leading-snug">
                    <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">Mental trick</div>
                    {last.problem.trick}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </main>

      {/* Keypad */}
      <footer className="safe-bottom shrink-0 px-2 pt-2">
        {isTouch ? (
          <Keypad onKey={handleKey} disabled={phase === 'ready' || phase === 'right' || phase === 'wrong'} enterLabel={phase === 'trick' ? 'Next' : 'Enter'} />
        ) : (
          <div className="pb-4 text-center text-[14px] text-muted">
            {phase === 'trick' ? (
              <button onClick={() => advance(answers)} className="rounded-full bg-accent px-8 py-3 text-[16px] font-semibold text-accent-fg">
                Next (Enter)
              </button>
            ) : (
              <>Type your answer · <kbd className="rounded border border-line px-1.5 py-0.5 text-[12px]">Enter</kbd> to submit · <kbd className="rounded border border-line px-1.5 py-0.5 text-[12px]">−</kbd> for negatives</>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
