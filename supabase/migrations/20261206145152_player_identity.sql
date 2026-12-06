alter table public.profiles
  add column display_name text check (
    display_name is null or (char_length(btrim(display_name)) between 1 and 40 and display_name !~ '[[:cntrl:]]')
  ),
  add column legacy_nickname text,
  alter column nickname drop not null;

-- Keep incompatible names privately for recovery. A player chooses their new handle at sign-in.
update public.profiles set legacy_nickname = nickname, nickname = null
where nickname collate "C" !~ '^[A-Za-z0-9_]{3,24}$';
update public.profiles set nickname = lower(nickname collate "C")
where nickname collate "C" ~ '[A-Z]';

alter table public.profiles drop constraint profiles_nickname_check;
alter table public.profiles add constraint profiles_nickname_check
  check (nickname is null or nickname collate "C" ~ '^[a-z0-9_]{3,24}$');

revoke all on public.profiles from public, anon, authenticated;
grant select (id, nickname, display_name, home_city), insert (id, nickname, display_name, home_city),
  update (nickname, display_name, home_city) on public.profiles to authenticated;

create function public.save_player_profile(p_nickname text, p_city text, p_name text default null, p_edit_name boolean default false)
returns void language plpgsql set search_path = ''
as $$
begin
  if p_nickname is null or p_city is null then raise exception 'profile_required'; end if;
  insert into public.profiles as profile (id, nickname, display_name, home_city)
    values ((select auth.uid()), p_nickname, case when p_edit_name then p_name end, p_city)
  on conflict (id) do update set nickname = excluded.nickname, home_city = excluded.home_city,
    display_name = case when p_edit_name then excluded.display_name else profile.display_name end;
end;
$$;

create function madzone.player_stats() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'games', count(distinct find.game_id),
    'codes', count(*) filter (where not code.is_bonus),
    'bonuses', count(*) filter (where code.is_bonus)
  )
  from madzone.room_finds find
  join madzone.game_codes code on code.game_id = find.game_id and code.code = find.code
  where find.player_id = (select auth.uid());
$$;

-- Guard the published entrypoints as well as the Next.js screens.
create function madzone.require_player_profile() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and nickname is not null and home_city is not null
  ) then
    raise exception 'profile_required' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function madzone.require_player_profile() from public, anon, authenticated;
grant execute on function madzone.require_player_profile() to authenticated;

create function public.player_stats() returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.player_stats();
end;
$$;

revoke execute on function public.save_player_profile(text, text, text, boolean), public.player_stats(), madzone.player_stats()
  from public, anon, authenticated;
grant execute on function public.save_player_profile(text, text, text, boolean), public.player_stats(), madzone.player_stats()
  to authenticated;

create or replace function public.team_workspace() returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.team_workspace();
end;
$$;

create or replace function public.create_team(team_name text) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.create_team(team_name);
end;
$$;

create or replace function public.invite_to_team(player_nickname text) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.invite_to_team(player_nickname);
end;
$$;

create or replace function public.answer_team_invite(invite_id uuid, accept_invite boolean) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.answer_team_invite(invite_id, accept_invite);
end;
$$;

create or replace function public.game_roster_workspace(game uuid) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.game_roster_workspace(game);
end;
$$;

create or replace function public.edit_game_roster(game uuid, members uuid[], guests text[]) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.edit_game_roster(game, members, guests);
end;
$$;

create or replace function public.submit_game_roster(game uuid, members uuid[], guests text[]) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.submit_game_roster(game, members, guests);
end;
$$;

create or replace function public.lock_game_roster(game uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.lock_game_roster(game);
end;
$$;

create or replace function public.answer_game_guest(game uuid, team uuid, accept boolean) returns void
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  perform madzone.answer_game_guest(game, team, accept);
end;
$$;

create or replace function public.game_room(game uuid) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.game_room(game);
end;
$$;

create or replace function public.operator_games() returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.operator_games();
end;
$$;

create or replace function public.game_operation_workspace(game uuid) returns jsonb
language plpgsql stable set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.game_operation_workspace(game);
end;
$$;

create or replace function public.operate_game(game uuid, action text, version integer, message text default null) returns text
language plpgsql set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return madzone.operate_game(game, action, version, message);
end;
$$;

create or replace function public.submit_game_room_code(game uuid, stage integer, code text) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  verdict text;
begin
  perform madzone.require_player_profile();
  verdict := madzone.submit_game_room_code(game, stage, code);
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('accepted', 'bonus', 'duplicate', 'stage_changed', 'ended', 'paused')
      then madzone.game_room(game) end);
end;
$$;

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
            jsonb_build_object('id', member.user_id, 'nickname', profile.nickname, 'isCaptain', member.user_id = membership.captain_id)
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

create or replace function madzone.create_team(team_name text) returns void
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
  if not exists (select 1 from public.profiles where id = actor and nickname is not null) then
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

