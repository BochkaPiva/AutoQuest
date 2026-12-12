-- Clock gates are private stages. Only their kind and public instruction enter the room snapshot.
create table madzone.game_stage_clock_gates (
  game_id uuid not null,
  stage_position smallint not null,
  kind text not null check (kind in ('start','pause')),
  answer text not null,
  primary key (game_id, stage_position),
  foreign key (game_id, stage_position) references madzone.game_stages(game_id, position) on delete cascade
);
alter table madzone.game_stage_clock_gates enable row level security;

-- Store crew holds in the global effective clock to avoid subtracting a global pause twice.
alter table madzone.room_progress
  add column crew_held interval not null default interval '0',
  add column crew_held_since timestamptz;


create or replace function madzone.game_builder_publish_base(p_draft uuid, p_expected_version integer) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
  draft jsonb := item.payload;
  title text := btrim(draft ->> 'title', E' \t\n\r');
  meeting_label text := nullif(btrim(draft ->> 'meetingPoint', E' \t\n\r'), '');
  starts_local text := draft ->> 'startsAt';
  closes_local text := draft ->> 'registrationClosesAt';
  city_zone text;
  game_start timestamptz;
  registration_close timestamptz;
  duration numeric := (draft ->> 'durationMinutes')::numeric;
  min_players numeric := (draft ->> 'minPlayers')::numeric;
  max_players numeric := (draft ->> 'maxPlayers')::numeric;
  ranked boolean := coalesce((draft ->> 'ranked')::boolean, false);
  stages jsonb := coalesce(nullif(draft -> 'stages', 'null'), '[]');
  stage jsonb;
  position smallint;
  stage_title text;
  stage_task text;
  stage_hint text;
  hint_delay numeric;
  point_label text;
  latitude numeric;
  longitude numeric;
  riddle text;
  answers text[];
  codes jsonb;
  code_item jsonb;
  code_value text;
  difficulty text;
  bonus boolean;
  game uuid;
  gate text;
