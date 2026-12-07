-- Mental Math: private, invite-only accounts + friends + daily results.
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to re-run.
--
-- Rules enforced here (not just in the app):
--   • Only the owner can create invite links. Each link works exactly once.
--   • Nobody gets a profile without a valid unused invite (except the very
--     first owner claim). Without a profile you can't see or be seen.
--   • Redeeming an invite makes you friends with the owner automatically.
--   • Members (all approved via the owner's invites) can friend each other,
--     and the other person must accept.
--   • You only ever see results from yourself and accepted friends, and a
--     submitted daily result can't be edited.

-- ───────────── profiles ─────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists is_owner boolean not null default false;
create unique index if not exists profiles_single_owner on public.profiles (is_owner) where is_owner;

alter table public.profiles enable row level security;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid());
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_owner from profiles where id = auth.uid()), false);
$$;

drop policy if exists "profiles: signed-in users can read" on public.profiles;
drop policy if exists "profiles: members can read" on public.profiles;
create policy "profiles: members can read" on public.profiles
  for select to authenticated using (public.is_member());

-- profiles are only created through claim_owner() / redeem_invite() below
drop policy if exists "profiles: create own" on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;

-- ───────────── invites: single-use links, owner only ─────────────
create table if not exists public.invites (
  code text primary key,
  created_by uuid not null references public.profiles (id) on delete cascade,
  note text check (note is null or char_length(note) <= 40),
  created_at timestamptz not null default now(),
  used_by uuid references public.profiles (id) on delete set null,
  used_at timestamptz
);

alter table public.invites enable row level security;

drop policy if exists "invites: owner reads" on public.invites;
create policy "invites: owner reads" on public.invites
  for select to authenticated using (created_by = auth.uid() and public.is_owner());

drop policy if exists "invites: owner revokes unused" on public.invites;
create policy "invites: owner revokes unused" on public.invites
  for delete to authenticated using (created_by = auth.uid() and used_by is null);

-- ───────────── friendships ─────────────
create table if not exists public.friendships (
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create unique index if not exists friendships_one_per_pair
  on public.friendships (least(requester, addressee), greatest(requester, addressee));

alter table public.friendships enable row level security;

drop policy if exists "friendships: see own" on public.friendships;
create policy "friendships: see own" on public.friendships
  for select to authenticated using (auth.uid() in (requester, addressee));

drop policy if exists "friendships: send request" on public.friendships;
create policy "friendships: send request" on public.friendships
  for insert to authenticated with check (requester = auth.uid() and status = 'pending' and public.is_member());

drop policy if exists "friendships: accept request" on public.friendships;
create policy "friendships: accept request" on public.friendships
  for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');

drop policy if exists "friendships: remove" on public.friendships;
create policy "friendships: remove" on public.friendships
  for delete to authenticated using (auth.uid() in (requester, addressee));

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

-- ───────────── daily results ─────────────
create table if not exists public.daily_results (
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  score int not null check (score between 0 and 10),
  total_ms int not null check (total_ms > 0),
  tiles text not null check (tiles ~ '^[fsm]{10}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.daily_results enable row level security;

drop policy if exists "results: read own and friends'" on public.daily_results;
create policy "results: read own and friends'" on public.daily_results
  for select to authenticated using (user_id = auth.uid() or public.are_friends(auth.uid(), user_id));

drop policy if exists "results: add own" on public.daily_results;
create policy "results: add own" on public.daily_results
  for insert to authenticated with check (user_id = auth.uid());

-- ───────────── RPCs ─────────────

-- Is there an owner yet? (decides whether the first sign-in may claim ownership)
create or replace function public.has_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where is_owner);
$$;

-- The very first person to call this becomes the owner. Fails forever after.
create or replace function public.claim_owner(p_username text, p_display text)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare r profiles;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if exists (select 1 from profiles where is_owner) then raise exception 'This app already has an owner. You need an invite link.'; end if;
  insert into profiles (id, username, display_name, is_owner)
  values (auth.uid(), lower(p_username), p_display, true)
  returning * into r;
  return r;
end;
$$;

-- Owner only: make a new single-use invite code.
create or replace function public.create_invite(p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not public.is_owner() then raise exception 'Only the owner can create invites.'; end if;
  v_code := left(replace(gen_random_uuid()::text, '-', ''), 16);
  insert into invites (code, created_by, note) values (v_code, auth.uid(), nullif(trim(p_note), ''));
  return v_code;
end;
$$;

-- Anyone holding a link can check it before signing in (reveals only the inviter's display name).
create or replace function public.invite_info(p_code text)
returns table (inviter text, usable boolean) language sql stable security definer set search_path = public as $$
  select p.display_name, i.used_by is null
  from invites i join profiles p on p.id = i.created_by
  where i.code = p_code;
$$;

-- Use an invite: creates your profile, burns the code, and friends you with the owner.
create or replace function public.redeem_invite(p_code text, p_username text, p_display text)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare inv invites; r profiles;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then raise exception 'You already have an account.'; end if;
  select * into inv from invites where code = p_code for update;
  if not found or inv.used_by is not null then
    raise exception 'This invite link is invalid or has already been used. Ask for a new one.';
  end if;
  insert into profiles (id, username, display_name)
  values (auth.uid(), lower(p_username), p_display)
  returning * into r;
  update invites set used_by = auth.uid(), used_at = now() where code = p_code;
  insert into friendships (requester, addressee, status) values (inv.created_by, auth.uid(), 'accepted')
  on conflict do nothing;
  return r;
end;
$$;

-- ───────────── privileges ─────────────
revoke all on public.profiles, public.invites, public.friendships, public.daily_results from anon;
revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant select, delete on public.invites to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert on public.daily_results to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function
  public.is_member(), public.is_owner(), public.are_friends(uuid, uuid), public.has_owner(),
  public.claim_owner(text, text), public.create_invite(text), public.redeem_invite(text, text, text)
  to authenticated;
