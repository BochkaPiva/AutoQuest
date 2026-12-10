create table madzone.game_stage_completion (
  game_id uuid,
  stage_position smallint,
  threshold smallint not null check (threshold between 1 and 100),
  skip_limit smallint not null check (skip_limit between 0 and threshold),
  skip_penalty_seconds integer not null check (skip_penalty_seconds between 0 and 86400),
  surrender_seconds integer check (surrender_seconds between 60 and 86340),
  check (skip_limit = 0 or skip_penalty_seconds > 0),
  primary key (game_id, stage_position),
  foreign key (game_id, stage_position) references madzone.game_stages (game_id, position) on delete cascade
);

create table madzone.game_stage_actions (
  game_id uuid,
  team_id uuid,
  request_id uuid,
  stage_position smallint not null,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('complete', 'skip_code', 'surrender')),
  penalty_seconds integer not null check (penalty_seconds >= 0),
  created_at timestamptz not null,
  primary key (game_id, team_id, request_id),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade,
  foreign key (game_id, stage_position) references madzone.game_stage_completion (game_id, stage_position) on delete cascade
);
create index game_stage_actions_stage_idx on madzone.game_stage_actions (game_id, team_id, stage_position);
create unique index game_stage_one_completion on madzone.game_stage_actions (game_id, team_id, stage_position)
  where kind in ('complete', 'surrender');

alter table madzone.game_stage_completion enable row level security;
alter table madzone.game_stage_actions enable row level security;
revoke all on madzone.game_stage_completion, madzone.game_stage_actions from public, anon, authenticated;

alter table madzone.room_riddle_solves add column effective_opened_at timestamptz;
create function madzone.track_riddle_opened_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  select c.effective_at into new.effective_opened_at from madzone.game_clock(new.game_id, new.solved_at) c;
  return new;
end;
$$;
create trigger track_riddle_opened_at before insert on madzone.room_riddle_solves
for each row execute function madzone.track_riddle_opened_at();

alter table madzone.game_entries add column stage_lead_id uuid references public.profiles(id) on delete set null;
create function madzone.assign_stage_lead() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.locked_at is not null and old.locked_at is null and exists (
    select 1 from madzone.game_stage_completion c where c.game_id = new.game_id
  ) then
    select s.player_id into new.stage_lead_id
    from madzone.game_starters s join madzone.teams t on t.id = s.team_id
    where s.game_id = new.game_id and s.team_id = new.team_id
    order by coalesce(s.player_id = t.captain_id, false) desc, coalesce(s.player_id = auth.uid(), false) desc, s.is_guest, s.player_id
    limit 1;
  end if;
  return new;
end;
$$;
create trigger assign_stage_lead before update of locked_at on madzone.game_entries
for each row execute function madzone.assign_stage_lead();