create or replace function madzone.answer_team_invite(invite_id uuid, accept_invite boolean) returns void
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
    if not exists (select 1 from public.profiles where id = actor and nickname is not null) then
      raise exception 'profile_required';
    end if;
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

create or replace function madzone.edit_game_roster(game uuid, members uuid[], guests text[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  team uuid := madzone.captain_game_team();
  event madzone.games := madzone.lock_registration_game(game);
  draft madzone.game_entries;
  own_players uuid[];
  guest_players uuid[];
begin
  if members is null or guests is null or cardinality(members) + cardinality(guests) > event.max_players then
    raise exception 'invalid_roster_size';
  end if;

  insert into madzone.game_entries (game_id, team_id) values (game, team) on conflict do nothing;
  select * into draft from madzone.game_entries where game_id = game and team_id = team for update;
  if draft.locked_at is not null then raise exception 'roster_locked'; end if;
  if event.registration_closes_at <= clock_timestamp() then raise exception 'registration_closed'; end if;

  own_players := array(select user_id from madzone.team_members where team_id = team and user_id = any(members));
  if cardinality(own_players) <> cardinality(members) then raise exception 'invalid_members'; end if;

  guest_players := array(
    select candidate.id from (
      select p.id from public.profiles p
      where lower(p.nickname) in (select lower(btrim(nickname)) from unnest(guests) as guest(nickname))
        and p.home_city is not null
      union
      select r.player_id from madzone.game_roster r
      where r.game_id = game and r.team_id = team and r.guest_status is not null
        and r.player_id::text = any(guests)
    ) candidate
    where not exists (select 1 from madzone.team_members m where m.user_id = candidate.id and m.team_id = team)
  );
  if cardinality(guest_players) <> cardinality(guests) then raise exception 'invalid_guests'; end if;

  delete from madzone.game_roster r where r.game_id = game and r.team_id = team
    and not (r.player_id = any(own_players || guest_players));
  insert into madzone.game_roster (game_id, team_id, player_id, guest_status)
    select game, team, player, null from unnest(own_players) as member(player)
    union all
    select game, team, player, 'pending' from unnest(guest_players) as guest(player)
    on conflict (game_id, team_id, player_id) do update set guest_status = excluded.guest_status
    where (madzone.game_roster.guest_status is null) <> (excluded.guest_status is null);
end;
$$;

create or replace function madzone.game_roster_workspace(game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  captain as (
    select t.id, t.name from madzone.teams t, viewer where t.captain_id = viewer.id
  )
  select jsonb_build_object(
    'registrationOpen', g.registration_closes_at > now(),
    'captainRoster', (
      select jsonb_build_object(
        'teamName', t.name, 'hasDraft', e.game_id is not null, 'lockedAt', e.locked_at,
        'members', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
            'selected', r.player_id is not null, 'isCaptain', p.id = viewer.id)
            order by (p.id = viewer.id) desc, lower(p.nickname))
          from madzone.team_members m
          join public.profiles p on p.id = m.user_id
          left join madzone.game_roster r on r.game_id = game and r.team_id = t.id and r.player_id = p.id
          where m.team_id = t.id
        ), '[]'::jsonb),
        'guests', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'status', r.guest_status) order by lower(p.nickname))
          from madzone.game_roster r join public.profiles p on p.id = r.player_id
          where r.game_id = game and r.team_id = t.id and r.guest_status is not null
        ), '[]'::jsonb),
        'lineup', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'isGuest', s.is_guest)
            order by s.is_guest, lower(p.nickname))
          from madzone.game_starters s join public.profiles p on p.id = s.player_id
          where s.game_id = game and s.team_id = t.id
        ), '[]'::jsonb)
      )
      from captain t left join madzone.game_entries e on e.game_id = game and e.team_id = t.id
    ),
    'guestInvites', coalesce((
      select jsonb_agg(jsonb_build_object('teamId', t.id, 'teamName', t.name, 'status', r.guest_status,
        'lockedAt', e.locked_at) order by t.name)
      from madzone.game_roster r
      join madzone.teams t on t.id = r.team_id
      join madzone.game_entries e on e.game_id = r.game_id and e.team_id = r.team_id
      where r.game_id = game and r.player_id = viewer.id and r.guest_status is not null
    ), '[]'::jsonb),
    'assignment', (
      select jsonb_build_object('teamName', t.name, 'isGuest', s.is_guest)
      from madzone.game_starters s join madzone.teams t on t.id = s.team_id
      where s.game_id = game and s.player_id = viewer.id
    )
  )
  from viewer, madzone.games g where viewer.id is not null and g.id = game and g.published;
$$;

create or replace function madzone.invite_to_team(player_nickname text) returns void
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

  select id into player from public.profiles where nickname = lower(btrim(player_nickname)) and home_city is not null;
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
