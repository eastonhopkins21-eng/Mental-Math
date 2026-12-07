-- Mental Math: accounts, friends and daily results.
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to re-run: it only creates what is missing.

-- ───────────── profiles: one per signed-in user ─────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: signed-in users can read" on public.profiles;
create policy "profiles: signed-in users can read" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles: create own" on public.profiles;
create policy "profiles: create own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ───────────── friendships: a request that becomes 'accepted' ─────────────
create table if not exists public.friendships (
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

-- only one row per pair, whichever direction it was sent
create unique index if not exists friendships_one_per_pair
  on public.friendships (least(requester, addressee), greatest(requester, addressee));

alter table public.friendships enable row level security;

drop policy if exists "friendships: see own" on public.friendships;
create policy "friendships: see own" on public.friendships
  for select to authenticated using (auth.uid() in (requester, addressee));

drop policy if exists "friendships: send request" on public.friendships;
create policy "friendships: send request" on public.friendships
  for insert to authenticated with check (requester = auth.uid() and status = 'pending');

drop policy if exists "friendships: accept request" on public.friendships;
create policy "friendships: accept request" on public.friendships
  for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');

drop policy if exists "friendships: remove" on public.friendships;
create policy "friendships: remove" on public.friendships
  for delete to authenticated using (auth.uid() in (requester, addressee));

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

-- ───────────── daily_results: one row per user per day, never edited ─────────────
create table if not exists public.daily_results (
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  score int not null check (score between 0 and 10),
  total_ms int not null check (total_ms > 0),
  -- one letter per problem: f = fast, s = slow, m = missed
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
-- (no update/delete policy: a submitted daily result is final)

grant select, insert, update, delete on public.profiles, public.friendships, public.daily_results to authenticated;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
