import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  acceptFriend,
  addFriend,
  cleanUsername,
  createProfile,
  getLeaderboard,
  inviteUrl,
  listFriends,
  removeFriend,
  sendCode,
  signOut,
  uploadResult,
  verifyCode,
  type Auth,
  type Friend,
  type LeaderRow,
} from '../lib/social';
import { formatSeconds, shareResults, type ShareOutcome } from '../lib/share';
import type { DailyRecord } from '../lib/storage';

const inputCls =
  'w-full rounded-xl border-2 border-line bg-bg px-4 py-3 text-[16px] text-fg outline-none placeholder:text-muted focus:border-fg';
const primaryBtn = 'w-full rounded-full bg-accent py-3.5 text-[16px] font-bold text-accent-fg active:opacity-80 disabled:opacity-50';
const smallBtn = 'rounded-full px-3.5 py-1.5 text-[14px] font-semibold active:opacity-80 disabled:opacity-50';

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mt-7 mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">{children}</h2>;
}

function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-[14px] text-bad">{error}</p> : null;
}

// ───────────────────────── sign in ─────────────────────────

function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitEmail = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await sendCode(email.trim());
      setStep('code');
    });
  };
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    run(() => verifyCode(email.trim(), code.trim()));
  };

  return (
    <div className="animate-fade-up pt-6">
      <h1 className="text-center font-serif text-[30px] font-bold">Play with friends</h1>
      <p className="mx-auto mt-2 max-w-[20rem] text-center text-[15px] text-muted">
        Sign in to add friends and see how you stack up on today’s puzzle. No password, just a code by email.
      </p>
      {step === 'email' ? (
        <form onSubmit={submitEmail} className="mt-6 space-y-3">
          <input
            className={inputCls}
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button className={primaryBtn} disabled={busy || !email.includes('@')}>
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
          <ErrorText error={error} />
        </form>
      ) : (
        <form onSubmit={submitCode} className="mt-6 space-y-3">
          <p className="text-center text-[15px]">
            Enter the code we sent to <b>{email}</b>
          </p>
          <input
            className={`${inputCls} text-center text-[24px] font-bold tracking-[0.3em]`}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="••••••"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            required
          />
          <button className={primaryBtn} disabled={busy || code.length < 6}>
            {busy ? 'Checking…' : 'Sign in'}
          </button>
          <ErrorText error={error} />
          <button
            type="button"
            onClick={() => {
              setStep('email');
              setCode('');
              setError(null);
            }}
            className="block w-full pt-1 text-center text-[14px] text-muted underline underline-offset-2"
          >
            Use a different email
          </button>
        </form>
      )}
      <p className="mt-6 text-center text-[13px] text-muted">Friends see your username and daily scores, never your email.</p>
    </div>
  );
}

// ───────────────────────── choose a username ─────────────────────────

function CreateProfile({ auth }: { auth: Auth }) {
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      auth.setProfile(await createProfile(auth.session!.user.id, username, name));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="animate-fade-up space-y-3 pt-6">
      <h1 className="text-center font-serif text-[30px] font-bold">Pick a username</h1>
      <p className="text-center text-[15px] text-muted">Friends use it to find you.</p>
      <label className="block pt-2">
        <span className="mb-1 block text-[14px] font-semibold">Username</span>
        <div className="flex items-center rounded-xl border-2 border-line px-4 focus-within:border-fg">
          <span className="text-[16px] text-muted">@</span>
          <input
            className="w-full bg-transparent py-3 pl-1 text-[16px] outline-none"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="mathwiz"
            value={username}
            onChange={(e) => setUsername(cleanUsername(e.target.value))}
            required
          />
        </div>
        <span className="mt-1 block text-[12px] text-muted">3–20 lowercase letters, numbers or _</span>
      </label>
      <label className="block">
        <span className="mb-1 block text-[14px] font-semibold">Display name</span>
        <input className={inputCls} placeholder="Alex" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button className={primaryBtn} disabled={busy || username.length < 3}>
        {busy ? 'Saving…' : 'Continue'}
      </button>
      <ErrorText error={error} />
    </form>
  );
}

// ───────────────────────── leaderboard ─────────────────────────

