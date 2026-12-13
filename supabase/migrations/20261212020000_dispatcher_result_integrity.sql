-- Use the server clock while holding the route lock. Registration can close days before the start.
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
begin
  if actor is null or not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  if p_action is null or p_action not in ('start', 'pause', 'resume', 'finish', 'announce') then return 'invalid'; end if;
  if p_action <> 'announce' and (p_team is not null or p_stage is not null or p_notice_kind is distinct from 'hint') then
    return 'invalid_audience';
  end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  -- Taking a lock on the assignment makes revocation ordered with in-flight commands.
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  select * into event from madzone.games where id = p_game and published for share;
  if not found then return 'unavailable'; end if;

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
      if event.registration_closes_at > acted_at then return 'registration_open'; end if;
      if event.starts_at > acted_at + interval '1 hour' then return 'too_early'; end if;
      if not exists (select 1 from madzone.game_starters where game_id = p_game) then return 'no_teams'; end if;
      if not exists (select 1 from madzone.game_stages where game_id = p_game) or exists (
        select 1 from madzone.game_stages s where s.game_id = p_game
          and not exists (select 1 from madzone.game_stage_clock_gates gate
            where gate.game_id = s.game_id and gate.stage_position = s.position)
          and not exists (select 1 from madzone.game_codes c
            where c.game_id = s.game_id and c.stage_position = s.position and not c.is_bonus)
      ) then return 'incomplete_route'; end if;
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

