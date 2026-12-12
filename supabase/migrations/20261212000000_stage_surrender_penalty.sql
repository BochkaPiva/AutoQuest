-- Games published before this release keep the completion terms announced to their crews.
alter table madzone.game_stage_completion add column charge_surrender_penalty boolean not null default false;
alter table madzone.game_stage_completion alter column charge_surrender_penalty set default true;

-- A route already compiled for review has yet to announce its rules to players.
update madzone.game_stage_completion rule set charge_surrender_penalty = true
from madzone.game_drafts draft join madzone.games game on game.id = draft.game_id
where rule.game_id = game.id and draft.review_state = 'pending' and draft.moderated_at is null
  and not game.published and game.moderated_at is null;

create or replace function madzone.stage_completion_state(p_game uuid, p_team uuid, p_stage integer,
  p_started_at timestamptz, p_effective_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'threshold', rule.threshold, 'found', codes.found, 'skipped', actions.skipped,
    'skipRemaining', rule.skip_limit - actions.skipped, 'skipPenaltySeconds', rule.skip_penalty_seconds,
    'surrenderRemaining', case when rule.surrender_seconds is not null then
      least(rule.surrender_seconds, greatest(0, ceil(extract(epoch from
        greatest(coalesce(p.stage_started_at, p_started_at), solve.effective_opened_at)
        + make_interval(secs => rule.surrender_seconds) - p_effective_at))))::integer end,
    'surrenderPenaltySeconds', case when rule.charge_surrender_penalty and rule.surrender_seconds is not null then
      round(rule.surrender_seconds::numeric * greatest(0, rule.threshold - codes.found - actions.skipped)
        / rule.threshold)::integer else 0 end,
    'isLead', coalesce(entry.stage_lead_id, team.captain_id) is not distinct from (select auth.uid())
  )
  from madzone.game_stage_completion rule
  join madzone.game_entries entry on entry.game_id = rule.game_id and entry.team_id = p_team and entry.locked_at is not null
  join madzone.teams team on team.id = entry.team_id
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
    and (solve.game_id is not null or not exists (select 1 from madzone.game_stage_points point
      where point.game_id = p_game and point.stage_position = p_stage and point.riddle is not null));
$$;

create or replace function madzone.game_stage_result_details(p_game uuid, p_standings jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(team.value ||
    case when info.handled > 0 then jsonb_build_object('skippedCodes', info.skipped,
      'surrenderedStages', info.surrendered, 'stagePenaltySeconds', info.penalty,
      'surrenderPenaltySeconds', info.surrender_penalty) else '{}'::jsonb end
    order by team.ordinality), '[]'::jsonb)
  from jsonb_array_elements(p_standings) with ordinality team
  cross join lateral (
    select count(*) as handled, count(*) filter (where a.kind = 'skip_code') as skipped,
      count(*) filter (where a.kind = 'surrender') as surrendered, coalesce(sum(a.penalty_seconds), 0)::integer as penalty,
      coalesce(sum(a.penalty_seconds) filter (where a.kind = 'surrender'), 0)::integer as surrender_penalty
    from madzone.game_stage_actions a where a.game_id = p_game and a.team_id = (team.value->>'teamId')::uuid
      and a.kind in ('skip_code','surrender')
  ) info;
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
  threshold_met := (state->>'found')::integer + (state->>'skipped')::integer >= (state->>'threshold')::integer;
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
      ((state->>'threshold')::integer - (state->>'found')::integer - (state->>'skipped')::integer)::text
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
