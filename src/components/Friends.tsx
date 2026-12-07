import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  acceptFriend,
  addFriend,
  claimOwner,
  cleanUsername,
  createInvite,
  getInviteInfo,
  getLeaderboard,
  hasOwner,
  inviteLink,
  listFriends,
  listInvites,
  redeemInvite,
  removeFriend,
  revokeInvite,
  sendCode,
  signOut,
  uploadResult,
  verifyCode,
  type Auth,
  type Friend,
  type Invite,
  type InviteInfo,
  type LeaderRow,
} from '../lib/social';
import { copyText, formatSeconds, shareResults } from '../lib/share';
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

/** Shows who invited you (or that the link is dead) before and after signing in. */
function useInvite(code: string | null) {
  const [info, setInfo] = useState<InviteInfo | undefined>(code ? undefined : null);
  useEffect(() => {
    if (!code) return;
    getInviteInfo(code)
      .then(setInfo)
      .catch(() => setInfo(null));
  }, [code]);
  return info;
}

function InviteBanner({ info }: { info: InviteInfo | undefined }) {
  if (info === undefined) return null;
  if (!info || !info.usable)
    return (
      <p className="mt-5 rounded-xl border-2 border-bad px-4 py-3 text-center text-[15px]">
        This invite link has already been used or was revoked. Each link only works once, so ask for a new one.
      </p>
    );
  return (
    <p className="mt-5 rounded-xl bg-card px-4 py-3 text-center text-[15px]">
      <b>{info.inviter}</b> invited you to Mental Math. Sign in to accept.
    </p>
  );
}

// ───────────────────────── sign in ─────────────────────────

function SignIn({ invited }: { invited: boolean }) {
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

  return (
    <div className="animate-fade-up pt-6">
      <h1 className="text-center font-serif text-[30px] font-bold">Play with friends</h1>
      <p className="mx-auto mt-2 max-w-[20rem] text-center text-[15px] text-muted">
        {invited
          ? 'Sign in with your email. We’ll send you a sign-in link, no password needed.'
          : 'Friends are invite-only. If you already have an account, sign in with the link we email you.'}
      </p>
      {step === 'email' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await sendCode(email.trim());
              setStep('code');
            });
          }}
          className="mt-6 space-y-3"
        >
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
            {busy ? 'Sending…' : 'Email me a sign-in link'}
          </button>
          <ErrorText error={error} />
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => verifyCode(email.trim(), code.trim()));
          }}
          className="mt-6 space-y-3"
        >
          <p className="text-center text-[15px]">
            Check <b>{email}</b> and tap <b>Sign in</b> in the email. It opens this app signed in.
          </p>
          <p className="text-center text-[13px] text-muted">If your email has a 6-digit code instead, enter it here.</p>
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

// ───────────────────────── join: redeem an invite, or claim ownership ─────────────────────────

function Join({ auth, inviteCode, info, onUsedInvite }: { auth: Auth; inviteCode: string | null; info: InviteInfo | undefined; onUsedInvite: () => void }) {
  const [owner, setOwner] = useState<boolean | null>(null); // does an owner exist?
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    hasOwner()
      .then(setOwner)
      .catch(() => setOwner(true));
  }, []);

  const canRedeem = Boolean(inviteCode && info?.usable);
  const canClaim = owner === false && !canRedeem;

  if (owner === null || (inviteCode && info === undefined)) return <p className="pt-10 text-center text-muted">Loading…</p>;

  if (!canRedeem && !canClaim) {
    return (
      <div className="animate-fade-up pt-8 text-center">
        <h1 className="font-serif text-[28px] font-bold">Invite only</h1>
        <p className="mx-auto mt-2 max-w-[20rem] text-[15px] text-muted">
          Friends on Mental Math are private. You need a personal invite link from the owner to join. Each link works once.
        </p>
        <p className="mt-4 text-[14px] text-muted">You can still play the Daily Challenge and Practice as a guest.</p>
        <button onClick={() => signOut()} className="mt-6 text-[14px] text-muted underline underline-offset-2">
          Sign out
        </button>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const p = canRedeem ? await redeemInvite(inviteCode!, username, name) : await claimOwner(username, name);
      if (canRedeem) onUsedInvite();
      auth.setProfile(p);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="animate-fade-up space-y-3 pt-6">
      <h1 className="text-center font-serif text-[30px] font-bold">{canClaim ? 'Set up as owner' : 'Pick a username'}</h1>
      <p className="text-center text-[15px] text-muted">
        {canClaim
          ? 'You’re the first one here, so this account becomes the owner. Only the owner can invite people.'
          : `Joining with ${info!.inviter}’s invite. You’ll be friends right away.`}
      </p>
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
        {busy ? 'Saving…' : canClaim ? 'Become owner' : 'Join'}
      </button>
      <ErrorText error={error} />
    </form>
  );
}

// ───────────────────────── leaderboard ─────────────────────────

const TILE_CLS: Record<string, string> = { f: 'bg-ok', s: 'bg-warn', m: 'bg-miss' };

/** Today among friends. Uploads my own result first (if given) so I'm included. */
export function FriendsLeaderboard({ auth, date, mine }: { auth: Auth; date: string; mine?: DailyRecord | null }) {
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
      {others === 0 && <p className="mt-2 text-[14px] text-muted">None of your friends have finished today’s puzzle yet.</p>}
    </div>
  );
}

// ───────────────────────── owner: invite links ─────────────────────────