create or replace function madzone.resolve_game_incident(p_game uuid, p_request uuid, p_version integer, p_action text,
  p_team uuid, p_stage integer, p_reason text, p_code text, p_player uuid, p_seconds integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
  code_text text := nullif(upper(btrim(p_code)), '');
  acted_at timestamptz;
  clock record;
  first_stage smallint;
  next_stage smallint;
  progress madzone.room_progress;
  existing madzone.game_incident_requests;
  args jsonb;
  found_code madzone.game_codes;
begin
  perform madzone.require_player_profile();
  if not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  if p_request is null or p_action is null or p_action not in ('unlock','skip','credit','time','disqualify','reinstate')
    or reason is null or char_length(reason) > 400 then return 'invalid'; end if;
  if (p_action in ('unlock','skip','credit')) is distinct from (p_stage is not null)
    or (p_action = 'credit') is distinct from (code_text is not null and p_player is not null)
    or (p_action <> 'credit' and (code_text is not null or p_player is not null))
    or (p_action = 'time') is distinct from (p_seconds is not null)
    or (p_action not in ('unlock','skip') and p_team is null)
    or (p_seconds is not null and p_seconds not between -86400 and 86400) then return 'invalid'; end if;

  -- Shared with the game clock, player submissions and results confirmation.
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  args := jsonb_build_array(p_action, p_team, p_stage, reason, code_text, p_player, p_seconds);
  select * into existing from madzone.game_incident_requests r where r.game_id = p_game and r.request_id = p_request;
  if found then
    return case when existing.actor_id = actor and existing.parameters = args then 'ok' else 'invalid' end;
  end if;
  if exists (select 1 from madzone.game_result_snapshots r where r.game_id = p_game) then return 'confirmed'; end if;
  acted_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, acted_at);
  if not found then return 'unavailable'; end if;
  if clock.version is distinct from p_version then return 'stale'; end if;
  if clock.phase = 'waiting' or (p_stage is not null and clock.phase not in ('active','paused')) then return 'invalid_state'; end if;
  if p_team is not null and not exists (
    select 1 from madzone.game_starters s where s.game_id = p_game and s.team_id = p_team
  ) then return 'invalid_team'; end if;

  if p_stage is not null and exists (
    select 1 from madzone.game_stage_clock_gates g where g.game_id = p_game and g.stage_position = p_stage
  ) then return 'clock_gate'; end if;

  if p_action = 'disqualify' then
    insert into madzone.game_disqualifications (game_id, team_id, reason) values (p_game, p_team, reason)
    on conflict do nothing;
    if not found then return 'already_changed'; end if;
  elsif p_action = 'reinstate' then
    delete from madzone.game_disqualifications where game_id = p_game and team_id = p_team;
    if not found then return 'already_changed'; end if;
  elsif p_action = 'time' then
    -- A reinstatement restores the previous adjustment. Replays were handled above.
    if exists (select 1 from madzone.game_disqualifications d where d.game_id = p_game and d.team_id = p_team) then
      return 'disqualified';
    end if;
    if coalesce((select t.seconds from madzone.game_time_adjustments t where t.game_id = p_game and t.team_id = p_team), 0) = p_seconds then
      return 'already_changed';
    end if;
    insert into madzone.game_time_adjustments (game_id, team_id, seconds) values (p_game, p_team, p_seconds)
    on conflict (game_id, team_id) do update set seconds = excluded.seconds;
    reason := reason || format(' (%s%s сек.)', case when p_seconds > 0 then '+' else '' end, p_seconds);
  else
    select min(s.position) into first_stage from madzone.game_stages s where s.game_id = p_game;
    if not exists (select 1 from madzone.game_stages s where s.game_id = p_game and s.position = p_stage)
      or exists (select 1 from madzone.game_removed_stages r where r.game_id = p_game and r.stage_position = p_stage) then
      return 'changed_stage';
    end if;
    if p_team is not null then
      if exists (select 1 from madzone.game_disqualifications d where d.game_id = p_game and d.team_id = p_team) then
        return 'disqualified';
      end if;
      select * into progress from madzone.room_progress p where p.game_id = p_game and p.team_id = p_team;
      if progress.finished_at is not null or coalesce(progress.stage_position, first_stage) <> p_stage then return 'changed_stage'; end if;
    end if;

    if p_action = 'unlock' then
      if not exists (select 1 from madzone.game_stage_points p
        where p.game_id = p_game and p.stage_position = p_stage and p.riddle is not null) then return 'no_riddle'; end if;
      insert into madzone.room_riddle_solves (game_id, team_id, stage_position, solved_at)
      select e.game_id, e.team_id, p_stage, acted_at
      from madzone.game_entries e
      left join madzone.room_progress p on p.game_id = e.game_id and p.team_id = e.team_id
      where e.game_id = p_game and e.locked_at is not null and (p_team is null or e.team_id = p_team)
        and p.finished_at is null and coalesce(p.stage_position, first_stage) <= p_stage
      on conflict do nothing;
      if not found then return 'already_changed'; end if;
    else
      if p_action = 'credit' then
        select * into found_code from madzone.game_codes c
          where c.game_id = p_game and c.stage_position = p_stage and c.code = code_text;
        if not found then return 'invalid_code'; end if;
        if not exists (select 1 from madzone.game_starters s
          where s.game_id = p_game and s.team_id = p_team and s.player_id = p_player) then return 'invalid_player'; end if;
        if exists (select 1 from madzone.game_stage_points p where p.game_id = p_game and p.stage_position = p_stage
          and p.riddle is not null and not exists (
            select 1 from madzone.room_riddle_solves s where s.game_id = p_game and s.stage_position = p_stage and s.team_id = p_team
          )) then return 'no_point'; end if;
      end if;

      -- Materialize untouched crews before removing their first stage.
      insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
      select e.game_id, e.team_id, first_stage, clock.started_at from madzone.game_entries e
      where e.game_id = p_game and e.locked_at is not null and (p_team is null or p_team = e.team_id)
      on conflict do nothing;
      if p_action = 'skip' and p_team is null then
        insert into madzone.game_removed_stages (game_id, stage_position, reason) values (p_game, p_stage, reason);
      end if;
      if p_action = 'credit' then
        insert into madzone.room_finds (game_id, team_id, code, player_id, found_at)
        values (p_game, p_team, code_text, p_player, acted_at) on conflict do nothing;
        if not found then return 'duplicate'; end if;
        reason := reason || ' (' || code_text || ')';
      end if;
      if p_action = 'skip' or (not found_code.is_bonus and not madzone.stage_requires_confirmation(p_game, p_team, p_stage) and not exists (
        select 1 from madzone.game_codes c where c.game_id = p_game and c.stage_position = p_stage and not c.is_bonus
          and not exists (select 1 from madzone.room_finds f where f.game_id = p_game and f.team_id = p_team and f.code = c.code)
      )) then
        select min(s.position) into next_stage from madzone.game_stages s where s.game_id = p_game and s.position > p_stage;
        update madzone.room_progress p set stage_position = coalesce(next_stage, p.stage_position),
          stage_started_at = clock.effective_at, finished_at = case when next_stage is null then acted_at end,
          revision = p.revision + 1
        where p.game_id = p_game and p.stage_position = p_stage and p.finished_at is null
          and (p_team is null or p.team_id = p_team);
      end if;
    end if;
  end if;
  insert into madzone.game_run_control (game_id, started_at, version)
    values (p_game, clock.started_at, clock.version + 1)
  on conflict (game_id) do update set version = excluded.version;
  insert into madzone.game_incident_requests (game_id, request_id, actor_id, parameters)
    values (p_game, p_request, actor, args);
  perform madzone.record_game_audit(p_game, 'incident_' || p_action, p_team, actor, p_stage, acted_at, p_message => reason);
  return 'ok';
