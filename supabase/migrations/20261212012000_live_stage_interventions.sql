-- An emergency credit contributes to the checkpoint threshold only.
create table madzone.game_stage_relief (
  game_id uuid,
  team_id uuid,
  stage_position smallint,
  credits smallint not null check (credits between 1 and 100),
  primary key (game_id, team_id, stage_position),
  foreign key (game_id, team_id) references madzone.game_entries(game_id, team_id) on delete cascade,
  foreign key (game_id, stage_position) references madzone.game_stage_completion(game_id, stage_position) on delete cascade
);
alter table madzone.game_stage_relief enable row level security;
revoke all on madzone.game_stage_relief from public, anon, authenticated;
alter table madzone.game_stage_completion
  add column original_threshold smallint,
  add column relief_teams_only boolean not null default false;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required', 'results_confirmed',
  'incident_unlock', 'incident_skip', 'incident_credit', 'incident_time', 'incident_disqualify', 'incident_reinstate',
  'results_reopened', 'stage_complete', 'stage_skip_code', 'stage_surrender', 'sequenced_hint_opened'
  , 'incident_threshold', 'incident_progress_credit'
));

create or replace function madzone.stage_completion_state(p_game uuid, p_team uuid, p_stage integer,
  p_started_at timestamptz, p_effective_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'threshold', rule.threshold, 'found', codes.found, 'skipped', actions.skipped,
    'credited', coalesce(relief.credits, 0), 'originalThreshold', rule.original_threshold,
    'skipRemaining', greatest(0, rule.skip_limit - actions.skipped), 'skipPenaltySeconds', rule.skip_penalty_seconds,
    'surrenderRemaining', case when rule.surrender_seconds is not null then
      least(rule.surrender_seconds, greatest(0, ceil(extract(epoch from
        greatest(coalesce(p.stage_started_at, p_started_at), solve.effective_opened_at)
        + make_interval(secs => rule.surrender_seconds) - p_effective_at))))::integer end,
    'surrenderPenaltySeconds', case when rule.charge_surrender_penalty and rule.surrender_seconds is not null then
      round(rule.surrender_seconds::numeric * greatest(0, rule.threshold - codes.found - actions.skipped - coalesce(relief.credits, 0))
        / rule.threshold)::integer else 0 end,
    'isLead', coalesce(entry.stage_lead_id, (select s.player_id from madzone.game_starters s
      where s.game_id = entry.game_id and s.team_id = entry.team_id
      order by (s.player_id is not distinct from team.captain_id) desc, s.is_guest, s.player_id limit 1)) is not distinct from (select auth.uid())
  )
  from madzone.game_stage_completion rule
  join madzone.game_entries entry on entry.game_id = rule.game_id and entry.team_id = p_team and entry.locked_at is not null
  join madzone.teams team on team.id = entry.team_id
  left join madzone.game_stage_relief relief on relief.game_id = rule.game_id and relief.team_id = p_team
    and relief.stage_position = rule.stage_position
  left join madzone.room_progress p on p.game_id = entry.game_id and p.team_id = entry.team_id
  left join madzone.room_riddle_solves solve on solve.game_id = rule.game_id and solve.team_id = p_team
    and solve.stage_position = rule.stage_position
  cross join lateral (
    select count(*) as found from madzone.room_finds f join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
    where f.game_id = p_game and f.team_id = p_team and c.stage_position = p_stage and not c.is_bonus
  ) codes
  cross join lateral (
    select count(*) as skipped from madzone.game_stage_actions a
    where a.game_id = p_game and a.team_id = p_team and a.stage_position = p_stage and a.kind = 'skip_code'
  ) actions
  where rule.game_id = p_game and rule.stage_position = p_stage
    and (not rule.relief_teams_only or relief.team_id is not null)
    and (solve.game_id is not null or not exists (select 1 from madzone.game_stage_points point
      where point.game_id = p_game and point.stage_position = p_stage and point.riddle is not null));