begin
  if item.game_id is not null then return item.game_id; end if;
  if item.version is distinct from p_expected_version then raise exception 'builder_conflict'; end if;
  if title is null or char_length(title) not between 3 and 100 then raise exception 'builder_invalid_title'; end if;
  if meeting_label is null then raise exception 'builder_invalid_meeting_point'; end if;

  select c.time_zone into strict city_zone from madzone.cities c where c.slug = item.city_slug;
  if starts_local is null or closes_local is null
    or starts_local !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
    or closes_local !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'
    or duration is null or duration <> trunc(duration) or duration not between 1 and 1440 then
    raise exception 'builder_invalid_schedule';
  end if;
  begin
    game_start := starts_local::timestamp at time zone city_zone;
    registration_close := closes_local::timestamp at time zone city_zone;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'builder_invalid_schedule';
  end;
  if registration_close > game_start or registration_close <= statement_timestamp()
    or to_char(game_start at time zone city_zone, 'YYYY-MM-DD"T"HH24:MI') <> starts_local
    or to_char(registration_close at time zone city_zone, 'YYYY-MM-DD"T"HH24:MI') <> closes_local then
    raise exception 'builder_invalid_schedule';
  end if;
  if min_players is null or max_players is null
    or min_players <> trunc(min_players) or max_players <> trunc(max_players)
    or min_players not between 1 and max_players or max_players > 20 then
    raise exception 'builder_invalid_crew';
  end if;
  if jsonb_array_length(stages) not between 1 and 99 then raise exception 'builder_invalid_stages'; end if;

  -- The public event, private stages and metadata, and operator assignment all
  -- become visible together. An invalid stage rolls back the entire publication.
  insert into madzone.games (city_slug, title, summary, published, ranked, starts_at, registration_closes_at,
    meeting_point, min_players, max_players)
  values (item.city_slug, title, coalesce(btrim(draft ->> 'summary'), ''), true, ranked,
    game_start, registration_close, meeting_label, min_players::smallint, max_players::smallint)
  returning id into game;
  insert into madzone.game_routes (game_id, duration_minutes, manual_start) values (game, duration::smallint, true);

  for stage, position in select a.value, a.ordinality from jsonb_array_elements(stages) with ordinality a loop
    if jsonb_typeof(stage->'reviewSolution') not in ('string','null')
      or char_length(stage->>'reviewSolution') > 2500
    then raise exception 'builder_invalid_review_solution' using detail = position::text; end if;
    stage_title := nullif(btrim(stage ->> 'title', E' \t\n\r'), '');
    stage_task := nullif(btrim(stage ->> 'task', E' \t\n\r'), '');
    stage_hint := nullif(btrim(stage ->> 'hint', E' \t\n\r'), '');
    hint_delay := case when stage_hint is not null then coalesce((stage ->> 'hintDelaySeconds')::numeric, 0) else 0 end;
    if stage_title is null or stage_task is null or hint_delay <> trunc(hint_delay)
      or hint_delay not between 0 and duration * 60 then
      raise exception 'builder_invalid_stage' using detail = position::text;
    end if;
    insert into madzone.game_stages (game_id, position, title, task, hint, hint_delay_seconds)
    values (game, position, stage_title, stage_task, stage_hint, hint_delay::integer);

    gate := stage->>'clockGate';
    if gate is not null then
      if gate not in ('start','pause')
        or (gate = 'pause' and (position = 1 or (stages->position->>'clockGate') is distinct from 'start'))
        or (gate = 'start' and position > 1 and (stages->(position - 2)->>'clockGate') is distinct from 'pause')
        or position = jsonb_array_length(stages) then
        raise exception 'builder_invalid_clock_gate' using detail = position::text;
      end if;
      if jsonb_typeof(stage->'answers') is distinct from 'array' or jsonb_array_length(stage->'answers') <> 1
        or jsonb_typeof(stage->'answers'->0) is distinct from 'string'
        or not madzone.has_riddle_answer_text(stage->'answers'->>0)
        or char_length(stage->'answers'->>0) > 120
        or strpos(stage->'answers'->>0, chr(10)) > 0 or strpos(stage->'answers'->>0, chr(13)) > 0 then
        raise exception 'builder_invalid_clock_answer' using detail = position::text;
      end if;
      insert into madzone.game_stage_clock_gates(game_id, stage_position, kind, answer)
        values (game, position, gate, stage->'answers'->>0);
      continue;
    end if;

    point_label := nullif(btrim(stage ->> 'pointLabel', E' \t\n\r'), '');
    latitude := (stage ->> 'latitude')::numeric;
    longitude := (stage ->> 'longitude')::numeric;
    riddle := nullif(btrim(stage ->> 'riddle', E' \t\n\r'), '');
    select coalesce(array_agg(distinct a.value order by a.value) filter (where a.value <> ''), array[]::text[])
    into answers
    from (
      select madzone.normalize_game_riddle_answer(v.value) as value
      from jsonb_array_elements_text(coalesce(nullif(stage -> 'answers', 'null'), '[]')) v
    ) a;
    if (riddle is not null) <> (cardinality(answers) > 0) then
      raise exception 'builder_invalid_riddle' using detail = position::text;
    end if;
    if point_label is not null or latitude is not null or longitude is not null or riddle is not null then
      if point_label is null or (latitude is null) <> (longitude is null)
        or latitude not between -90 and 90 or longitude not between -180 and 180 then
        raise exception 'builder_invalid_point' using detail = position::text;
      end if;
      insert into madzone.game_stage_points (game_id, stage_position, point_label, latitude, longitude, riddle, riddle_answers)
      values (game, position, point_label, latitude, longitude, riddle, answers);
    end if;

    codes := coalesce(nullif(stage -> 'codes', 'null'), '[]');
    if not exists (
      select 1 from jsonb_array_elements(codes) c
      where coalesce((c.value ->> 'isBonus')::boolean, false) = false
    ) then
      raise exception 'builder_required_code' using detail = position::text;
    end if;
    for code_item in select value from jsonb_array_elements(codes) loop
      code_value := upper(btrim(code_item ->> 'value') collate "C");
      difficulty := coalesce(code_item ->> 'difficulty', 'A');
      bonus := coalesce((code_item ->> 'isBonus')::boolean, false);
      if code_value is null or code_value collate "C" !~ '^[A-Z0-9]{5}$'
        or difficulty not in ('A','B','G','E','N','ABG','C','D') then
        raise exception 'builder_invalid_code' using detail = position::text;
      end if;
      insert into madzone.game_codes (game_id, stage_position, code, is_bonus, difficulty, camouflaged)
      values (game, position, code_value, bonus, difficulty, coalesce((code_item ->> 'camouflaged')::boolean, false))
      on conflict (game_id, code) do nothing;
      if not found then raise exception 'builder_duplicate_code' using detail = position::text; end if;
    end loop;
  end loop;

  insert into madzone.game_operators (game_id, user_id) values (game, item.author_id);
  update madzone.game_drafts d
  set game_id = game, version = d.version + 1, updated_at = statement_timestamp()
  where d.id = item.id;
  return game;