const TILE_CLS: Record<string, string> = { f: 'bg-ok', s: 'bg-warn', m: 'bg-miss' };

/** Today among friends. Uploads my own result first (if given) so I'm included. */
export function FriendsLeaderboard({ auth, date, mine, onFindFriends }: { auth: Auth; date: string; mine?: DailyRecord | null; onFindFriends?: () => void }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const me = auth.profile?.id;

  useEffect(() => {
    if (!me) return;
    let live = true;
    (async () => {
      try {
        if (mine?.finished) await uploadResult(me, mine);
        const r = await getLeaderboard(me, date);
        if (live) setRows(r);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [me, date, mine]);

  if (error) return <p className="text-[14px] text-muted">Couldn’t load friends’ scores: {error}</p>;
  if (!rows) return <p className="text-[14px] text-muted">Loading…</p>;
  const others = rows.filter((r) => !r.me).length;

  return (
    <div>
      <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {rows.map((r, i) => (
          <li key={r.profile.id} className={`flex items-center gap-3 px-3 py-2.5 ${r.me ? 'bg-card' : ''}`}>
            <span className="w-5 text-center text-[15px] font-bold tabular-nums text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">
                {r.profile.display_name}
                {r.me && <span className="font-normal text-muted"> (you)</span>}
              </span>
              <span className="mt-0.5 flex gap-[2px]">
                {r.tiles.split('').map((t, j) => (
                  <span key={j} className={`h-2 w-2 rounded-[2px] ${TILE_CLS[t]}`} />
                ))}
              </span>
            </span>
            <span className="text-right tabular-nums">
              <span className="block text-[16px] font-bold">{r.score}/10</span>
              <span className="block text-[12px] text-muted">{formatSeconds(r.total_ms)}</span>
            </span>
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-3 text-[14px] text-muted">No one has finished today’s puzzle yet.</li>}
      </ol>
      {others === 0 && (
        <p className="mt-2 text-[14px] text-muted">
          None of your friends have played yet.{' '}
          {onFindFriends && (
            <button onClick={onFindFriends} className="font-semibold text-fg underline underline-offset-2">
              Invite some
            </button>
          )}
        </p>
      )}
    </div>
  );
}

// ───────────────────────── signed-in friends hub ─────────────────────────

type HubProps = {
  auth: Auth;
  today: string;
  daily: DailyRecord | null;
  pendingAdd: string | null;
  clearPendingAdd: () => void;
  onToast: (m: string) => void;
};

function FriendsHub({ auth, today, daily, pendingAdd, clearPendingAdd, onToast }: HubProps) {
  const me = auth.profile!;
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    listFriends(me.id)
      .then(setFriends)
      .catch((e) => setError((e as Error).message));
  }, [me.id]);
  useEffect(refresh, [refresh]);

  const act = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      if (msg) onToast(msg);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    const o: ShareOutcome = await shareResults(`Add me on Mental Math, the daily mental math puzzle: ${inviteUrl(me.username)}`);
    if (o === 'copied') onToast('Invite link copied');
  };

  const incoming = friends?.filter((f) => f.status === 'pending' && f.incoming) ?? [];
  const outgoing = friends?.filter((f) => f.status === 'pending' && !f.incoming) ?? [];
  const accepted = friends?.filter((f) => f.status === 'accepted') ?? [];

  return (
    <div className="animate-fade-up pt-5 pb-10">
      {/* invite link that brought them here */}
      {pendingAdd && pendingAdd !== me.username && (
        <div className="mb-4 rounded-xl border-2 border-ok p-4">
          <p className="text-[15px]">
            Add <b>@{pendingAdd}</b> as a friend?
          </p>
          <div className="mt-3 flex gap-2">
            <button
              disabled={busy}
              onClick={() => act(() => addFriend(me, pendingAdd)).then(clearPendingAdd)}
              className={`${smallBtn} bg-ok text-white`}
            >
              Add friend
            </button>
            <button onClick={clearPendingAdd} className={`${smallBtn} border border-line`}>
              Not now
            </button>
          </div>
        </div>
      )}

      {/* me */}
      <div className="flex items-center justify-between rounded-xl bg-card px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-[17px] font-bold">{me.display_name}</div>
          <div className="text-[14px] text-muted">@{me.username}</div>
        </div>
        <button onClick={invite} className={`${smallBtn} bg-accent text-accent-fg`}>
          Invite friends
        </button>
      </div>

      <SectionTitle>Today’s puzzle</SectionTitle>
      {daily?.finished ? (
        <FriendsLeaderboard auth={auth} date={today} mine={daily} onFindFriends={invite} />
      ) : (
        <p className="rounded-xl border border-line px-4 py-3 text-[14px] text-muted">Finish today’s Daily Challenge to see your friends’ scores. No spoilers before then.</p>
      )}

      <SectionTitle>Add a friend</SectionTitle>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            const msg = await addFriend(me, username);
            setUsername('');
            return msg;
          });
        }}
      >
        <div className="flex flex-1 items-center rounded-xl border-2 border-line px-3 focus-within:border-fg">
          <span className="text-muted">@</span>
          <input
            className="w-full bg-transparent py-2.5 pl-1 text-[16px] outline-none"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="username"
            value={username}
            onChange={(e) => setUsername(cleanUsername(e.target.value))}
          />
        </div>
        <button disabled={busy || username.length < 3} className="rounded-xl bg-accent px-5 text-[15px] font-bold text-accent-fg disabled:opacity-50">
          Add
        </button>
      </form>
      <ErrorText error={error} />

      {incoming.length > 0 && (
        <>
          <SectionTitle>Requests ({incoming.length})</SectionTitle>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {incoming.map((f) => (
              <li key={f.other.id} className="flex items-center gap-2 px-3 py-2.5">
                <PersonLabel f={f} />
                <button disabled={busy} onClick={() => act(async () => (await acceptFriend(me.id, f.other.id), `You and @${f.other.username} are now friends!`))} className={`${smallBtn} bg-ok text-white`}>
                  Accept
                </button>
                <button disabled={busy} onClick={() => act(() => removeFriend(me.id, f.other.id))} className={`${smallBtn} border border-line`}>
                  Decline
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <SectionTitle>Friends {friends ? `(${accepted.length})` : ''}</SectionTitle>
      {!friends ? (
        <p className="text-[14px] text-muted">Loading…</p>
      ) : accepted.length === 0 ? (
        <p className="text-[14px] text-muted">No friends yet. Send your invite link or add someone by username.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {accepted.map((f) => (
            <li key={f.other.id} className="flex items-center gap-2 px-3 py-2.5">
              <PersonLabel f={f} />
              <button
                disabled={busy}
                aria-label={`Remove ${f.other.display_name}`}
                onClick={() => {
                  if (confirm(`Remove ${f.other.display_name} from your friends?`)) act(() => removeFriend(me.id, f.other.id));
                }}
                className={`${smallBtn} text-muted`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {outgoing.length > 0 && (
        <>
          <SectionTitle>Sent requests</SectionTitle>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {outgoing.map((f) => (
              <li key={f.other.id} className="flex items-center gap-2 px-3 py-2.5">
                <PersonLabel f={f} />
                <span className="text-[13px] text-muted">Pending</span>
                <button disabled={busy} onClick={() => act(() => removeFriend(me.id, f.other.id))} className={`${smallBtn} text-muted`}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <button onClick={() => signOut()} className="mt-8 block w-full text-center text-[14px] text-muted underline underline-offset-2">
        Sign out
      </button>
    </div>
  );
}

function PersonLabel({ f }: { f: Friend }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] font-semibold">{f.other.display_name}</span>
      <span className="block text-[13px] text-muted">@{f.other.username}</span>
    </span>
  );
}

// ───────────────────────── screen ─────────────────────────

export default function FriendsScreen(props: HubProps) {
  const { auth } = props;
  if (!auth.ready) return <p className="pt-10 text-center text-muted">Loading…</p>;
  if (!auth.session) {
    return (
      <>
        {props.pendingAdd && (
          <p className="mt-5 rounded-xl bg-card px-4 py-3 text-center text-[15px]">
            <b>@{props.pendingAdd}</b> invited you. Sign in to add them as a friend.
          </p>
        )}
        <SignIn />
      </>
    );
  }
  if (!auth.profile) return <CreateProfile auth={auth} />;
  return <FriendsHub {...props} />;
}