$$;

create or replace function madzone.apply_game_stage_action(p_game uuid, p_stage integer, p_action text, p_request uuid) returns text
language plpgsql set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  crew uuid;
  clock record;
  progress madzone.room_progress;
  existing madzone.game_stage_actions;
  state jsonb;
  threshold_met boolean;
  next_stage smallint;
  accepted_at timestamptz;
  penalty integer := 0;
begin
  perform madzone.require_player_profile();
  if p_request is null or p_stage is null or p_stage not between 1 and 99
    or p_action is null or p_action not in ('complete', 'skip_code', 'surrender') then return 'format'; end if;
  select s.team_id into crew from madzone.game_starters s
    join madzone.games g on g.id = s.game_id and g.published
    join madzone.game_entries e on e.game_id = s.game_id and e.team_id = s.team_id and e.locked_at is not null
    where s.game_id = p_game and s.player_id = actor;
  if not found then return 'forbidden'; end if;
  perform 1 from madzone.game_routes where game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.started_at is null or clock.phase = 'waiting' then return 'waiting'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    select p_game, crew, min(s.position), clock.started_at from madzone.game_stages s where s.game_id = p_game
    having count(*) > 0 on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p where p.game_id = p_game and p.team_id = crew for update;
  if not found then return 'forbidden'; end if;
  select * into existing from madzone.game_stage_actions a
    where a.game_id = p_game and a.team_id = crew and a.request_id = p_request;
  if found then
    if (existing.actor_id, existing.stage_position, existing.kind) is distinct from (actor, p_stage, p_action)
    then return 'request_conflict'; end if;
    return 'ok';
  end if;
  if madzone.crew_is_disqualified(p_game) then return 'disqualified'; end if;
  accepted_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, accepted_at);
  if progress.finished_at is not null or clock.phase in ('stopped', 'expired') then return 'ended'; end if;
  if clock.phase <> 'active' then return 'paused'; end if;
  if progress.stage_position <> p_stage then return 'stage_changed'; end if;

  state := madzone.stage_completion_state(p_game, crew, p_stage, clock.started_at, clock.effective_at);
  if state is null then return 'unavailable'; end if;
  if not (state->>'isLead')::boolean then return 'lead_required'; end if;
  threshold_met := (state->>'found')::integer + (state->>'skipped')::integer + (state->>'credited')::integer >= (state->>'threshold')::integer;
  if p_action = 'complete' and not threshold_met then return 'threshold_required'; end if;
  if p_action <> 'complete' and threshold_met then return 'threshold_met'; end if;
  if p_action = 'surrender' and (state->>'surrenderRemaining')::integer is distinct from 0 then return 'timer_required'; end if;
  if p_action = 'skip_code' then
    if (state->>'skipRemaining')::integer <= 0 then return 'skip_limit'; end if;
    penalty := (state->>'skipPenaltySeconds')::integer;
  elsif p_action = 'surrender' then
    penalty := (state->>'surrenderPenaltySeconds')::integer;
  end if;

  insert into madzone.game_stage_actions
    values (p_game, crew, p_request, p_stage, actor, p_action, penalty, accepted_at);
  perform madzone.record_game_audit(p_game, 'stage_' || p_action, crew, actor, p_stage, accepted_at,
    p_message => case when p_action = 'surrender' and penalty > 0 then
      '+' || to_char(make_interval(secs => penalty), 'HH24:MI:SS') || ' · Кодов до порога ' ||
      ((state->>'threshold')::integer - (state->>'found')::integer - (state->>'skipped')::integer - (state->>'credited')::integer)::text
      when penalty > 0 then '+' || (penalty / 60)::text || ' мин' end);
  if p_action = 'skip_code' then
    update madzone.room_progress p set revision = p.revision + 1 where p.game_id = p_game and p.team_id = crew;
  else
    select min(s.position) into next_stage from madzone.game_stages s where s.game_id = p_game and s.position > p_stage;
    update madzone.room_progress p set
      stage_position = coalesce(next_stage, p.stage_position), stage_started_at = clock.effective_at,
      finished_at = case when next_stage is null then accepted_at end, revision = p.revision + 1
      where p.game_id = p_game and p.team_id = crew;
  end if;
  return 'ok';
