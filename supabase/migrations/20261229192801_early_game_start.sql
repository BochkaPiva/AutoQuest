-- Keep dispatcher assignment and the administrative right to launch independent.
create or replace function madzone.operator_games() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'title', g.title, 'city', city.name, 'startsAt', g.starts_at,
    'timeZone', city.time_zone, 'phase', coalesce(clock.phase, 'unavailable'), 'coverPath', g.cover_path,
    'startOnly', member.user_id is null,
    'crewCount', (select count(distinct starter.team_id) from madzone.game_starters starter where starter.game_id = g.id)
  ) order by case clock.phase when 'active' then 0 when 'paused' then 0 when 'waiting' then 1 else 2 end,
    case when clock.phase = 'waiting' then g.starts_at end, g.starts_at desc, g.id), '[]'::jsonb)
  from madzone.games g
  left join madzone.game_operators member on member.game_id = g.id and member.user_id = (select auth.uid())
  join madzone.cities city on city.slug = g.city_slug
  left join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
  where g.published and g.moderated_at is null and (
    member.user_id is not null or (clock.phase = 'waiting'
      and ((select madzone.is_platform_owner()) or madzone.is_city_game_reviewer(g.city_slug)))
  );
$$;

create or replace function public.game_operation_workspace(game uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  snapshot jsonb;
  route jsonb;
  admin_start boolean;
begin
  perform madzone.require_player_profile();
  select madzone.is_platform_owner() or madzone.is_city_game_reviewer(g.city_slug)
    into admin_start from madzone.games g
    where g.id = game and g.published and g.moderated_at is null;
  if not found then return null; end if;

  -- Administrators without an operator assignment get counts, never rosters, tasks, answers or logs.
  if not madzone.is_game_operator(game) then
    if not admin_start then return null; end if;
    return (
      select jsonb_build_object(
        'title', g.title, 'city', city.name, 'timeZone', city.time_zone, 'startsAt', g.starts_at,
        'registrationOpen', g.registration_closes_at > statement_timestamp(),
        'snapshotAt', floor(extract(epoch from statement_timestamp()) * 1000),
        'phase', clock.phase, 'remainingSeconds', clock.remaining_seconds, 'version', clock.version,
        'stageCount', route_data.total, 'routeReady', route_data.total > 0 and route_data.ready,
        'startOnly', true, 'adminStart', true, 'teams', '[]'::jsonb, 'stages', '[]'::jsonb,
        'crewCount', (select count(distinct starter.team_id) from madzone.game_starters starter where starter.game_id = g.id),
        'playerCount', (select count(*) from madzone.game_starters starter where starter.game_id = g.id)
      )
      from madzone.games g
      join madzone.cities city on city.slug = g.city_slug
      cross join lateral madzone.game_clock(g.id, statement_timestamp()) clock
      cross join lateral (
        select count(*) as total, bool_and(
          exists(select from madzone.game_stage_clock_gates gate
            where gate.game_id = g.id and gate.stage_position = s.position)
          or exists(select from madzone.game_codes c
            where c.game_id = g.id and c.stage_position = s.position and not c.is_bonus)
        ) as ready
        from madzone.game_stages s where s.game_id = g.id
      ) route_data
      where g.id = game and clock.phase = 'waiting'
    );
  end if;
  snapshot := madzone.game_operation_workspace(game);
  if snapshot is null then return null; end if;
  select jsonb_build_object(
    'startsAt', g.starts_at, 'adminStart', admin_start,
    'crewNumbers', coalesce((
      select jsonb_object_agg(crew.team_id, crew.number)
      from (select entry.team_id, row_number() over (order by entry.locked_at, entry.team_id) as number
        from madzone.game_entries entry where entry.game_id = g.id and entry.locked_at is not null) crew
    ), '{}'::jsonb),
    'routeReady', g.published and count(stage.position) > 0
      and coalesce(bool_and(gate.kind is not null or codes.required > 0), false),
    'stages', coalesce(jsonb_agg(jsonb_build_object(
      'position', stage.position, 'title', stage.title,
      'riddle', point.riddle is not null, 'threshold', coalesce(rule.threshold, codes.required)
    ) order by stage.position) filter (where stage.position is not null), '[]'::jsonb)
  ) into route
  from madzone.games g
  left join madzone.game_stages stage on stage.game_id = g.id
  left join madzone.game_stage_clock_gates gate on gate.game_id = g.id and gate.stage_position = stage.position
  left join madzone.game_stage_points point on point.game_id = g.id and point.stage_position = stage.position
  left join madzone.game_stage_completion rule on rule.game_id = g.id and rule.stage_position = stage.position
  left join lateral (
    select count(*) as required from madzone.game_codes c
    where c.game_id = g.id and c.stage_position = stage.position and not c.is_bonus
  ) codes on true
  where g.id = game
  group by g.id;
  return snapshot || coalesce(route, '{}'::jsonb)
    || jsonb_build_object('snapshotAt', floor(extract(epoch from statement_timestamp()) * 1000));
end;
$$;

create or replace function madzone.operate_game_for_audience(p_game uuid, p_action text, p_version integer,
  p_message text, p_team uuid, p_stage integer, p_notice_kind text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  event madzone.games;
  run madzone.game_run_control;
  clock record;
  acted_at timestamptz;
  message_text text;
  assigned boolean;
  can_override boolean := false;
  factor uuid;
begin
  if actor is null then return 'forbidden'; end if;
  if not madzone.is_game_operator(p_game) and (p_action is distinct from 'start' or not exists (
    select from madzone.games g where g.id = p_game and g.published and g.moderated_at is null
      and (madzone.is_platform_owner() or madzone.is_city_game_reviewer(g.city_slug))
  )) then return 'forbidden'; end if;
  if p_action is null or p_action not in ('start', 'pause', 'resume', 'finish', 'announce') then return 'invalid'; end if;
  if p_action <> 'announce' and (p_team is not null or p_stage is not null or p_notice_kind is distinct from 'hint') then
    return 'invalid_audience';
  end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  -- Taking a lock on the assignment makes revocation ordered with in-flight commands.
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  assigned := found;
  if not assigned and p_action <> 'start' then return 'forbidden'; end if;
  -- Roster changes take FOR SHARE on this same row. Do not admit a team after kickoff.
  select * into event from madzone.games where id = p_game and published and moderated_at is null for no key update;
  if not found then return 'unavailable'; end if;

  if p_action = 'start' then
    perform madzone.require_player_profile();
    factor := madzone.admin_mfa_factor(false);
    if factor is not null then
      perform 1 from madzone.platform_admins a where a.player_id = actor and a.factor_id = factor
        and (a.expires_at is null or a.expires_at > clock_timestamp()) for share;
      if not found then
        perform 1 from madzone.city_admins a where a.player_id = actor and a.factor_id = factor
          and a.city_slug = event.city_slug and (a.expires_at is null or a.expires_at > clock_timestamp()) for share;
      end if;
      can_override := found;
    end if;
    if not assigned and not can_override then return 'forbidden'; end if;
  end if;

  acted_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, acted_at);
  if p_version is distinct from clock.version then return 'stale'; end if;

  select * into run from madzone.game_run_control where game_id = p_game;
  if not found then
    run.game_id := p_game;
    run.started_at := clock.started_at;
    run.paused_for := interval '0';
  end if;
  run.version := clock.version + 1;

  case p_action
    when 'start' then
      if clock.phase <> 'waiting' then return 'invalid_state'; end if;
      if not can_override and event.starts_at > acted_at + interval '1 hour' then return 'too_early'; end if;
      if not exists (select 1 from madzone.game_starters where game_id = p_game) then return 'no_teams'; end if;
      if not exists (select 1 from madzone.game_stages where game_id = p_game) or exists (
        select 1 from madzone.game_stages s where s.game_id = p_game
          and not exists (select 1 from madzone.game_stage_clock_gates gate
            where gate.game_id = s.game_id and gate.stage_position = s.position)
          and not exists (select 1 from madzone.game_codes c
            where c.game_id = s.game_id and c.stage_position = s.position and not c.is_bonus)
      ) then return 'incomplete_route'; end if;
      if event.registration_closes_at > acted_at then
        update madzone.games set registration_closes_at = acted_at where id = p_game;
      end if;
      run.started_at := acted_at;
    when 'pause' then
      if clock.phase <> 'active' then return 'invalid_state'; end if;
      run.paused_at := acted_at;
    when 'resume' then
      if clock.phase <> 'paused' then return 'invalid_state'; end if;
      run.paused_for := run.paused_for + (acted_at - run.paused_at);
      run.paused_at := null;
    when 'finish' then
      if clock.phase not in ('active', 'paused') then return 'invalid_state'; end if;
      if run.paused_at is not null then run.paused_for := run.paused_for + (acted_at - run.paused_at); end if;
      run.paused_at := null;
      run.ended_at := acted_at;
    when 'announce' then
      if clock.phase not in ('active', 'paused') then return 'invalid_state'; end if;
      if p_notice_kind is null or p_notice_kind not in ('message', 'hint') or num_nonnulls(p_team, p_stage) > 1
        or (p_team is not null and not exists (
          select 1 from madzone.game_starters s where s.game_id = p_game and s.team_id = p_team
        )) or (p_stage is not null and not exists (
          select 1 from madzone.game_stages s where s.game_id = p_game and s.position = p_stage
        )) then return 'invalid_audience'; end if;
      message_text := btrim(p_message, E' \t\r\n');
      if message_text is null or char_length(message_text) not between 1 and 500 then return 'invalid_message'; end if;
  end case;

  insert into madzone.game_run_control (game_id, started_at, paused_at, ended_at, paused_for, version)
    values (p_game, run.started_at, run.paused_at, run.ended_at, run.paused_for, run.version)
  on conflict (game_id) do update set started_at = excluded.started_at, paused_at = excluded.paused_at,
    ended_at = excluded.ended_at, paused_for = excluded.paused_for, version = excluded.version;
  insert into madzone.game_operation_log (game_id, version, actor_id, action, message, performed_at,
    audience_team, audience_stage, notice_kind)
    values (p_game, run.version, actor, p_action, message_text, acted_at, p_team, p_stage, p_notice_kind);
  return 'ok';
end;
$$;

-- Scheduled start can be in the future even after the finish.
create or replace function madzone.team_screen_details() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('city', city.name, 'upcoming', (
    select jsonb_build_object('id', game.id, 'title', game.title, 'startsAt', game.starts_at, 'timeZone', city.time_zone)
    from madzone.games game where game.city_slug = city.slug and game.published and game.moderated_at is null
      and game.starts_at > statement_timestamp()
      and not exists (select from madzone.game_run_control c where c.game_id = game.id and c.started_at is not null)
    order by game.starts_at, game.id limit 1
  ), 'outgoing', case when team.captain_id = viewer.id then coalesce((
    select jsonb_agg(jsonb_build_object('id', pending.id, 'nickname', pending.nickname) order by pending.created_at desc)
    from (
      select invite.id, profile.nickname, invite.created_at
      from madzone.team_invites invite join public.profiles profile on profile.id = invite.invitee_id
      where invite.team_id = team.id and invite.status = 'pending'
      order by invite.created_at desc limit 50
    ) pending
  ), '[]'::jsonb) else '[]'::jsonb end)
  from public.profiles viewer
  join madzone.team_members member on member.user_id = viewer.id
  join madzone.teams team on team.id = member.team_id
  left join madzone.cities city on city.slug = coalesce(team.city_slug, viewer.home_city)
  where viewer.id = (select auth.uid());
$$;

create or replace function public.command_launches(city text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_platform_owner(false);
  return coalesce((select jsonb_agg(to_jsonb(row) order by row."startsAt") from (
    select g.id, g.title as name, c.name as city, c.time_zone as zone, g.starts_at as "startsAt",
      (select p.nickname from madzone.game_operators o join public.profiles p on p.id = o.user_id
        where o.game_id = g.id order by p.nickname limit 1) as nickname
    from madzone.games g join madzone.cities c on c.slug = g.city_slug
    where g.published and g.moderated_at is null and g.starts_at >= statement_timestamp() and (city is null or g.city_slug = city)
      and not exists (select from madzone.game_run_control run where run.game_id = g.id and run.started_at is not null)
    order by g.starts_at, g.id limit 3
  ) row),'[]'::jsonb);
end;
$$;