end;
$$;

create or replace function madzone.submit_game_room_riddle_before_incidents(p_game uuid, p_stage integer, p_answer text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_team uuid;
  clock record;
  checked_at timestamptz;
  progress madzone.room_progress;
  point madzone.game_stage_points;
  first_stage smallint;
  normalized text;
  gate madzone.game_stage_clock_gates;
  next_stage smallint;
begin
  perform madzone.require_player_profile();
  select s.team_id into actor_team
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if p_answer is null or char_length(p_answer) > 120 or not madzone.has_riddle_answer_text(p_answer) then return 'format'; end if;
  normalized := madzone.normalize_game_riddle_answer(p_answer);

  perform 1 from madzone.game_routes where game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.phase = 'waiting' then return 'waiting'; end if;
  if clock.phase = 'paused' then return 'paused'; end if;
  if clock.phase in ('expired', 'stopped') then return 'ended'; end if;

  select min(s.position) into first_stage from madzone.game_stages s where s.game_id = p_game;
  if first_stage is null then return 'forbidden'; end if;
  if not madzone.take_room_attempt(p_game, actor) then return 'rate_limited'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    values (p_game, actor_team, first_stage, clock.started_at) on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p
    where p.game_id = p_game and p.team_id = actor_team for update;
  checked_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, checked_at);
  if not found then return 'forbidden'; end if;
  if progress.finished_at is not null or clock.phase in ('expired', 'stopped') then return 'ended'; end if;
  if p_stage is distinct from progress.stage_position then return 'stage_changed'; end if;

  select * into gate from madzone.game_stage_clock_gates g where g.game_id = p_game and g.stage_position = p_stage;
  if found then
    if madzone.fold_riddle_answer(gate.answer) collate "C" <> madzone.fold_riddle_answer(p_answer) collate "C" then
      perform madzone.record_game_audit(p_game, 'riddle_incorrect', actor_team, actor, p_stage, checked_at);
      return 'incorrect';
    end if;
    select min(s.position) into next_stage
      from madzone.game_stages s where s.game_id = p_game and s.position > p_stage
      and not exists (select 1 from madzone.game_removed_stages removed
        where removed.game_id = p_game and removed.stage_position = s.position);
    update madzone.room_progress p set
      crew_held = p.crew_held + case when gate.kind = 'start'
        then greatest(interval '0', clock.effective_at - coalesce(p.crew_held_since, clock.started_at))
        else interval '0' end,
      crew_held_since = case when gate.kind = 'pause' then clock.effective_at end,
      stage_position = coalesce(next_stage, p.stage_position), stage_started_at = clock.effective_at,
      finished_at = case when next_stage is null then checked_at end, revision = p.revision + 1
    where p.game_id = p_game and p.team_id = actor_team;
    return 'gate_passed';
  end if;

  if normalized = '' then return 'format'; end if;
  select * into point from madzone.game_stage_points p
    where p.game_id = p_game and p.stage_position = p_stage and p.riddle is not null;
  if not found then return 'stage_changed'; end if;
  if exists (select 1 from madzone.room_riddle_solves s
      where s.game_id = p_game and s.team_id = actor_team and s.stage_position = p_stage) then
    return 'riddle_solved';
  end if;
  if not exists (select 1 from unnest(coalesce(point.exact_answers, point.riddle_answers)) as answers(answer)
      where case when point.exact_answers is null then madzone.normalize_game_riddle_answer(answer) = normalized
        else madzone.fold_riddle_answer(answer) collate "C" = madzone.fold_riddle_answer(p_answer) collate "C" end) then
    perform madzone.record_game_audit(p_game, 'riddle_incorrect', actor_team, actor, p_stage, checked_at);
    return 'incorrect';
  end if;

  insert into madzone.room_riddle_solves (game_id, team_id, stage_position, player_id, solved_at)
    values (p_game, actor_team, p_stage, actor, checked_at);
  update madzone.room_progress set revision = revision + 1
    where game_id = p_game and team_id = actor_team;
  perform madzone.record_game_audit(p_game, 'riddle_solved', actor_team, actor, p_stage, checked_at);
  return 'point_opened';
