create table madzone.game_disqualifications (
  game_id uuid,
  team_id uuid,
  reason text not null,
  primary key (game_id, team_id),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade
);

create table madzone.game_removed_stages (
  game_id uuid,
  stage_position smallint,
  reason text not null,
  primary key (game_id, stage_position),
  foreign key (game_id, stage_position) references madzone.game_stages (game_id, position) on delete cascade
);

create table madzone.game_time_adjustments (
  game_id uuid,
  team_id uuid,
  seconds integer not null check (seconds between -86400 and 86400),
  primary key (game_id, team_id),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade
);

create table madzone.game_incident_requests (
  game_id uuid references madzone.game_routes (game_id) on delete cascade,
  request_id uuid,
  actor_id uuid references auth.users (id) on delete set null,
  parameters jsonb not null,
  primary key (game_id, request_id)
);

alter table madzone.game_disqualifications enable row level security;
alter table madzone.game_removed_stages enable row level security;
alter table madzone.game_time_adjustments enable row level security;
alter table madzone.game_incident_requests enable row level security;
revoke all on madzone.game_disqualifications, madzone.game_removed_stages,
  madzone.game_time_adjustments, madzone.game_incident_requests from public, anon, authenticated;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required', 'results_confirmed',
  'incident_unlock', 'incident_skip', 'incident_credit', 'incident_time', 'incident_disqualify', 'incident_reinstate'
));

-- A crew that reaches a removed stage later must bypass it automatically.
create function madzone.bypass_removed_game_stages() returns trigger
language plpgsql set search_path = ''
as $$
declare next_stage smallint;
begin
  if new.finished_at is not null or not exists (
    select 1 from madzone.game_removed_stages s where s.game_id = new.game_id and s.stage_position = new.stage_position
  ) then return new; end if;
  select min(s.position) into next_stage
  from madzone.game_stages s
  where s.game_id = new.game_id and s.position > new.stage_position
    and not exists (select 1 from madzone.game_removed_stages r where r.game_id = s.game_id and r.stage_position = s.position);
  if next_stage is null then
    new.finished_at := clock_timestamp();
  else
    new.stage_position := next_stage;
  end if;
  return new;
end;
$$;

create trigger bypass_removed_game_stages before update of stage_position, finished_at on madzone.room_progress
for each row execute function madzone.bypass_removed_game_stages();