create function public.submit_game_roster_with_lead(game uuid, members uuid[], guests text[], lead uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  crew uuid := madzone.captain_game_team();
begin
  perform madzone.require_player_profile();
  perform madzone.edit_game_roster(game, members, guests);
  perform madzone.lock_game_roster(game);
  if lead is not null then
    if not exists (select 1 from madzone.game_starters s where s.game_id = game and s.team_id = crew and s.player_id = lead)
    then raise exception 'invalid_stage_lead'; end if;
    update madzone.game_entries e set stage_lead_id = lead where e.game_id = game and e.team_id = crew;
  end if;
end;
$$;

create function madzone.store_stage_completion(p_game uuid, p_payload jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  item jsonb;
  at_stage smallint;
  required_count integer;
  threshold numeric;
  skip_limit numeric;
  penalty numeric;
  surrender numeric;
  duration integer;
begin
  select r.duration_minutes into duration from madzone.game_routes r where r.game_id = p_game;
  for item, at_stage in
    select s.value->'completion', s.ordinality from jsonb_array_elements(p_payload->'stages') with ordinality s
    where s.value->'completion' is not null and s.value->'completion' <> 'null'::jsonb
  loop
    if jsonb_typeof(item) <> 'object' or exists (select 1
      from jsonb_each(item) x where x.key in ('threshold', 'skipLimit', 'skipPenaltyMinutes', 'surrenderAfterMinutes')
        and jsonb_typeof(x.value) not in ('number', 'null'))
    then raise exception 'builder_invalid_completion' using detail = at_stage::text; end if;
    select count(*) into required_count from madzone.game_codes c
      where c.game_id = p_game and c.stage_position = at_stage and not c.is_bonus;
    threshold := coalesce((item->>'threshold')::numeric, required_count);
    skip_limit := coalesce((item->>'skipLimit')::numeric, 0);
    penalty := coalesce((item->>'skipPenaltyMinutes')::numeric, 0);
    surrender := (item->>'surrenderAfterMinutes')::numeric;
    if threshold <> trunc(threshold) or threshold not between 1 and required_count
      or skip_limit <> trunc(skip_limit) or skip_limit not between 0 and threshold
      or penalty <> trunc(penalty) or penalty not between (case when skip_limit > 0 then 1 else 0 end) and 1440
      or surrender <> trunc(surrender) or surrender < 1 or surrender >= duration
    then raise exception 'builder_invalid_completion' using detail = at_stage::text; end if;
    insert into madzone.game_stage_completion values (p_game, at_stage, threshold, skip_limit, penalty * 60, surrender * 60);
  end loop;
end;
$$;

create or replace function madzone.submit_game_review(p_draft uuid, p_version integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
  game uuid;
begin
  if item.game_id is not null then return item.game_id; end if;
  game := madzone.compile_game_builder(p_draft, p_version);
  perform madzone.store_game_route_content(game, item.id, item.payload);
  perform madzone.store_stage_completion(game, item.payload);
  update madzone.games set published = false where id = game;
  delete from madzone.game_operators where game_id = game;
  update madzone.game_drafts set review_state = 'pending', review_note = null where id = p_draft;
  insert into madzone.platform_moderation_log (request_id, actor_id, subject_id, subject, action)
    values (gen_random_uuid(), item.author_id, item.id, coalesce(item.payload->>'title', ''), 'game_submitted');
  return game;
end;
$$;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required', 'results_confirmed',
  'incident_unlock', 'incident_skip', 'incident_credit', 'incident_time', 'incident_disqualify', 'incident_reinstate',
  'results_reopened', 'stage_complete', 'stage_skip_code', 'stage_surrender'
));

revoke all on function madzone.track_riddle_opened_at(), madzone.assign_stage_lead(), madzone.store_stage_completion(uuid, jsonb),
  public.submit_game_roster_with_lead(uuid, uuid[], text[], uuid) from public, anon, authenticated;
grant execute on function public.submit_game_roster_with_lead(uuid, uuid[], text[], uuid) to authenticated;

create function madzone.stage_completion_state(p_game uuid, p_team uuid, p_stage integer,
  p_started_at timestamptz, p_effective_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'threshold', rule.threshold, 'found', codes.found, 'skipped', actions.skipped,
    'skipRemaining', rule.skip_limit - actions.skipped, 'skipPenaltySeconds', rule.skip_penalty_seconds,
    'surrenderRemaining', case when rule.surrender_seconds is not null then
      least(rule.surrender_seconds, greatest(0, ceil(extract(epoch from
        greatest(coalesce(p.stage_started_at, p_started_at), solve.effective_opened_at)
        + make_interval(secs => rule.surrender_seconds) - p_effective_at))))::integer end,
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

create function madzone.game_room_stage_completion(p_game uuid, p_team uuid, p_snapshot jsonb,
  p_started_at timestamptz, p_effective_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select (case when stage.state is not null
    then jsonb_set(jsonb_set(p_snapshot, '{stage,completion}', stage.state), '{stage,codeClasses}', categories.items)
    else p_snapshot end)
    || case when totals.penalty > 0 then jsonb_build_object('stagePenaltySeconds',totals.penalty) else '{}'::jsonb end
  from (select madzone.stage_completion_state(p_game, p_team, (p_snapshot->'stage'->>'position')::integer,
    p_started_at, p_effective_at) as state) stage
  cross join lateral (
    select sum(a.penalty_seconds)::integer as penalty from madzone.game_stage_actions a
    where a.game_id = p_game and a.team_id = p_team
  ) totals
  cross join lateral (
    select coalesce(jsonb_agg(to_jsonb(counts) order by counts.class), '[]'::jsonb) as items
    from (
      select case when code.camouflaged then 'N' else code.difficulty end as class,
        count(*) as total, count(find.code) as found
      from madzone.game_codes code
      left join madzone.room_finds find on find.game_id = code.game_id and find.code = code.code and find.team_id = p_team
      where stage.state is not null and code.game_id = p_game
        and code.stage_position = (p_snapshot->'stage'->>'position')::integer and not code.is_bonus
      group by 1
    ) counts
  ) categories;
$$;

create function madzone.game_stage_result_details(p_game uuid, p_standings jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(team.value ||
    case when info.handled > 0 then jsonb_build_object('skippedCodes', info.skipped,
      'surrenderedStages', info.surrendered, 'stagePenaltySeconds', info.penalty) else '{}'::jsonb end
    order by team.ordinality), '[]'::jsonb)
  from jsonb_array_elements(p_standings) with ordinality team
  cross join lateral (
    select count(*) as handled, count(*) filter (where a.kind = 'skip_code') as skipped,
      count(*) filter (where a.kind = 'surrender') as surrendered, coalesce(sum(a.penalty_seconds), 0)::integer as penalty
    from madzone.game_stage_actions a where a.game_id = p_game and a.team_id = (team.value->>'teamId')::uuid
      and a.kind in ('skip_code','surrender')
  ) info;
$$;

create function madzone.apply_game_stage_action(p_game uuid, p_stage integer, p_action text, p_request uuid) returns text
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
  end if;

  insert into madzone.game_stage_actions
    values (p_game, crew, p_request, p_stage, actor, p_action, penalty, accepted_at);
  perform madzone.record_game_audit(p_game, 'stage_' || p_action, crew, actor, p_stage, accepted_at,
    p_message => case when penalty > 0 then '+' || (penalty / 60)::text || ' мин' end);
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

create function public.game_stage_respond(game uuid, stage integer, action text, request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result text := madzone.apply_game_stage_action(game, stage, action, request_id);
begin
  return jsonb_build_object('result', result, 'room',
    case when result not in ('forbidden','format') then madzone.game_room(game) end);
end;
$$;

revoke all on function madzone.stage_completion_state(uuid, uuid, integer, timestamptz, timestamptz),
  madzone.game_room_stage_completion(uuid, uuid, jsonb, timestamptz, timestamptz),
  madzone.game_stage_result_details(uuid, jsonb),
  madzone.apply_game_stage_action(uuid, integer, text, uuid),
  public.game_stage_respond(uuid, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.game_stage_respond(uuid, integer, text, uuid) to authenticated;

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
  normalized text := upper(btrim(p_code));
begin
  select s.team_id into actor_team
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if normalized is null or normalized !~ '^[A-Z0-9]{5}$' then return 'format'; end if;
  -- Operators take the exclusive lock on this same row before changing the clock.
  perform 1 from madzone.game_routes where game_id = p_game for share;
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
  if progress.finished_at is not null or clock.phase in ('expired', 'stopped') then
    perform madzone.record_game_audit(p_game, 'code_ended', actor_team, actor, progress.stage_position, checked_at);
    return 'ended';
  end if;
  if clock.phase = 'paused' then
    perform madzone.record_game_audit(p_game, 'code_paused', actor_team, actor, progress.stage_position, checked_at);
    return 'paused';
  end if;
  if p_stage is distinct from progress.stage_position then
    perform madzone.record_game_audit(p_game, 'code_stage_changed', actor_team, actor, progress.stage_position, checked_at);
    return 'stage_changed';
  end if;
  if exists (select 1 from madzone.game_stage_points p
      where p.game_id = p_game and p.stage_position = p_stage and p.riddle is not null
      and not exists (select 1 from madzone.room_riddle_solves s
        where s.game_id = p.game_id and s.team_id = actor_team and s.stage_position = p.stage_position)) then
    perform madzone.record_game_audit(p_game, 'code_riddle_required', actor_team, actor, p_stage, checked_at);
    return 'riddle_required';
  end if;
  select * into found_code from madzone.game_codes c
    where c.game_id = p_game and c.stage_position = progress.stage_position and c.code = normalized;
  if not found then
    perform madzone.record_game_audit(p_game, 'code_incorrect', actor_team, actor, progress.stage_position, checked_at);
    return 'incorrect';
  end if;

  insert into madzone.room_finds (game_id, team_id, code, player_id, found_at)
    values (p_game, actor_team, normalized, actor, checked_at);

  if not found_code.is_bonus and not exists (
    select 1 from madzone.game_stage_completion rule where rule.game_id = p_game and rule.stage_position = p_stage
  ) and not exists (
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
        select 1 from madzone.game_stage_completion rule where rule.game_id = p_game and rule.stage_position = p_stage
      ) and not exists (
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

create or replace function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when room.snapshot is null then null else madzone.game_room_stage_completion(
    p_game, member.team_id, madzone.game_room_route_content(p_game, room.snapshot), clock.started_at, clock.effective_at
  ) ||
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

create or replace function madzone.live_game_result_standings(p_game uuid, p_started_at timestamptz)
returns table (team_id uuid, team_name text, place integer, elapsed_seconds integer)
language sql stable set search_path = ''
as $$
  with finishers as (
    select p.team_id, t.name,
      greatest(0, floor(extract(epoch from p.stage_started_at - p_started_at))::integer + coalesce(a.seconds, 0) + coalesce(stage.penalty_seconds, 0)) as elapsed
    from madzone.room_progress p
    join madzone.game_entries entry on entry.game_id = p.game_id and entry.team_id = p.team_id
      and entry.locked_at is not null
    join madzone.teams t on t.id = p.team_id
    left join madzone.game_time_adjustments a on a.game_id = p.game_id and a.team_id = p.team_id
    left join lateral (
      select sum(action.penalty_seconds)::integer as penalty_seconds from madzone.game_stage_actions action
      where action.game_id = p.game_id and action.team_id = p.team_id
    ) stage on true
    where p.game_id = p_game and p.finished_at is not null and p.stage_started_at >= p_started_at
      and not exists (select 1 from madzone.game_disqualifications d where d.game_id = p.game_id and d.team_id = p.team_id)
  )
  select f.team_id, f.name, rank() over (order by f.elapsed)::integer, f.elapsed from finishers f;
$$;

create or replace function madzone.game_roster_workspace(game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  captain as (
    select t.id, t.name, t.captain_id from viewer join madzone.team_members m on m.user_id = viewer.id join madzone.teams t on t.id = m.team_id where t.captain_id = viewer.id or m.is_deputy
  )
  select jsonb_build_object(
    'hasStageCompletion', exists (select 1 from madzone.game_stage_completion rule where rule.game_id = game),
    'registrationOpen', g.registration_closes_at > now(),
    'captainRoster', (
      select jsonb_build_object(
        'stageLeadId', e.stage_lead_id, 'teamName', t.name, 'hasDraft', e.game_id is not null, 'lockedAt', e.locked_at,
        'members', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
            'selected', r.player_id is not null, 'isCaptain', p.id = t.captain_id)
            order by (p.id = t.captain_id) desc, lower(p.nickname))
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

create or replace function madzone.game_results_workspace(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when base.snapshot is null then null else base.snapshot || jsonb_build_object(
    'standings', madzone.game_stage_result_details(p_game, base.snapshot->'standings'),'disqualified', coalesce((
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
        'pointLocked', point.riddle is not null and solved.team_id is null,
        'stageThreshold', rule.threshold, 'stageSkips', actions.stage_skips,
        'stagePenaltySeconds', coalesce(actions.penalty, 0), 'surrenderedStages', actions.surrendered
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
          sum(a.penalty_seconds) as penalty, count(*) filter (where a.kind = 'surrender') as surrendered
        from madzone.game_stage_actions a where a.game_id = p_game and a.team_id = (current.team->>'id')::uuid
      ) actions
    ), '[]'::jsonb)
  ) end
  from (select madzone.game_operation_workspace_before_incidents(p_game) as snapshot) base;
$$;
