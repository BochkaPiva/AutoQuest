create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (
    char_length(nickname) between 3 and 24
    and nickname = btrim(nickname)
    and nickname ~ '^[[:alnum:]_ -]+$'
  )
);

create unique index profiles_nickname_key on public.profiles (lower(nickname));

alter table public.profiles enable row level security;

revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update on public.profiles to authenticated;

create policy "Read own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Create own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "Update own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