create function madzone.resolve_game_incident(p_game uuid, p_request uuid, p_version integer, p_action text,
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

  if p_action = 'disqualify' then
    insert into madzone.game_disqualifications (game_id, team_id, reason) values (p_game, p_team, reason)
    on conflict do nothing;
    if not found then return 'already_changed'; end if;
  elsif p_action = 'reinstate' then
    delete from madzone.game_disqualifications where game_id = p_game and team_id = p_team;
    if not found then return 'already_changed'; end if;
  elsif p_action = 'time' then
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
      if p_action = 'skip' or (not found_code.is_bonus and not exists (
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

create function public.resolve_game_incident(game uuid, request_id uuid, version integer, action text,
  team uuid default null, stage integer default null, reason text default null,
  code text default null, player uuid default null, seconds integer default null) returns text
language sql set search_path = ''
as $$ select madzone.resolve_game_incident(game, request_id, version, action, team, stage, reason, code, player, seconds); $$;

revoke execute on function madzone.bypass_removed_game_stages(),
  madzone.resolve_game_incident(uuid, uuid, integer, text, uuid, integer, text, text, uuid, integer),
  public.resolve_game_incident(uuid, uuid, integer, text, uuid, integer, text, text, uuid, integer) from public, anon, authenticated;
grant execute on function madzone.resolve_game_incident(uuid, uuid, integer, text, uuid, integer, text, text, uuid, integer),
  public.resolve_game_incident(uuid, uuid, integer, text, uuid, integer, text, text, uuid, integer) to authenticated;

alter function madzone.game_room(uuid) rename to game_room_before_incidents;
alter function madzone.game_operation_workspace(uuid) rename to game_operation_workspace_before_incidents;
alter function madzone.game_results_workspace(uuid) rename to game_results_workspace_before_incidents;
alter function madzone.submit_game_room_code(uuid, integer, text) rename to submit_game_room_code_before_incidents;
alter function madzone.submit_game_room_riddle(uuid, integer, text) rename to submit_game_room_riddle_before_incidents;

revoke execute on function madzone.game_room_before_incidents(uuid),
  madzone.game_operation_workspace_before_incidents(uuid), madzone.game_results_workspace_before_incidents(uuid),
  madzone.submit_game_room_code_before_incidents(uuid, integer, text),
  madzone.submit_game_room_riddle_before_incidents(uuid, integer, text) from public, anon, authenticated;

create function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when room.snapshot is null then null else room.snapshot ||
    jsonb_build_object('runPhase', clock.phase, 'timeAdjustment', coalesce(adjustment.seconds, 0), 'incident', notice.payload)
    || case when sanction.team_id is not null then
      jsonb_build_object('phase', 'disqualified', 'stage', null, 'disqualificationReason', sanction.reason)
      else '{}'::jsonb end end
  from madzone.game_starters member
  cross join lateral (select madzone.game_room_before_incidents(p_game) as snapshot) room
  join lateral madzone.game_clock(p_game, statement_timestamp()) clock on true
  left join madzone.game_disqualifications sanction on sanction.game_id = member.game_id and sanction.team_id = member.team_id
  left join madzone.game_time_adjustments adjustment on adjustment.game_id = member.game_id and adjustment.team_id = member.team_id
  left join lateral (
    select jsonb_build_object('kind', a.kind, 'stage', a.stage_position, 'reason', a.message) payload
    from madzone.game_audit_events a
    where a.game_id = member.game_id and ((a.team_id = member.team_id and a.kind in ('incident_unlock', 'incident_skip', 'incident_reinstate'))
      or (a.team_id is null and a.kind = 'incident_skip'))
    order by a.occurred_at desc, a.id desc limit 1
  ) notice on true
  where member.game_id = p_game and member.player_id = (select auth.uid());
$$;

create function madzone.game_operation_workspace(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when base.snapshot is null then null else base.snapshot || jsonb_build_object(
    'resultsConfirmed', exists (select 1 from madzone.game_result_snapshots r where r.game_id = p_game),
    'removedStages', coalesce((select jsonb_agg(r.stage_position order by r.stage_position)
      from madzone.game_removed_stages r where r.game_id = p_game), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(current.team || jsonb_build_object(
        'disqualified', sanction.team_id is not null,
        'disqualificationReason', sanction.reason,
        'timeAdjustment', coalesce(adjustment.seconds, 0),
        'pointLocked', point.riddle is not null and solved.team_id is null
      ) order by current.position)
      from jsonb_array_elements(base.snapshot->'teams') with ordinality as current(team, position)
      left join madzone.game_disqualifications sanction on sanction.game_id = p_game and sanction.team_id = (current.team->>'id')::uuid
      left join madzone.game_time_adjustments adjustment on adjustment.game_id = p_game and adjustment.team_id = (current.team->>'id')::uuid
      left join madzone.game_stage_points point on point.game_id = p_game and point.stage_position = (current.team->>'stagePosition')::integer
      left join madzone.room_riddle_solves solved on solved.game_id = p_game and solved.stage_position = point.stage_position
        and solved.team_id = (current.team->>'id')::uuid
    ), '[]'::jsonb)
  ) end
  from (select madzone.game_operation_workspace_before_incidents(p_game) as snapshot) base;
$$;

create function madzone.crew_is_disqualified(p_game uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from madzone.game_starters s
    join madzone.game_disqualifications d on d.game_id = s.game_id and d.team_id = s.team_id
    where s.game_id = p_game and s.player_id = (select auth.uid()));
$$;

create function madzone.submit_game_room_code(p_game uuid, p_stage integer, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from madzone.game_routes where game_id = p_game for share;
  if madzone.crew_is_disqualified(p_game) then return 'disqualified'; end if;
  return madzone.submit_game_room_code_before_incidents(p_game, p_stage, p_code);
end;
$$;

create function madzone.submit_game_room_riddle(p_game uuid, p_stage integer, p_answer text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from madzone.game_routes where game_id = p_game for share;
  if madzone.crew_is_disqualified(p_game) then return 'disqualified'; end if;
  return madzone.submit_game_room_riddle_before_incidents(p_game, p_stage, p_answer);
end;
$$;

create or replace function public.submit_game_room_code(game uuid, stage integer, code text) returns jsonb
language plpgsql set search_path = ''
as $$
declare verdict text;
begin
  perform madzone.require_player_profile();
  verdict := madzone.submit_game_room_code(game, stage, code);
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('accepted','bonus','duplicate','stage_changed','ended','paused','riddle_required','disqualified')
      then madzone.game_room(game) end);
end;
$$;

create or replace function public.submit_game_room_riddle(game uuid, stage integer, answer text) returns jsonb
language plpgsql set search_path = ''
as $$
declare verdict text := madzone.submit_game_room_riddle(game, stage, answer);
begin
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('point_opened','riddle_solved','stage_changed','ended','paused','disqualified')
      then madzone.game_room(game) end);
end;
$$;

create or replace function madzone.live_game_result_standings(p_game uuid, p_started_at timestamptz)
returns table (team_id uuid, team_name text, place integer, elapsed_seconds integer)
language sql stable set search_path = ''
as $$
  with finishers as (
    select p.team_id, t.name,
      greatest(0, floor(extract(epoch from p.stage_started_at - p_started_at))::integer + coalesce(a.seconds, 0)) as elapsed
    from madzone.room_progress p
    join madzone.game_entries entry on entry.game_id = p.game_id and entry.team_id = p.team_id
      and entry.locked_at is not null
    join madzone.teams t on t.id = p.team_id
    left join madzone.game_time_adjustments a on a.game_id = p.game_id and a.team_id = p.team_id
    where p.game_id = p_game and p.finished_at is not null and p.stage_started_at >= p_started_at
      and not exists (select 1 from madzone.game_disqualifications d where d.game_id = p.game_id and d.team_id = p.team_id)
  )
  select f.team_id, f.name, rank() over (order by f.elapsed)::integer, f.elapsed from finishers f;
$$;

create function madzone.game_results_workspace(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when base.snapshot is null then null else base.snapshot || jsonb_build_object('disqualified', coalesce((
    select jsonb_agg(jsonb_build_object('name', team.name, 'reason', case when access.reveal_reason then d.reason end)
      order by lower(team.name), d.team_id)
    from madzone.game_disqualifications d
    join madzone.teams team on team.id = d.team_id
    cross join lateral (select (base.snapshot->>'canOperate')::boolean or exists (
      select 1 from madzone.game_starters s where s.game_id = p_game and s.team_id = d.team_id and s.player_id = (select auth.uid())
    ) as reveal_reason) access
    where d.game_id = p_game and (access.reveal_reason or base.snapshot->>'state' = 'confirmed')
  ), '[]'::jsonb)) end
  from (select madzone.game_results_workspace_before_incidents(p_game) as snapshot) base;
$$;

revoke execute on function madzone.crew_is_disqualified(uuid), madzone.game_room(uuid),
  madzone.game_operation_workspace(uuid), madzone.game_results_workspace(uuid),
  madzone.submit_game_room_code(uuid, integer, text), madzone.submit_game_room_riddle(uuid, integer, text)
from public, anon, authenticated;
grant execute on function madzone.game_room(uuid), madzone.game_operation_workspace(uuid),
  madzone.game_results_workspace(uuid), madzone.submit_game_room_code(uuid, integer, text),
  madzone.submit_game_room_riddle(uuid, integer, text) to authenticated;
