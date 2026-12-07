import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Game from './components/Game';
import { DailyResults, PracticeResults, TileRow } from './components/Results';
import FriendsScreen, { FriendsLeaderboard } from './components/Friends';
import { BackIcon, GearIcon, Modal, PeopleIcon, Segmented, StatsIcon, ThemeIcon, Toast, Toggle } from './components/ui';
import { socialEnabled, uploadLocalHistory, useAuth } from './lib/social';
import { dailyProblems, prettyDate, puzzleNumber, todayKey } from './lib/daily';
import { CATEGORY_LABELS, LEVEL_LABELS, generateFresh, type Category, type Level } from './lib/problems';
import { randomRng } from './lib/rng';
import { formatSeconds } from './lib/share';
import { setSoundEnabled } from './lib/audio';
import {
  liveStreak,
  loadBests,
  loadDaily,
  loadSettings,
  loadStats,
  recordDailyFinish,
  saveBest,
  saveDaily,
  saveSettings,
  type Answer,
  type DailyRecord,
  type Settings,
  type Stats,
} from './lib/storage';

type Length = 10 | 20 | 50 | 'sprint';
type PracticeCfg = { category: Category | 'mixed'; level: Level; length: Length };

type Screen =
  | { name: 'home' }
  | { name: 'daily' }
  | { name: 'daily-results' }
  | { name: 'setup' }
  | { name: 'friends' }
  | { name: 'practice'; run: number }
  | { name: 'practice-results'; answers: Answer[]; newBest: boolean };

const SPRINT_MS = 60_000;
const CFG_KEY = 'mm:practice-cfg';

const TOPICS: { value: Category | 'mixed'; label: string; example: string }[] = [
  { value: 'mixed', label: 'Mixed Gauntlet', example: 'A bit of everything' },
  { value: 'percent', label: CATEGORY_LABELS.percent, example: '35% of 240 · 45 is 15% of ?' },
  { value: 'division', label: CATEGORY_LABELS.division, example: '372 ÷ 8 · 7/8 as a decimal' },
  { value: 'multiply', label: CATEGORY_LABELS.multiply, example: '16 × 25 · 34 × 11 · 65²' },
  { value: 'addsub', label: CATEGORY_LABELS.addsub, example: '1,000 − 382 · 347 + 285' },
];

function loadCfg(): PracticeCfg {
  try {
    return { category: 'mixed', level: 1, length: 10, ...JSON.parse(localStorage.getItem(CFG_KEY) || '{}') };
  } catch {
    return { category: 'mixed', level: 1, length: 10 };
  }
}

const INVITE_KEY = 'mm:invite';

/**
 * Owner invite links look like ?invite=CODE (single use). Read once, strip it
 * from the address bar, and keep it on this device so it survives the
 * sign-in email link opening a new tab.
 */
function takeInviteParam(): string | null {
  const params = new URLSearchParams(location.search);
  const raw = params.get('invite');
  if (raw) {
    params.delete('invite');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
    const code = raw.replace(/[^a-zA-Z0-9]/g, '').slice(0, 64);
    if (code) localStorage.setItem(INVITE_KEY, code);
  }
  return localStorage.getItem(INVITE_KEY);
}

const INVITE = socialEnabled ? takeInviteParam() : null;
/** Arrived from the sign-in email link (#access_token=… in the address). */
const FROM_EMAIL_LINK = socialEnabled && /access_token=|error_description=/.test(location.hash);

