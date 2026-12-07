/**
 * Accounts + friends, backed by Supabase (auth + Postgres with row-level
 * security). Entirely optional: without the two env vars below the app runs
 * in guest-only mode exactly as before.
 */
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import type { DailyRecord } from './storage';
import { tileFor } from './share';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const socialEnabled = Boolean(url && key);

export const supabase: SupabaseClient | null = socialEnabled
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : null;

export type Profile = { id: string; username: string; display_name: string };

export type Friend = {
  other: Profile;
  status: 'pending' | 'accepted';
  /** true when they sent the request to me */
  incoming: boolean;
};

export type LeaderRow = { profile: Profile; score: number; total_ms: number; tiles: string; me: boolean };

const db = () => {
  if (!supabase) throw new Error('Accounts are not set up for this app yet.');
  return supabase;
};

/** Turn Supabase/Postgres errors into something a player can read. */
function friendly(e: { message?: string; code?: string } | null | undefined, fallback = 'Something went wrong. Try again.'): Error {
  if (!e) return new Error(fallback);
  if (e.code === '23505') return new Error('That already exists.');
  if (/fetch|network/i.test(e.message ?? '')) return new Error('You seem to be offline.');
  return new Error(e.message || fallback);
}

// ───────────────────────── auth ─────────────────────────

/** Email a one-time code. Codes (not magic links) work inside an installed iPhone PWA. */
export async function sendCode(email: string) {
  const { error } = await db().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw friendly(error);
}

export async function verifyCode(email: string, token: string) {
  const { error } = await db().auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw friendly(error, 'That code didn’t work. Check it or request a new one.');
}

export async function signOut() {
  await db().auth.signOut();
}

// ───────────────────────── profiles ─────────────────────────

const PROFILE_COLS = 'id, username, display_name';

export async function getProfile(id: string): Promise<Profile | null> {
  const { data, error } = await db().from('profiles').select(PROFILE_COLS).eq('id', id).maybeSingle();
  if (error) throw friendly(error);
  return data as Profile | null;
}

export const cleanUsername = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);

export async function createProfile(id: string, username: string, displayName: string): Promise<Profile> {
  const u = cleanUsername(username);
  if (u.length < 3) throw new Error('Usernames need 3–20 letters, numbers or _.');
  const name = displayName.trim().slice(0, 30) || u;
  const { data, error } = await db().from('profiles').insert({ id, username: u, display_name: name }).select(PROFILE_COLS).single();
  if (error?.code === '23505') throw new Error(`@${u} is taken. Try another.`);
  if (error) throw friendly(error);
  return data as Profile;
}

// ───────────────────────── friends ─────────────────────────

type FriendshipRow = {
  requester: string;
  addressee: string;
  status: 'pending' | 'accepted';
  requester_profile: Profile;
  addressee_profile: Profile;
};

export async function listFriends(me: string): Promise<Friend[]> {
  const { data, error } = await db()
    .from('friendships')
    .select(
      `requester, addressee, status,
       requester_profile:profiles!friendships_requester_fkey(${PROFILE_COLS}),
       addressee_profile:profiles!friendships_addressee_fkey(${PROFILE_COLS})`,
    );
  if (error) throw friendly(error);
  return ((data ?? []) as unknown as FriendshipRow[])
    .map((r) => {
      const incoming = r.addressee === me;
      return { other: incoming ? r.requester_profile : r.addressee_profile, status: r.status, incoming };
    })
    .sort((a, b) => a.other.display_name.localeCompare(b.other.display_name));
}

/** Send a request — or accept theirs if they already asked you. Returns a status message. */
export async function addFriend(me: Profile, username: string): Promise<string> {
  const u = cleanUsername(username.replace(/^@/, ''));
  if (!u) throw new Error('Type a username.');
  if (u === me.username) throw new Error('That’s you!');
  const { data: other, error } = await db().from('profiles').select(PROFILE_COLS).eq('username', u).maybeSingle();
  if (error) throw friendly(error);
  if (!other) throw new Error(`No player called @${u}.`);

  const existing = (await listFriends(me.id)).find((f) => f.other.id === other.id);
  if (existing?.status === 'accepted') return `You and @${u} are already friends.`;
  if (existing?.incoming) {
    await acceptFriend(me.id, other.id);
    return `You and @${u} are now friends!`;
  }
  if (existing) return `Request to @${u} is still pending.`;

  const { error: insErr } = await db().from('friendships').insert({ requester: me.id, addressee: other.id });
  if (insErr) throw friendly(insErr);
  return `Friend request sent to @${u}.`;
}

export async function acceptFriend(me: string, requester: string) {
  const { error } = await db().from('friendships').update({ status: 'accepted' }).eq('requester', requester).eq('addressee', me);
  if (error) throw friendly(error);
}

/** Decline, cancel or unfriend: deletes the row in either direction. */
export async function removeFriend(me: string, other: string) {
  const { error } = await db()
    .from('friendships')
    .delete()
    .or(`and(requester.eq.${me},addressee.eq.${other}),and(requester.eq.${other},addressee.eq.${me})`);
  if (error) throw friendly(error);
}

// ───────────────────────── daily results ─────────────────────────

export function inviteUrl(username: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}?add=${encodeURIComponent(username)}`;
}

/** Upload a finished daily. First write wins; re-uploading is a harmless no-op. */
export async function uploadResult(me: string, rec: DailyRecord) {
  if (!rec.finished || rec.answers.length !== 10) return;
  const { error } = await db()
    .from('daily_results')
    .upsert(
      {
        user_id: me,
        date: rec.date,
        score: rec.answers.filter((a) => a.correct).length,
        total_ms: Math.max(1, Math.round(rec.totalMs)),
        tiles: rec.answers.map((a) => tileFor(a)[0]).join(''),
      },
      { onConflict: 'user_id,date', ignoreDuplicates: true },
    );
  if (error) throw friendly(error);
}

/** Push every finished daily stored on this device (e.g. games played before signing in). */
export async function uploadLocalHistory(me: string) {
  const records: DailyRecord[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith('mm:daily:')) continue;
    try {
      const r = JSON.parse(localStorage.getItem(k)!) as DailyRecord;
      if (r.finished) records.push(r);
    } catch {
      /* ignore corrupt entries */
    }
  }
  for (const r of records) await uploadResult(me, r).catch(() => undefined);
}

/** Today's results for me + my friends (row-level security filters out everyone else). */
export async function getLeaderboard(me: string, date: string): Promise<LeaderRow[]> {
  const { data, error } = await db()
    .from('daily_results')
    .select(`user_id, score, total_ms, tiles, profile:profiles(${PROFILE_COLS})`)
    .eq('date', date);
  if (error) throw friendly(error);
  type Row = { user_id: string; score: number; total_ms: number; tiles: string; profile: Profile };
  return ((data ?? []) as unknown as Row[])
    .map((r) => ({ profile: r.profile, score: r.score, total_ms: r.total_ms, tiles: r.tiles, me: r.user_id === me }))
    .sort((a, b) => b.score - a.score || a.total_ms - b.total_ms);
}

// ───────────────────────── React hook ─────────────────────────

export type Auth = {
  enabled: boolean;
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  setProfile: (p: Profile | null) => void;
};

export function useAuth(): Auth {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(!socialEnabled);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) {
      setProfile(null);
      return;
    }
    let live = true;
    getProfile(uid)
      .then((p) => live && setProfile(p))
      .catch(() => undefined)
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [uid]);

  const set = useCallback((p: Profile | null) => setProfile(p), []);
  return { enabled: socialEnabled, ready, session, profile, setProfile: set };
}
