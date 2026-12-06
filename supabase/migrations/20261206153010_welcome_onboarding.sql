-- Authenticated entry points must enforce the same catalogue boundary as the UI.
create or replace function madzone.require_player_profile() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'is_anonymous') = 'true' or not exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and nickname is not null and home_city is not null
  ) then raise exception 'profile_required' using errcode = '42501'; end if;
end;
$$;

revoke execute on function public.game_catalog(text, timestamptz, uuid),
  madzone.game_catalog(text, timestamptz, uuid) from anon;

create or replace function public.game_catalog(city text default null, since timestamptz default null, game uuid default null)
returns jsonb language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.game_catalog(city, since, game);
end;
$$;

create function madzone.player_handle_available(p_handle text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select viewer.id is not null and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
    and p_handle collate "C" ~ '^[a-z0-9_]{3,24}$'
    and not exists (
      select 1 from public.profiles p where lower(p.nickname) = p_handle and p.id <> viewer.id
    )
  from (select auth.uid() as id) viewer;
$$;

create function public.player_handle_available(p_handle text) returns boolean
language sql stable set search_path = ''
as $$ select madzone.player_handle_available(p_handle); $$;

create table madzone.entry_documents (
  kind text not null check (kind in ('rules', 'privacy', 'consent')),
  version text not null check (length(btrim(version)) between 1 and 40),
  title text not null check (length(btrim(title)) between 1 and 100),
  body text not null check (length(btrim(body)) > 0),
  is_current boolean not null default false,
  primary key (kind, version)
);
create unique index entry_documents_current_key on madzone.entry_documents (kind) where is_current;

create table madzone.entry_acceptances (
  player_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('rules', 'consent')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (player_id, kind, version),
  foreign key (kind, version) references madzone.entry_documents (kind, version)
);

alter table madzone.entry_documents enable row level security;
alter table madzone.entry_acceptances enable row level security;
revoke all on madzone.entry_documents, madzone.entry_acceptances from public, anon, authenticated;

create function madzone.entry_documents(p_kind text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'kind', d.kind, 'version', d.version, 'title', d.title,
    'body', case when p_kind = d.kind then d.body end
  )) order by case d.kind when 'rules' then 1 when 'privacy' then 2 else 3 end), '[]'::jsonb)
  from madzone.entry_documents d where d.is_current and (p_kind is null or d.kind = p_kind);
$$;

create function public.entry_documents(p_kind text default null) returns jsonb
language sql stable set search_path = ''
as $$ select madzone.entry_documents(p_kind); $$;

create function madzone.record_entry_acceptances(p_acceptances jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare player uuid := (select auth.uid());
begin
  if player is null or (select auth.jwt() ->> 'is_anonymous') = 'true' then raise insufficient_privilege; end if;
  lock table madzone.entry_documents in share mode;
  if exists (
    select 1 from madzone.entry_documents d where d.is_current and d.kind in ('rules', 'consent')
      and (p_acceptances ->> d.kind) is distinct from d.version
  ) then raise exception 'entry_documents_changed'; end if;
  insert into madzone.entry_acceptances (player_id, kind, version)
    select player, d.kind, d.version from madzone.entry_documents d
    where d.is_current and d.kind in ('rules', 'consent')
    on conflict do nothing;
end;
$$;

create function madzone.require_entry_acceptances() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'is_anonymous') = 'true' then raise insufficient_privilege; end if;
  if new.nickname is null or new.home_city is null then return new; end if;
  -- The existing atomic upsert also fires an INSERT trigger for established profiles.
  if exists (select 1 from public.profiles p where p.id = new.id and p.nickname is not null and p.home_city is not null) then
    return new;
  end if;
  lock table madzone.entry_documents in share mode;
  if exists (
    select 1 from madzone.entry_documents d where d.is_current and d.kind in ('rules', 'consent') and not exists (
      select 1 from madzone.entry_acceptances a
      where a.player_id = new.id and a.kind = d.kind and a.version = d.version
    )
  ) then raise exception 'entry_documents_changed'; end if;
  return new;
end;
$$;

create trigger require_entry_acceptances before insert or update of nickname, home_city on public.profiles
  for each row execute function madzone.require_entry_acceptances();

create function public.complete_player_profile(p_nickname text, p_city text, p_name text, p_acceptances jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.record_entry_acceptances(p_acceptances);
  perform public.save_player_profile(p_nickname, p_city, p_name, true);
end;
$$;

revoke execute on function madzone.player_handle_available(text), public.player_handle_available(text),
  madzone.entry_documents(text), public.entry_documents(text), madzone.record_entry_acceptances(jsonb),
  madzone.require_entry_acceptances(), public.complete_player_profile(text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function madzone.player_handle_available(text), public.player_handle_available(text),
  madzone.record_entry_acceptances(jsonb), public.complete_player_profile(text, text, text, jsonb)
  to authenticated;
grant execute on function madzone.entry_documents(text), public.entry_documents(text) to anon, authenticated;

create or replace function madzone.team_workspace() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  membership as (
    select team.id, team.name, team.captain_id
    from viewer
    join madzone.team_members member on member.user_id = viewer.id
    join madzone.teams team on team.id = member.team_id
  )
  select jsonb_build_object(
    'hasProfile', exists (select 1 from public.profiles profile where profile.id = viewer.id and profile.nickname is not null),
    'canCreate', not exists (select 1 from membership)
      and exists (select 1 from madzone.team_creators creator where creator.user_id = viewer.id),
    'team', (
      select jsonb_build_object(
        'name', membership.name,
        'isCaptain', coalesce(membership.captain_id = viewer.id, false),
        'members', (
          select jsonb_agg(
            jsonb_build_object('id', member.user_id, 'nickname', profile.nickname, 'displayName', profile.display_name, 'isCaptain', member.user_id = membership.captain_id)
            order by (member.user_id = membership.captain_id) desc, lower(profile.nickname)
          )
          from madzone.team_members member
          join public.profiles profile on profile.id = member.user_id
          where member.team_id = membership.id
        )
      )
      from membership
    ),
    'invites', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', invite.id, 'teamName', team.name) order by invite.created_at desc
      )
      from madzone.team_invites invite
      join madzone.teams team on team.id = invite.team_id
      where invite.invitee_id = viewer.id and invite.status = 'pending'
    ), '[]'::jsonb)
  )
  from viewer
  where viewer.id is not null;
$$;