const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone =
  typeof window !== 'undefined' &&
  (matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [today, setToday] = useState(todayKey);
  const [stats, setStats] = useState<Stats>(loadStats);
  const [daily, setDaily] = useState<DailyRecord | null>(() => loadDaily(todayKey()));
  const auth = useAuth();
  const [inviteCode, setInviteCode] = useState<string | null>(INVITE);
  const clearInvite = useCallback(() => {
    localStorage.removeItem(INVITE_KEY);
    setInviteCode(null);
  }, []);
  const [screen, setScreen] = useState<Screen>(() => (inviteCode || FROM_EMAIL_LINK ? { name: 'friends' } : { name: 'home' }));
  const [cfg, setCfg] = useState<PracticeCfg>(loadCfg);
  const myId = auth.profile?.id;

  // Once signed in, push any daily results played on this device so friends can see them.
  useEffect(() => {
    if (myId) uploadLocalHistory(myId).catch(() => undefined);
  }, [myId]);
  const [modal, setModal] = useState<'stats' | 'settings' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const dark = settings.theme === 'dark';
  const streak = liveStreak(stats, today);

  // Theme + sound side effects
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121213' : '#ffffff');
  }, [dark]);
  useEffect(() => setSoundEnabled(settings.sound), [settings.sound]);

  const updateSettings = (patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });
  };

  useEffect(() => localStorage.setItem(CFG_KEY, JSON.stringify(cfg)), [cfg]);

  // Roll over to the new puzzle if the app was left open past midnight.
  useEffect(() => {
    const check = () => {
      const t = todayKey();
      if (t !== today) {
        setToday(t);
        setDaily(loadDaily(t));
        setStats(loadStats());
      }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [today]);

  const showToast = useCallback((m: string) => {
    if (!m) return;
    setToast(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2000);
  }, []);

  // ── Daily ──
  const problems = useMemo(() => dailyProblems(today), [today]);
  const playDaily = () => setScreen(daily?.finished ? { name: 'daily-results' } : { name: 'daily' });

  const onDailyAnswer = useCallback(
    (answers: Answer[]) => {
      const rec: DailyRecord = { date: today, answers, totalMs: answers.reduce((s, a) => s + a.ms, 0), finished: false };
      saveDaily(rec);
      setDaily(rec);
    },
    [today],
  );
  const onDailyFinish = useCallback(
    (answers: Answer[]) => {
      const rec: DailyRecord = { date: today, answers, totalMs: answers.reduce((s, a) => s + a.ms, 0), finished: true };
      saveDaily(rec);
      setDaily(rec);
      setStats(recordDailyFinish(rec));
      setScreen({ name: 'daily-results' });
    },
    [today],
  );
  const goHome = useCallback(() => setScreen({ name: 'home' }), []);

  // ── Practice ──
  const run = screen.name === 'practice' ? screen.run : 0;
  const practiceGen = useMemo(() => {
    const rng = randomRng();
    const seen = new Set<string>();
    return () => generateFresh(rng, cfg.category, cfg.level, seen);
    // a fresh generator for every run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, cfg.category, cfg.level]);
  const practiceLabel = `${cfg.category === 'mixed' ? 'Mixed Gauntlet' : CATEGORY_LABELS[cfg.category]} · ${LEVEL_LABELS[cfg.level]}`;
  const bestKey = `${cfg.category}|${cfg.level}`;
  const startPractice = () => setScreen({ name: 'practice', run: Date.now() });
  const onPracticeFinish = useCallback(
    (answers: Answer[]) => {
      let newBest = false;
      if (cfg.length === 'sprint') newBest = saveBest(bestKey, answers.filter((a) => a.correct).length);
      setScreen({ name: 'practice-results', answers, newBest });
    },
    [cfg.length, bestKey],
  );

  // ── Render ──
  if (screen.name === 'daily') {
    return (
      <Game
        key={`daily-${today}`}
        mode="daily"
        title={`Daily #${puzzleNumber(today)}`}
        getProblem={(i) => problems[i]}
        total={problems.length}
        initialAnswers={daily && !daily.finished ? daily.answers : []}
        settings={settings}
        onAnswer={onDailyAnswer}
        onFinish={onDailyFinish}
        onQuit={goHome}
      />
    );
  }

  if (screen.name === 'practice') {
    return (
      <Game
        key={screen.run}
        mode="practice"
        title={cfg.category === 'mixed' ? 'Mixed Gauntlet' : CATEGORY_LABELS[cfg.category]}
        getProblem={practiceGen}
        total={cfg.length === 'sprint' ? null : cfg.length}
        sprintMs={cfg.length === 'sprint' ? SPRINT_MS : undefined}
        settings={settings}
        onFinish={onPracticeFinish}
        onQuit={() => setScreen({ name: 'setup' })}
      />
    );
  }

  const header = (left: ReactNode, title: ReactNode) => (
    <header className="safe-top sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-md items-center justify-between px-3">
        <div className="flex min-w-0 items-center gap-1">
          {left}
          {title}
        </div>
        <div className="flex items-center">
          {auth.enabled && (
            <button aria-label="Friends" onClick={() => setScreen({ name: 'friends' })} className="rounded-full p-2 active:bg-key">
              <PeopleIcon />
            </button>
          )}
          <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })} className="rounded-full p-2 active:bg-key">
            <ThemeIcon dark={dark} />
          </button>
          <button aria-label="Statistics" onClick={() => setModal('stats')} className="rounded-full p-2 active:bg-key">
            <StatsIcon />
          </button>
          <button aria-label="Settings" onClick={() => setModal('settings')} className="rounded-full p-2 active:bg-key">
            <GearIcon />
          </button>
        </div>
      </div>
    </header>
  );

  const back = (
    <button aria-label="Back" onClick={goHome} className="-ml-1 rounded-full p-2 active:bg-key">
      <BackIcon />
    </button>
  );

  let body: ReactNode;
  let head: ReactNode;

  if (screen.name === 'daily-results' && daily) {
    head = header(back, <span className="font-serif text-[20px] font-bold">Results</span>);
    body = (
      <DailyResults
        date={today}
        answers={daily.answers}
        totalMs={daily.totalMs}
        stats={stats}
        streak={streak}
        dark={dark}
        onToast={showToast}
        onHome={goHome}
        onPractice={() => setScreen({ name: 'setup' })}
        friends={
          auth.enabled ? (
            auth.profile ? (
              <FriendsLeaderboard auth={auth} date={today} mine={daily} />
            ) : (
              <button
                onClick={() => setScreen({ name: 'friends' })}
                className="w-full rounded-xl border border-line px-4 py-3 text-left text-[15px] active:bg-key"
              >
                <b>Compare with friends →</b>
                <span className="block text-[13px] text-muted">Sign in to see how your friends did today.</span>
              </button>
            )
          ) : null
        }
      />
    );
  } else if (screen.name === 'friends') {
    head = header(back, <span className="font-serif text-[20px] font-bold">Friends</span>);
    body = (
      <FriendsScreen auth={auth} today={today} daily={daily} inviteCode={inviteCode} clearInvite={clearInvite} onToast={showToast} />
    );
  } else if (screen.name === 'practice-results') {
    head = header(back, <span className="font-serif text-[20px] font-bold">Practice</span>);
    body = (
      <PracticeResults
        answers={screen.answers}
        label={practiceLabel}
        sprint={cfg.length === 'sprint'}
        newBest={screen.newBest}
        best={loadBests()[bestKey]}
        onAgain={startPractice}
        onSetup={() => setScreen({ name: 'setup' })}
      />
    );
  } else if (screen.name === 'setup') {
    head = header(back, <span className="font-serif text-[20px] font-bold">Practice</span>);
    const best = loadBests()[bestKey];
    body = (
      <div className="animate-fade-up pt-5 pb-28">
        <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Topic</h2>
        <div className="overflow-hidden rounded-xl border border-line">
          {TOPICS.map((t) => (
            <button
              key={t.value}
              onClick={() => setCfg((c) => ({ ...c, category: t.value }))}
              className={`flex w-full items-center justify-between gap-3 border-b border-line px-4 py-3 text-left last:border-0 ${cfg.category === t.value ? 'bg-card' : ''}`}
            >
              <span>
                <span className="block text-[16px] font-semibold">{t.label}</span>
                <span className="block text-[13px] text-muted">{t.example}</span>
              </span>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${cfg.category === t.value ? 'border-ok bg-ok' : 'border-line'}`}>
                {cfg.category === t.value && <span className="h-2 w-2 rounded-full bg-white" />}
              </span>
            </button>
          ))}
        </div>

        <h2 className="mt-6 mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Session</h2>
        <Segmented<Length>
          value={cfg.length}
          onChange={(length) => setCfg((c) => ({ ...c, length }))}
          options={[
            { value: 10, label: '10' },
            { value: 20, label: '20' },
            { value: 50, label: '50' },
            { value: 'sprint', label: '60s ⚡' },
          ]}
        />

        <h2 className="mt-6 mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Difficulty</h2>
        <Segmented<Level>
          value={cfg.level}
          onChange={(level) => setCfg((c) => ({ ...c, level }))}
          options={[
            { value: 0, label: 'Warmup' },
            { value: 1, label: 'Standard' },
            { value: 2, label: 'Athlete' },
          ]}
        />
        {cfg.length === 'sprint' && best ? <p className="mt-3 text-center text-[14px] text-muted">Sprint best here: {best} correct</p> : null}

        <div className="safe-bottom fixed inset-x-0 bottom-0 border-t border-line bg-bg/95 px-4 pt-3 backdrop-blur">
          <button onClick={startPractice} className="mx-auto block w-full max-w-md rounded-full bg-accent py-3.5 text-[17px] font-bold text-accent-fg active:opacity-80">
            Start
          </button>
        </div>
      </div>
    );
  } else {
    // Home
    const finished = daily?.finished;
    const inProgress = daily && !daily.finished && daily.answers.length > 0;
    head = header(null, <span className="pl-1 font-serif text-[24px] font-bold tracking-tight">Mental Math</span>);
    body = (
      <div className="animate-fade-up pt-6 pb-10">
        <div className="text-center">
          <div className="text-[15px] font-semibold">{new Date().toLocaleDateString('en-US', { weekday: 'long' })}</div>
          <div className="text-[15px] text-muted">
            {prettyDate(today)} · No. {puzzleNumber(today)}
          </div>
        </div>

        <section className="mt-6 rounded-2xl border border-line p-5 text-center">
          <div className="mx-auto mb-3 grid w-fit grid-cols-3 gap-1">
            {['bg-ok', 'bg-ok', 'bg-warn', 'bg-ok', 'bg-miss', 'bg-ok'].map((c, i) => (
              <div key={i} className={`h-4 w-4 rounded-sm ${c}`} />
            ))}
          </div>
          <h2 className="font-serif text-[28px] font-bold">Daily Challenge</h2>
          {finished ? (
            <>
              <p className="mt-1 text-[15px] text-muted">
                You scored <b className="text-fg">{daily!.answers.filter((a) => a.correct).length}/10</b> in{' '}
                <b className="text-fg">{formatSeconds(daily!.totalMs)}</b>
              </p>
              <div className="mt-3 flex justify-center">
                <TileRow answers={daily!.answers} size="sm" />
              </div>
            </>
          ) : (
            <p className="mt-1 text-[15px] text-muted">10 problems, getting harder. One shot. Same puzzle for everyone today.</p>
          )}
          <button onClick={playDaily} className="mt-5 w-full rounded-full bg-accent py-3.5 text-[17px] font-bold text-accent-fg active:opacity-80">
            {finished ? 'See results & share' : inProgress ? `Continue (${daily!.answers.length}/10)` : 'Play'}
          </button>
        </section>

        <section className="mt-4 rounded-2xl border border-line p-5 text-center">
          <h2 className="font-serif text-[24px] font-bold">Practice</h2>
          <p className="mt-1 text-[15px] text-muted">Unlimited drills: percentages, division, multiplication, add &amp; subtract.</p>
          <button
            onClick={() => setScreen({ name: 'setup' })}
            className="mt-4 w-full rounded-full border-2 border-fg py-3 text-[16px] font-bold active:bg-key"
          >
            Choose a drill
          </button>
        </section>

        {auth.enabled && (
          <button
            onClick={() => setScreen({ name: 'friends' })}
            className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-line p-4 text-left active:bg-key"
          >
            <PeopleIcon />
            <span className="flex-1">
              <span className="block text-[16px] font-bold">Friends</span>
              <span className="block text-[14px] text-muted">
                {auth.profile ? `Signed in as @${auth.profile.username}` : 'Sign in to add friends and compare scores'}
              </span>
            </span>
            <span className="text-muted">›</span>
          </button>
        )}

        {streak > 0 && (
          <p className="mt-5 text-center text-[15px]">
            🔥 <b>{streak}</b> day streak
          </p>
        )}

        {isIOS && !isStandalone && (
          <p className="mt-5 rounded-xl bg-card px-4 py-3 text-center text-[14px] text-muted">
            Install it: tap <b className="text-fg">Share</b> → <b className="text-fg">Add to Home Screen</b> to play offline like an app.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh]">
      {head}
      <main className="mx-auto max-w-md px-4">{body}</main>

      {modal === 'stats' && (
        <Modal title="Statistics" onClose={() => setModal(null)}>
          <StatsPanel stats={stats} streak={streak} todayScore={daily?.finished ? daily.answers.filter((a) => a.correct).length : null} />
        </Modal>
      )}
      {modal === 'settings' && (
        <Modal title="Settings" onClose={() => setModal(null)}>
          <Toggle label="Dark mode" checked={dark} onChange={(v) => updateSettings({ theme: v ? 'dark' : 'light' })} />
          <Toggle label="Sound effects" hint="Soft taps and chimes" checked={settings.sound} onChange={(v) => updateSettings({ sound: v })} />
          <Toggle
            label="Auto-submit"
            hint="Move on as soon as the right answer is typed. Off: always press Enter."
            checked={settings.autoSubmit}
            onChange={(v) => updateSettings({ autoSubmit: v })}
          />
          <Toggle
            label="Show trick after a miss"
            hint="Practice mode: pause on misses to show the shortcut."
            checked={settings.tricksOnMiss}
            onChange={(v) => updateSettings({ tricksOnMiss: v })}
          />
          <p className="mt-4 pb-4 text-[13px] leading-relaxed text-muted">
            Green = correct under par (6s / 10s / 15s by difficulty). Yellow = correct but slower. Grey = missed. Everything is stored on this device only.
          </p>
        </Modal>
      )}
      <Toast message={toast} />
    </div>
  );
}

function StatsPanel({ stats, streak, todayScore }: { stats: Stats; streak: number; todayScore: number | null }) {
  const avgGame = stats.played ? stats.totalMs / stats.played : 0;
  const avgQ = stats.played ? stats.totalMs / (stats.played * 10) : 0;
  const max = Math.max(1, ...stats.dist);
  const cells: [string, string][] = [
    [String(stats.played), 'Played'],
    [stats.played ? `${Math.round((stats.totalCorrect / (stats.played * 10)) * 100)}%` : '—', 'Accuracy'],
    [String(streak), 'Current streak'],
    [String(stats.maxStreak), 'Max streak'],
  ];
  return (
    <div className="pb-6">
      <div className="grid grid-cols-4 gap-1 text-center tabular-nums">
        {cells.map(([v, l]) => (
          <div key={l}>
            <div className="text-[30px] leading-tight font-bold">{v}</div>
            <div className="text-[12px] leading-tight text-muted">{l}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-center tabular-nums">
        <div className="rounded-xl bg-card py-2.5">
          <div className="text-[20px] font-bold">{stats.played ? formatSeconds(avgGame) : '—'}</div>
          <div className="text-[12px] text-muted">Avg game time</div>
        </div>
        <div className="rounded-xl bg-card py-2.5">
          <div className="text-[20px] font-bold">{stats.played ? formatSeconds(avgQ) : '—'}</div>
          <div className="text-[12px] text-muted">Avg per problem</div>
        </div>
      </div>
      <h3 className="mt-5 mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Score distribution</h3>
      <div className="space-y-1">
        {Array.from({ length: 11 }, (_, i) => 10 - i).map((score) => {
          const n = stats.dist[score] || 0;
          return (
            <div key={score} className="flex items-center gap-2 text-[14px] tabular-nums">
              <div className="w-5 text-right">{score}</div>
              <div
                className={`flex h-5 min-w-6 items-center justify-end rounded-sm px-1.5 text-[12px] font-bold text-white ${score === todayScore ? 'bg-ok' : 'bg-miss'}`}
                style={{ width: `${Math.max(7, (n / max) * 100)}%` }}
              >
                {n}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