end;
$$;

create or replace function public.submit_game_room_riddle(game uuid, stage integer, answer text) returns jsonb
language plpgsql set search_path = ''
as $$
declare verdict text := madzone.submit_game_room_riddle(game, stage, answer);
begin
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('gate_passed','point_opened','riddle_solved','stage_changed','ended','paused','disqualified')
      then madzone.game_room(game) end);
end;
$$;

create function madzone.crew_clock_snapshot(p_game uuid, p_team uuid, p_room jsonb,
  p_started_at timestamptz, p_effective_at timestamptz, p_phase text) returns jsonb
language sql stable set search_path = '' as $$
  select case when not exists (select 1 from madzone.game_stage_clock_gates g where g.game_id = p_game) then '{}'::jsonb
  else (
    select jsonb_build_object('crewClock', jsonb_build_object(
      'state', case when p.finished_at is not null or p_phase in ('stopped','expired') then 'finished'
        when initial.waiting then 'waiting' when p.crew_held_since is not null then 'held'
        when p_phase <> 'active' then 'paused' else 'running' end,
      'elapsedSeconds', case when initial.waiting then 0 else greatest(0, floor(extract(epoch from
        (case when p.finished_at is not null then p.stage_started_at
          else coalesce(p.crew_held_since, p_effective_at) end - p_started_at - coalesce(p.crew_held, interval '0'))))::integer) end
    )) || case when gate.kind is null then '{}'::jsonb
      else jsonb_build_object('stage', coalesce(p_room->'stage', '{}'::jsonb) - 'point' - 'completion' - 'codeClasses'
        || jsonb_build_object('riddle', p_room->'stage'->>'task', 'clockGate', gate.kind)) end
    from (select ((p_room->'stage'->>'position')::integer) as pos) stage
    left join madzone.room_progress p on p.game_id = p_game and p.team_id = p_team
    left join madzone.game_stage_clock_gates gate on gate.game_id = p_game and gate.stage_position = stage.pos
    cross join lateral (select p_phase = 'waiting' or (coalesce(p.stage_position, 1) = 1 and exists (
      select 1 from madzone.game_stage_clock_gates first_gate
      where first_gate.game_id = p_game and first_gate.stage_position = 1 and first_gate.kind = 'start'
    )) as waiting) initial
  ) end;
$$;
revoke all on function madzone.crew_clock_snapshot(uuid,uuid,jsonb,timestamptz,timestamptz,text) from public, anon, authenticated;

create or replace function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when room.snapshot is null then null else visible.snapshot ||
    jsonb_build_object('runPhase', clock.phase, 'timeAdjustment', coalesce(adjustment.seconds, 0), 'incident', notice.payload, 'telegramNotice', madzone.game_telegram_preference(p_game))
    || madzone.crew_clock_snapshot(p_game, member.team_id, visible.snapshot, clock.started_at,
         least(clock.effective_at, clock.deadline - clock.paused_for), clock.phase)
    || case when sanction.team_id is not null then
      jsonb_build_object('phase', 'disqualified', 'stage', null, 'disqualificationReason', sanction.reason)
      else '{}'::jsonb end end
  from madzone.game_starters member
  cross join lateral (select madzone.game_room_before_incidents(p_game) as snapshot) room
  join lateral madzone.game_clock(p_game, statement_timestamp()) clock on true
  left join madzone.game_disqualifications sanction on sanction.game_id = member.game_id and sanction.team_id = member.team_id
  cross join lateral (select madzone.game_room_route_extras(
    p_game, member.team_id, madzone.game_room_stage_completion(
      p_game, member.team_id, madzone.game_room_route_content(p_game, room.snapshot), clock.started_at, clock.effective_at
    ), clock.started_at, clock.effective_at, case when sanction.team_id is null then clock.phase else 'stopped' end
  ) as snapshot) visible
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
      greatest(0, floor(extract(epoch from p.stage_started_at - p_started_at - p.crew_held))::integer + coalesce(a.seconds, 0) + coalesce(stage.penalty_seconds, 0)) as elapsed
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