end;
$$;

create or replace function madzone.game_operation_workspace(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when base.snapshot is null then null else base.snapshot || jsonb_build_object(
    'resultsConfirmed', exists (select 1 from madzone.game_result_snapshots r where r.game_id = p_game),
    'removedStages', coalesce((select jsonb_agg(r.stage_position order by r.stage_position)
      from madzone.game_removed_stages r where r.game_id = p_game), '[]'::jsonb),
    'clockGates', coalesce((select jsonb_object_agg(g.stage_position, g.kind) from madzone.game_stage_clock_gates g where g.game_id = p_game), '{}'::jsonb),
    'teams', coalesce((
      select jsonb_agg(current.team || jsonb_build_object(
        'disqualified', sanction.team_id is not null,
        'disqualificationReason', sanction.reason,
        'timeAdjustment', coalesce(adjustment.seconds, 0),
        'hints', coalesce((current.team->>'hints')::integer, 0) + (
          select count(distinct (h.stage_position, h.hint_id)) from madzone.game_stage_hint_views h
          join madzone.game_starters viewer on viewer.game_id = h.game_id and viewer.player_id = h.player_id
          where h.game_id = p_game and viewer.team_id = (current.team->>'id')::uuid
        ),
        'pointLocked', point.riddle is not null and solved.team_id is null,
        'stageThreshold', rule.threshold, 'stageSkips', actions.stage_skips,
        'stageCredits', coalesce(relief.credits, 0),
        'stagePenaltySeconds', coalesce(actions.penalty, 0), 'surrenderedStages', actions.surrendered,
        'surrenderPenaltySeconds', coalesce(actions.surrender_penalty, 0)
      ) order by current.position)
      from jsonb_array_elements(base.snapshot->'teams') with ordinality as current(team, position)
      left join madzone.game_disqualifications sanction on sanction.game_id = p_game and sanction.team_id = (current.team->>'id')::uuid
      left join madzone.game_time_adjustments adjustment on adjustment.game_id = p_game and adjustment.team_id = (current.team->>'id')::uuid
      left join madzone.game_stage_points point on point.game_id = p_game and point.stage_position = (current.team->>'stagePosition')::integer
      left join madzone.room_riddle_solves solved on solved.game_id = p_game and solved.stage_position = point.stage_position
        and solved.team_id = (current.team->>'id')::uuid
      left join madzone.game_stage_completion rule on rule.game_id = p_game and rule.stage_position = (current.team->>'stagePosition')::integer
      left join madzone.game_stage_relief relief on relief.game_id = p_game and relief.team_id = (current.team->>'id')::uuid
        and relief.stage_position = rule.stage_position
      cross join lateral (
        select count(*) filter (where a.kind = 'skip_code' and a.stage_position = rule.stage_position) as stage_skips,
          sum(a.penalty_seconds) as penalty, count(*) filter (where a.kind = 'surrender') as surrendered,
          sum(a.penalty_seconds) filter (where a.kind = 'surrender') as surrender_penalty
        from madzone.game_stage_actions a where a.game_id = p_game and a.team_id = (current.team->>'id')::uuid
      ) actions
    ), '[]'::jsonb)
  ) end
  from (select madzone.game_operation_workspace_before_incidents(p_game) as snapshot) base;
$$;

create function public.apply_game_stage_relief(game uuid, request_id uuid, version integer, action text, stage integer,
  value integer, reason text, team uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  note text := nullif(btrim(reason), '');
  params jsonb := jsonb_build_array(action, stage, value, note, team);
  prior madzone.game_incident_requests;
  clock record;
  progress madzone.room_progress;
  rule madzone.game_stage_completion;
  active_stage smallint;
  required_count integer;
  needed integer;
  message text;
begin
  perform madzone.require_player_profile();
  if not madzone.is_game_operator(game) then return 'forbidden'; end if;
  if request_id is null or stage is null or stage not between 1 and 99 or action is null
    or action not in ('threshold','progress_credit') or (action = 'progress_credit') is distinct from (team is not null)
    or value is null or value not between 1 and 100 or note is null or char_length(note) > 400 then return 'invalid'; end if;
  -- Same lock as stage responses, removals and results confirmation.
  perform 1 from madzone.game_routes r where r.game_id = game for update;
  if not found then return 'unavailable'; end if;
  perform 1 from madzone.game_operators o where o.game_id = game and o.user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  select i.* into prior from madzone.game_incident_requests i
    where i.game_id = game and i.request_id = apply_game_stage_relief.request_id;
  if found then
    return case when prior.actor_id = actor and prior.parameters = params then 'ok' else 'invalid' end;
  end if;
  if exists (select 1 from madzone.game_result_snapshots r where r.game_id = game) then return 'confirmed'; end if;
  select * into clock from madzone.game_clock(game, clock_timestamp());
  if not found or clock.phase not in ('active','paused') then return 'invalid_state'; end if;
  if clock.version is distinct from version then return 'stale'; end if;
  if exists (select 1 from madzone.game_stage_clock_gates g where g.game_id = game and g.stage_position = stage) then
    return 'clock_gate';
  end if;
  if exists (select 1 from madzone.game_removed_stages r where r.game_id = game and r.stage_position = stage) then
    return 'changed_stage';
  end if;
  select count(*) into required_count from madzone.game_codes c
    where c.game_id = game and c.stage_position = stage and not c.is_bonus;
  if required_count not between 1 and 100 then return 'unavailable'; end if;
  select r.* into rule from madzone.game_stage_completion r where r.game_id = game and r.stage_position = stage;
  if action = 'threshold' then
    if value >= coalesce(rule.threshold, required_count) then return 'invalid_threshold'; end if;
    insert into madzone.game_stage_completion (game_id, stage_position, threshold, original_threshold, skip_limit, skip_penalty_seconds)
    values (game, stage, value, required_count, 0, 0)
    on conflict (game_id, stage_position) do update set
      threshold = excluded.threshold, original_threshold = coalesce(game_stage_completion.original_threshold, game_stage_completion.threshold),
      skip_limit = least(game_stage_completion.skip_limit, excluded.threshold), relief_teams_only = false;
    message := format('Порог %s → %s. %s', coalesce(rule.threshold, required_count), value, note);
  else
    if not exists (select 1 from madzone.game_entries e where e.game_id = game and e.team_id = team and e.locked_at is not null)
      then return 'invalid_team'; end if;
    if exists (select 1 from madzone.game_disqualifications d where d.game_id = game and d.team_id = team)
      then return 'disqualified'; end if;
    select p.* into progress from madzone.room_progress p where p.game_id = game and p.team_id = team;
    select coalesce(progress.stage_position, min(s.position)) into active_stage
      from madzone.game_stages s where s.game_id = game and not exists (
        select 1 from madzone.game_removed_stages r where r.game_id = game and r.stage_position = s.position);
    if active_stage is distinct from stage or progress.finished_at is not null then return 'changed_stage'; end if;
    if exists (select 1 from madzone.game_stage_points p where p.game_id = game and p.stage_position = stage
        and p.riddle is not null and not exists (
          select 1 from madzone.room_riddle_solves solved where solved.game_id = game and solved.team_id = team and solved.stage_position = stage
        )) then return 'no_point'; end if;
    select coalesce(rule.threshold, required_count) - (
      select count(*) from madzone.room_finds f join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
      where f.game_id = game and f.team_id = team and c.stage_position = stage and not c.is_bonus
    ) - (
      select count(*) from madzone.game_stage_actions a
      where a.game_id = game and a.team_id = team and a.stage_position = stage and a.kind = 'skip_code'
    ) - coalesce((
      select r.credits from madzone.game_stage_relief r where r.game_id = game and r.team_id = team and r.stage_position = stage
    ), 0) into needed;
    if value > needed then return 'invalid_credit'; end if;
    insert into madzone.game_stage_completion (game_id, stage_position, threshold, skip_limit, skip_penalty_seconds, relief_teams_only)
      values (game, stage, coalesce(rule.threshold, required_count), 0, 0, true)
      on conflict do nothing;
    insert into madzone.game_stage_relief (game_id, team_id, stage_position, credits) values (game, team, stage, value)
    on conflict (game_id, team_id, stage_position) do update set credits = game_stage_relief.credits + excluded.credits;
    message := format('Служебный зачёт +%s. %s', value, note);
  end if;

  insert into madzone.game_run_control(game_id, started_at, version) values (game, clock.started_at, clock.version + 1)
    on conflict (game_id) do update set version = excluded.version;
  update madzone.room_progress p set revision = p.revision + 1
    where p.game_id = game and p.finished_at is null and p.stage_position = stage and (team is null or p.team_id = team);
  insert into madzone.game_incident_requests(game_id, request_id, actor_id, parameters) values (game, request_id, actor, params);
  perform madzone.record_game_audit(game, 'incident_' || action, team, actor, stage, p_message => message);
  return 'ok';
end;
$$;
revoke all on function public.apply_game_stage_relief(uuid,uuid,integer,text,integer,integer,text,uuid) from public, anon, authenticated;
grant execute on function public.apply_game_stage_relief(uuid,uuid,integer,text,integer,integer,text,uuid) to authenticated;

create function public.game_operator_team_stages(game uuid, team uuid, stage integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  if not madzone.is_game_operator(game) then raise exception using errcode = '42501', message = 'operator_required'; end if;
  if not exists (select 1 from madzone.game_entries e where e.game_id = game and e.team_id = team and e.locked_at is not null)
    then return null; end if;
  return (with crew as (
    select k.phase, coalesce(p.stage_position, (select min(s.position) from madzone.game_stages s where s.game_id = game)) as position,
      p.finished_at
    from madzone.game_clock(game, statement_timestamp()) k
    left join madzone.room_progress p on p.game_id = game and p.team_id = team
  )
  select coalesce(jsonb_agg(jsonb_build_object('position', s.position, 'title', s.title, 'gate', gate.kind,
    'status', case when removed.stage_position is not null or skipped.removed then 'removed'
      when crew.finished_at is not null or s.position < crew.position then 'done'
      when s.position = crew.position and crew.phase <> 'waiting' then 'active' else 'waiting' end,
    'removalReason', coalesce(removed.reason, skipped.reason),
    'required', counts.required, 'found', counts.found, 'bonus', counts.bonus, 'bonusFound', counts.bonus_found,
    'threshold', coalesce(rule.threshold, counts.required), 'originalThreshold', rule.original_threshold,
    'credits', coalesce(relief.credits, 0), 'skips', actions.skips, 'penalty', actions.penalty,
    'surrendered', actions.surrendered,
    'codes', case when stage is not null then counts.codes end
  ) order by s.position), '[]'::jsonb)
  from madzone.game_stages s cross join crew
  left join madzone.game_stage_clock_gates gate on gate.game_id = s.game_id and gate.stage_position = s.position
  left join madzone.game_removed_stages removed on removed.game_id = s.game_id and removed.stage_position = s.position
  left join madzone.game_stage_completion rule on rule.game_id = s.game_id and rule.stage_position = s.position
  left join madzone.game_stage_relief relief on relief.game_id = s.game_id and relief.stage_position = s.position and relief.team_id = team
  left join lateral (
    select true as removed, a.message as reason from madzone.game_audit_events a
    where a.game_id = s.game_id and a.stage_position = s.position and a.team_id = team and a.kind = 'incident_skip'
    order by a.id desc limit 1
  ) skipped on true
  cross join lateral (
    select count(*) filter (where not c.is_bonus) as required, count(f.code) filter (where not c.is_bonus) as found,
      count(*) filter (where c.is_bonus) as bonus, count(f.code) filter (where c.is_bonus) as bonus_found,
      coalesce(jsonb_agg(jsonb_build_object('value', c.code, 'class', case when c.camouflaged then 'N' else c.difficulty end,
        'bonus', c.is_bonus, 'foundBy', p.nickname, 'foundAt', f.found_at) order by c.is_bonus, c.difficulty, c.code)
        filter (where stage is not null), '[]'::jsonb) as codes
    from madzone.game_codes c left join madzone.room_finds f on f.game_id = c.game_id and f.code = c.code and f.team_id = team
    left join public.profiles p on p.id = f.player_id
    where c.game_id = s.game_id and c.stage_position = s.position
  ) counts
  cross join lateral (
    select count(*) filter (where a.kind = 'skip_code') as skips,
      coalesce(sum(a.penalty_seconds),0) as penalty, coalesce(bool_or(a.kind = 'surrender'),false) as surrendered
    from madzone.game_stage_actions a
    where a.game_id = s.game_id and a.stage_position = s.position and a.team_id = team
  ) actions
  where s.game_id = game and (stage is null or s.position = stage));
end;
$$;
revoke all on function public.game_operator_team_stages(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.game_operator_team_stages(uuid,uuid,integer) to authenticated;

create function madzone.stage_requires_confirmation(p_game uuid, p_team uuid, p_stage integer) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from madzone.game_stage_completion rule where rule.game_id = p_game and rule.stage_position = p_stage
      and (not rule.relief_teams_only or exists (
        select 1 from madzone.game_stage_relief relief where relief.game_id = p_game and relief.team_id = p_team
          and relief.stage_position = p_stage
      ))
  );
$$;
revoke all on function madzone.stage_requires_confirmation(uuid,uuid,integer) from public, anon, authenticated;

create or replace function madzone.submit_game_room_code_before_incidents(p_game uuid, p_stage integer, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_team uuid;
  clock record;
  checked_at timestamptz;
  progress madzone.room_progress;
  found_code madzone.game_codes;
  first_stage smallint;
  next_stage smallint;
  late_bonus_enabled boolean;
  normalized text := upper(btrim(p_code));
begin
  select s.team_id into actor_team
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if normalized is null or normalized !~ '^[A-Z0-9]{5}$' then return 'format'; end if;
  -- Operators take the exclusive lock on this same row before changing the clock.
  select r.late_bonuses into late_bonus_enabled from madzone.game_routes r where r.game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.phase = 'waiting' then return 'waiting'; end if;

  select min(s.position) into first_stage from madzone.game_stages s where s.game_id = p_game;
  if first_stage is null then return 'forbidden'; end if;

  if not madzone.take_room_attempt(p_game, actor) then return 'rate_limited'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    values (p_game, actor_team, first_stage, clock.started_at) on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p
    where p.game_id = p_game and p.team_id = actor_team for update;
  checked_at := clock_timestamp();

  -- Recognize a late replay even if the first request closed the stage or the game.
  if exists (select 1 from madzone.room_finds f
      where f.game_id = p_game and f.team_id = actor_team and f.code = normalized) then
    perform madzone.record_game_audit(p_game, 'code_duplicate', actor_team, actor, progress.stage_position, checked_at);
    return 'duplicate';
  end if;
  select * into clock from madzone.game_clock(p_game, checked_at);
  if not found then return 'forbidden'; end if;
  if (progress.finished_at is not null and not late_bonus_enabled) or clock.phase in ('expired', 'stopped') then
    perform madzone.record_game_audit(p_game, 'code_ended', actor_team, actor, progress.stage_position, checked_at);
    return 'ended';
  end if;
  if clock.phase = 'paused' then
    perform madzone.record_game_audit(p_game, 'code_paused', actor_team, actor, progress.stage_position, checked_at);
    return 'paused';
  end if;
  select * into found_code from madzone.game_codes c
    where c.game_id = p_game and c.code = normalized and (
      (c.stage_position = progress.stage_position and progress.finished_at is null)
      or (late_bonus_enabled and c.is_bonus and c.stage_position <= progress.stage_position
        and (c.stage_position = first_stage or exists (
          select 1 from madzone.game_audit_events visit where visit.game_id = p_game and visit.team_id = actor_team
            and visit.stage_position = c.stage_position and visit.kind = 'stage_opened'
        ))
        and not exists (select 1 from madzone.game_removed_stages removed
          where removed.game_id = p_game and removed.stage_position = c.stage_position
            and c.stage_position = first_stage and not exists (
              select 1 from madzone.room_finds f join madzone.game_codes was on was.game_id = f.game_id and was.code = f.code
              where f.game_id = p_game and f.team_id = actor_team and was.stage_position = c.stage_position
            ))
        and not exists (select 1 from madzone.game_stage_points prior
          where prior.game_id = p_game and prior.stage_position = c.stage_position and prior.riddle is not null
            and not exists (select 1 from madzone.room_riddle_solves solved where solved.game_id = p_game
              and solved.team_id = actor_team and solved.stage_position = prior.stage_position))
      )
    );
  if p_stage is distinct from progress.stage_position and not (
    coalesce(p_stage < progress.stage_position, false) and late_bonus_enabled and found_code.is_bonus is true
      and found_code.stage_position <= p_stage
  ) then
    perform madzone.record_game_audit(p_game, 'code_stage_changed', actor_team, actor, progress.stage_position, checked_at);
    return 'stage_changed';
  end if;
  if (found_code.stage_position is null or found_code.stage_position = progress.stage_position)
    and exists (select 1 from madzone.game_stage_points p
      where p.game_id = p_game and p.stage_position = progress.stage_position and p.riddle is not null
      and not exists (select 1 from madzone.room_riddle_solves s
        where s.game_id = p.game_id and s.team_id = actor_team and s.stage_position = p.stage_position)) then
    perform madzone.record_game_audit(p_game, 'code_riddle_required', actor_team, actor, p_stage, checked_at);
    return 'riddle_required';
  end if;
  if found_code.stage_position is null then
    perform madzone.record_game_audit(p_game, 'code_incorrect', actor_team, actor, progress.stage_position, checked_at);
    return 'incorrect';
  end if;

  insert into madzone.room_finds (game_id, team_id, code, player_id, found_at)
    values (p_game, actor_team, normalized, actor, checked_at);

  if not found_code.is_bonus and not madzone.stage_requires_confirmation(p_game, actor_team, progress.stage_position) and not exists (
    select 1 from madzone.game_codes c
    where c.game_id = p_game and c.stage_position = progress.stage_position and not c.is_bonus
      and not exists (select 1 from madzone.room_finds f
        where f.game_id = c.game_id and f.team_id = actor_team and f.code = c.code)
  ) then
    select min(s.position) into next_stage from madzone.game_stages s
      where s.game_id = p_game and s.position > progress.stage_position;
    update madzone.room_progress p set
      stage_position = coalesce(next_stage, p.stage_position), stage_started_at = clock.effective_at,
      finished_at = case when next_stage is null then checked_at end, revision = p.revision + 1
      where p.game_id = p_game and p.team_id = actor_team;
  else
    update madzone.room_progress p set revision = p.revision + 1
      where p.game_id = p_game and p.team_id = actor_team;
  end if;
  return case when found_code.is_bonus then 'bonus' else 'accepted' end;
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
