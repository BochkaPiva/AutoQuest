create schema madzone;

create table madzone.team_creators (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table madzone.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (
    char_length(name) between 3 and 40 and name = btrim(name) and name !~ '[[:cntrl:]]'
  ),
  captain_id uuid unique references public.profiles (id) on delete set null
);

create unique index teams_name_key on madzone.teams (lower(name));

create table madzone.team_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  team_id uuid not null references madzone.teams (id) on delete cascade
);

create index team_members_team_id_idx on madzone.team_members (team_id);

create table madzone.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references madzone.teams (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);

create unique index team_invites_pending_key
  on madzone.team_invites (team_id, invitee_id) where status = 'pending';
create index team_invites_invitee_id_idx on madzone.team_invites (invitee_id);
create index team_invites_team_date_idx on madzone.team_invites (team_id, created_at);

alter table madzone.team_creators enable row level security;
alter table madzone.teams enable row level security;
alter table madzone.team_members enable row level security;
alter table madzone.team_invites enable row level security;

revoke all on schema madzone from public, anon, authenticated;
revoke all on all tables in schema madzone from public, anon, authenticated;

-- The madzone schema stays outside the Data API. Public functions run with caller privileges.
create function madzone.team_workspace() returns jsonb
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
    'hasProfile', exists (select 1 from public.profiles profile where profile.id = viewer.id),
    'canCreate', not exists (select 1 from membership)
      and exists (select 1 from madzone.team_creators creator where creator.user_id = viewer.id),
    'team', (
      select jsonb_build_object(
        'name', membership.name,
        'isCaptain', coalesce(membership.captain_id = viewer.id, false),
        'members', (
          select jsonb_agg(
            jsonb_build_object('nickname', profile.nickname, 'isCaptain', member.user_id = membership.captain_id)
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

create function madzone.create_team(team_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  normalized_name text := btrim(team_name);
  new_team uuid;
begin
  if actor is null or not exists (select 1 from madzone.team_creators where user_id = actor) then
    raise exception 'not_captain';
  end if;
  if not exists (select 1 from public.profiles where id = actor) then
    raise exception 'profile_required';
  end if;
  if exists (select 1 from madzone.team_members where user_id = actor) then
    raise exception 'already_in_team';
  end if;
  if normalized_name is null or char_length(normalized_name) not between 3 and 40
    or normalized_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name';
  end if;

  insert into madzone.teams (name, captain_id) values (normalized_name, actor)
    on conflict do nothing returning id into new_team;
  if new_team is null then
    if exists (select 1 from madzone.teams where captain_id = actor) then
      raise exception 'already_in_team';
    end if;
    raise exception 'name_taken';
  end if;

  insert into madzone.team_members (user_id, team_id) values (actor, new_team)
    on conflict (user_id) do nothing;
  if not found then
    raise exception 'already_in_team';
  end if;
end;
$$;

create function madzone.invite_to_team(player_nickname text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  captain_team uuid;
  player uuid;
begin
  select id into captain_team from madzone.teams where captain_id = actor for update;
  if captain_team is null then
    raise exception 'not_captain';
  end if;
  if (select count(*) from madzone.team_invites
      where team_id = captain_team and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'invite_limit';
  end if;

  select id into player from public.profiles where lower(nickname) = lower(btrim(player_nickname));
  if player is null then
    raise exception 'player_not_found';
  end if;
  if exists (select 1 from madzone.team_members where user_id = player) then
    raise exception 'player_in_team';
  end if;

  insert into madzone.team_invites (team_id, invitee_id) values (captain_team, player)
    on conflict (team_id, invitee_id) where status = 'pending' do nothing;
  if not found then
    raise exception 'already_invited';
  end if;
end;
$$;

create function madzone.answer_team_invite(invite_id uuid, accept_invite boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  invited_team uuid;
begin
  if accept_invite is null then
    raise exception 'invalid_invite';
  end if;
  select team_id into invited_team from madzone.team_invites
    where id = invite_id and invitee_id = actor and status = 'pending' for update;
  if invited_team is null then
    raise exception 'invalid_invite';
  end if;

  if accept_invite then
    insert into madzone.team_members (user_id, team_id) values (actor, invited_team)
      on conflict (user_id) do nothing;
    if not found then
      raise exception 'already_in_team';
    end if;
  end if;

  update madzone.team_invites
    set status = case when accept_invite then 'accepted' else 'declined' end
    where id = invite_id;
end;
$$;

create function public.team_workspace() returns jsonb
language sql stable security invoker set search_path = ''
as $$ select madzone.team_workspace(); $$;

create function public.create_team(team_name text) returns void
language sql security invoker set search_path = ''
as $$ select madzone.create_team(team_name); $$;

create function public.invite_to_team(player_nickname text) returns void
language sql security invoker set search_path = ''
as $$ select madzone.invite_to_team(player_nickname); $$;

create function public.answer_team_invite(invite_id uuid, accept_invite boolean) returns void
language sql security invoker set search_path = ''
as $$ select madzone.answer_team_invite(invite_id, accept_invite); $$;

revoke all on all functions in schema madzone from public, anon, authenticated;
revoke all on function public.team_workspace(), public.create_team(text), public.invite_to_team(text),
  public.answer_team_invite(uuid, boolean) from public, anon, authenticated;

grant usage on schema madzone to authenticated;
grant execute on function madzone.team_workspace(), madzone.create_team(text), madzone.invite_to_team(text),
  madzone.answer_team_invite(uuid, boolean) to authenticated;
grant execute on function public.team_workspace(), public.create_team(text), public.invite_to_team(text),
  public.answer_team_invite(uuid, boolean) to authenticated;