end;
$$;

create or replace function madzone.game_stage_result_details(p_game uuid, p_standings jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(team.value || jsonb_build_object('timeAdjustment', coalesce(adjustment.seconds, 0)) ||
    case when info.handled > 0 then jsonb_build_object('skippedCodes', info.skipped,
      'surrenderedStages', info.surrendered, 'stagePenaltySeconds', info.penalty,
      'surrenderPenaltySeconds', info.surrender_penalty) else '{}'::jsonb end
    order by team.ordinality), '[]'::jsonb)
  from jsonb_array_elements(p_standings) with ordinality team
  left join madzone.game_time_adjustments adjustment
    on adjustment.game_id = p_game and adjustment.team_id = (team.value->>'teamId')::uuid
  cross join lateral (
    select count(*) as handled, count(*) filter (where a.kind = 'skip_code') as skipped,
      count(*) filter (where a.kind = 'surrender') as surrendered, coalesce(sum(a.penalty_seconds), 0)::integer as penalty,
      coalesce(sum(a.penalty_seconds) filter (where a.kind = 'surrender'), 0)::integer as surrender_penalty
    from madzone.game_stage_actions a where a.game_id = p_game and a.team_id = (team.value->>'teamId')::uuid
      and a.kind in ('skip_code','surrender')
  ) info;
$$;