function InvitesPanel({ onToast }: { onToast: (m: string) => void }) {
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    listInvites()
      .then(setInvites)
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(refresh, [refresh]);

  const send = async (code: string, who: string | null) => {
    const o = await shareResults(`${who ? `${who}, here’s` : 'Here’s'} your personal invite to Mental Math (works once): ${inviteLink(code)}`);
    if (o === 'copied') onToast('Invite link copied');
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const code = await createInvite(note);
      const who = note.trim() || null;
      setNote('');
      refresh();
      await send(code, who);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const unused = invites?.filter((i) => !i.used_by) ?? [];
  const used = invites?.filter((i) => i.used_by) ?? [];

  return (
    <>
      <SectionTitle>Invite someone</SectionTitle>
      <p className="mb-2 text-[14px] text-muted">Only you can invite. Each link works for one person, then stops working, so it can’t be passed around.</p>
      <form onSubmit={create} className="flex gap-2">
        <input className={`${inputCls} py-2.5`} placeholder="Who’s it for? (optional)" maxLength={40} value={note} onChange={(e) => setNote(e.target.value)} />
        <button disabled={busy} className="shrink-0 rounded-xl bg-accent px-4 text-[15px] font-bold text-accent-fg disabled:opacity-50">
          {busy ? '…' : 'Create link'}
        </button>
      </form>
      <ErrorText error={error} />

      {unused.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {unused.map((i) => (
            <li key={i.code} className="flex items-center gap-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{i.note || 'Invite link'}</span>
                <span className="block text-[13px] text-muted">Not used yet</span>
              </span>
              <button
                onClick={async () => (await copyText(inviteLink(i.code))) === 'copied' && onToast('Invite link copied')}
                className={`${smallBtn} border border-line`}
              >
                Copy
              </button>
              <button
                onClick={async () => {
                  if (!confirm('Revoke this invite link? Anyone who has it won’t be able to join.')) return;
                  try {
                    await revokeInvite(i.code);
                    refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
                className={`${smallBtn} text-bad`}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      {used.length > 0 && (
        <p className="mt-3 text-[13px] text-muted">
          Used: {used.map((i) => `${i.note ? `${i.note} → ` : ''}@${i.used_by!.username}`).join(', ')}
        </p>
      )}
    </>
  );
}

// ───────────────────────── signed-in friends hub ─────────────────────────

type HubProps = {
  auth: Auth;
  today: string;
  daily: DailyRecord | null;
  onToast: (m: string) => void;
};

function FriendsHub({ auth, today, daily, onToast }: HubProps) {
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

  const incoming = friends?.filter((f) => f.status === 'pending' && f.incoming) ?? [];
  const outgoing = friends?.filter((f) => f.status === 'pending' && !f.incoming) ?? [];
  const accepted = friends?.filter((f) => f.status === 'accepted') ?? [];

  return (
    <div className="animate-fade-up pt-5 pb-10">
      <div className="flex items-center justify-between rounded-xl bg-card px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-[17px] font-bold">{me.display_name}</div>
          <div className="text-[14px] text-muted">@{me.username}</div>
        </div>
        {me.is_owner && <span className="rounded-full bg-ok px-2.5 py-1 text-[12px] font-bold text-white">Owner</span>}
      </div>

      <SectionTitle>Today’s puzzle</SectionTitle>
      {daily?.finished ? (
        <FriendsLeaderboard auth={auth} date={today} mine={daily} />
      ) : (
        <p className="rounded-xl border border-line px-4 py-3 text-[14px] text-muted">Finish today’s Daily Challenge to see your friends’ scores. No spoilers before then.</p>
      )}

      {me.is_owner && <InvitesPanel onToast={onToast} />}

      <SectionTitle>Add a friend</SectionTitle>
      <p className="mb-2 text-[14px] text-muted">Only people already invited to Mental Math can be added, and they have to accept.</p>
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
                <button
                  disabled={busy}
                  onClick={() => act(async () => (await acceptFriend(me.id, f.other.id), `You and @${f.other.username} are now friends!`))}
                  className={`${smallBtn} bg-ok text-white`}
                >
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
        <p className="text-[14px] text-muted">{me.is_owner ? 'No friends yet. Create an invite link above.' : 'No friends yet.'}</p>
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

type ScreenProps = HubProps & { inviteCode: string | null; clearInvite: () => void };

export default function FriendsScreen({ inviteCode, clearInvite, ...props }: ScreenProps) {
  const { auth } = props;
  const info = useInvite(inviteCode);
  // Already a member: a leftover invite on this device is no use to anyone.
  const member = Boolean(auth.profile);
  useEffect(() => {
    if (member && inviteCode) clearInvite();
  }, [member, inviteCode, clearInvite]);
  // Dead link: show the banner this time, but don't reopen it on every launch.
  const dead = info !== undefined && !info?.usable;
  useEffect(() => {
    if (dead) localStorage.removeItem('mm:invite');
  }, [dead]);
  if (!auth.ready) return <p className="pt-10 text-center text-muted">Loading…</p>;
  if (!auth.session) {
    return (
      <>
        {inviteCode && <InviteBanner info={info} />}
        <SignIn invited={Boolean(info?.usable)} />
      </>
    );
  }
  if (!auth.profile) {
    return (
      <>
        {inviteCode && info !== undefined && !info?.usable && <InviteBanner info={info} />}
        <Join auth={auth} inviteCode={inviteCode} info={info} onUsedInvite={clearInvite} />
      </>
    );
  }
  return <FriendsHub {...props} />;
}