create or replace function madzone.reopen_game_results(p_game uuid, p_version integer, p_request uuid, p_reason text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
  previous madzone.game_result_revisions;
  snapshot madzone.game_result_snapshots;
  current_version integer;
begin
  perform madzone.require_player_profile();
  if p_request is null or reason is null or char_length(reason) > 400 then return 'invalid'; end if;
  if not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  select * into previous from madzone.game_result_revisions where game_id = p_game and request_id = p_request;
  if found then
    return case when previous.actor_id = actor and previous.reason = reason then 'ok' else 'invalid' end;
  end if;

  select * into snapshot from madzone.game_result_snapshots where game_id = p_game;
  if not found then return 'already_open'; end if;
  select coalesce((select version from madzone.game_run_control where game_id = p_game), 0) into current_version;
  if snapshot.version is distinct from p_version or current_version <> snapshot.version then return 'stale'; end if;
  insert into madzone.game_result_revisions (game_id, request_id, actor_id, reason, snapshot, standings)
  -- Preserve the full operator protocol before adjustments or sanctions can be changed.
  values (p_game, p_request, actor, reason, to_jsonb(snapshot) ||
    jsonb_build_object('protocol', madzone.game_results_workspace(p_game)),
    coalesce((select jsonb_agg(to_jsonb(t) order by t.place, t.team_name, t.team_id)
      from madzone.game_result_teams t where t.game_id = p_game), '[]'::jsonb));
  delete from madzone.game_result_teams where game_id = p_game;
  delete from madzone.game_result_snapshots where game_id = p_game;
  insert into madzone.game_run_control (game_id, started_at, version)
    values (p_game, snapshot.started_at, current_version + 1)
  on conflict (game_id) do update set version = excluded.version;
  perform madzone.record_game_audit(p_game, 'results_reopened', null, actor, null, p_message => reason);
  return 'ok';
end;
$$;

-- Use the same exclusions as player_game_contributions. The original finds remain
-- available in the room history and operator journal, including removed stages.
create or replace function madzone.game_result_contribution(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return (
    with crew as (
      select starter.team_id, coalesce(result.team_name, team.name) as name, snapshot.started_at, city.time_zone,
        sanction.team_id is null as eligible
      from madzone.game_starters starter
      join madzone.game_entries entry on entry.game_id = starter.game_id and entry.team_id = starter.team_id
        and entry.locked_at is not null
      join madzone.games g on g.id = starter.game_id and g.moderated_at is null
      join madzone.game_result_snapshots snapshot on snapshot.game_id = starter.game_id
      join madzone.cities city on city.slug = snapshot.city_slug
      join madzone.teams team on team.id = starter.team_id
      left join madzone.game_result_teams result on result.game_id = starter.game_id and result.team_id = starter.team_id
      left join madzone.game_disqualifications sanction on sanction.game_id = starter.game_id and sanction.team_id = starter.team_id
      where starter.game_id = p_game and starter.player_id = (select auth.uid())
    ), removed as (
      select stage_position from madzone.game_removed_stages where game_id = p_game
    )
    select jsonb_build_object('teamId', crew.team_id, 'team', crew.name, 'startedAt', crew.started_at, 'timeZone', crew.time_zone,
      'members', coalesce((
        select jsonb_agg(to_jsonb(member) order by member.codes desc, member.nickname, member.id)
        from (
          select starter.player_id as id, profile.nickname,
            count(code.code) filter (where not code.is_bonus) as codes,
            count(code.code) filter (where code.is_bonus) as bonuses
          from madzone.game_starters starter
          left join public.profiles profile on profile.id = starter.player_id
          left join madzone.room_finds find on crew.eligible and find.game_id = starter.game_id
            and find.team_id = starter.team_id and find.player_id = starter.player_id
          left join madzone.game_codes code on code.game_id = find.game_id and code.code = find.code
            and not exists (select 1 from removed where removed.stage_position = code.stage_position)
          where starter.game_id = p_game and starter.team_id = crew.team_id
          group by starter.player_id, profile.nickname
        ) member
      ), '[]'::jsonb),
      'riddles', coalesce((
        select jsonb_agg(jsonb_build_object('stage', solve.stage_position, 'title', stage.title, 'nickname', profile.nickname)
          order by solve.stage_position)
        from madzone.room_riddle_solves solve
        join madzone.game_stages stage on stage.game_id = solve.game_id and stage.position = solve.stage_position
        left join public.profiles profile on profile.id = solve.player_id
        where crew.eligible and solve.game_id = p_game and solve.team_id = crew.team_id and solve.player_id is not null
          and not exists (select 1 from removed where removed.stage_position = solve.stage_position)
      ), '[]'::jsonb),
      'decisions', coalesce((
        select jsonb_agg(jsonb_build_object('kind', event.kind, 'stage', event.stage_position, 'reason', event.message)
          order by event.id)
        from madzone.game_audit_events event
        where event.game_id = p_game and (event.team_id = crew.team_id or event.team_id is null)
          and event.kind in ('incident_credit', 'incident_skip', 'incident_time', 'incident_disqualify',
            'incident_reinstate', 'incident_progress_credit', 'incident_threshold', 'incident_unlock')
      ), '[]'::jsonb))
    from crew
  );
end;
$$;
