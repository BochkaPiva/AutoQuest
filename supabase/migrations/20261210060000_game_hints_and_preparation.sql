alter table madzone.games
  add column territory text check (char_length(territory) <= 400),
  add column equipment text check (char_length(equipment) <= 1200);
alter table madzone.game_routes add column late_bonuses boolean not null default false;

create table madzone.game_stage_hints (
  game_id uuid,
  stage_position smallint,
  id uuid,
  position smallint not null check (position between 1 and 6),
  phase text not null check (phase in ('riddle', 'search')),
  delay_seconds integer not null check (delay_seconds between 0 and 86399),
  body text not null check (char_length(body) <= 1200),
  medium uuid references madzone.game_media(id),
  check (body <> '' or medium is not null),
  primary key (game_id, stage_position, id),
  unique (game_id, stage_position, position),
  foreign key (game_id, stage_position) references madzone.game_stages (game_id, position) on delete cascade
);
alter table madzone.game_stage_hints enable row level security;
revoke all on madzone.game_stage_hints from public, anon, authenticated;

create function madzone.builder_hint_media(p_draft uuid, p_hint uuid, p_asset jsonb) returns uuid
language plpgsql stable set search_path = '' as $$
declare medium uuid;
begin
  if p_asset is null or p_asset = 'null'::jsonb then return null; end if;
  select m.id into medium from madzone.game_media m
  where m.id = case when p_asset->>'id' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    then (p_asset->>'id')::uuid end
    and m.draft_id = p_draft and m.stage_id = p_hint and m.slot = 'hint'
    and m.mime = p_asset->>'mime' and to_jsonb(m.bytes) = p_asset->'bytes' and m.ready;
  if not found then raise exception 'builder_invalid_media'; end if;
  return medium;
end;
$$;

create function madzone.validate_draft_sequence_media() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  stage jsonb;
  hint jsonb;
begin
  for stage in select jsonb_array_elements(coalesce(nullif(new.payload->'stages', 'null'), '[]')) loop
    if stage->'hints' is null or stage->'hints' = 'null'::jsonb then continue; end if;
    if jsonb_typeof(stage->'hints') <> 'array' then raise exception 'builder_invalid_hints'; end if;
    if jsonb_array_length(stage->'hints') > 6 then raise exception 'builder_invalid_hints'; end if;
    for hint in select jsonb_array_elements(stage->'hints') loop
      if jsonb_typeof(hint) <> 'object' or coalesce(hint->>'id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      then raise exception 'builder_invalid_hints'; end if;
      perform madzone.builder_hint_media(new.id, (hint->>'id')::uuid, hint->'media');
    end loop;
  end loop;
  return new;
end;
$$;
create trigger validate_draft_sequence_media before update of payload on madzone.game_drafts
for each row execute function madzone.validate_draft_sequence_media();

create function madzone.store_game_preparation(p_game uuid, p_draft uuid, p_payload jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  stage jsonb;
  stage_number smallint;
  hint jsonb;
  slot_number smallint;
  hint_id uuid;
  phase text;
  delay numeric;
  body text;
  asset uuid;
  duration integer;
begin
  if jsonb_typeof(p_payload->'territory') not in ('string', 'null') or char_length(p_payload->>'territory') > 400
    or jsonb_typeof(p_payload->'equipment') not in ('string', 'null') or char_length(p_payload->>'equipment') > 1200
    or jsonb_typeof(p_payload->'lateBonuses') not in ('boolean', 'null')
  then raise exception 'builder_invalid_preparation'; end if;
  update madzone.games set territory = nullif(btrim(p_payload->>'territory', E' \t\r\n'), ''),
    equipment = nullif(btrim(p_payload->>'equipment', E' \t\r\n'), '') where id = p_game;
  update madzone.game_routes set late_bonuses = coalesce((p_payload->>'lateBonuses')::boolean, false)
    where game_id = p_game returning duration_minutes * 60 into duration;

  for stage, stage_number in select s.value, s.ordinality from jsonb_array_elements(p_payload->'stages') with ordinality s loop
    if stage->'hints' is null or stage->'hints' = 'null'::jsonb then continue; end if;
    if jsonb_typeof(stage->'hints') <> 'array'
    then raise exception 'builder_invalid_hints' using detail = stage_number::text; end if;
    if jsonb_array_length(stage->'hints') > 6
    then raise exception 'builder_invalid_hints' using detail = stage_number::text; end if;
    for hint, slot_number in select h.value, h.ordinality from jsonb_array_elements(stage->'hints') with ordinality h loop
      if jsonb_typeof(hint) <> 'object' or coalesce(hint->>'id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
        or jsonb_typeof(hint->'delaySeconds') is distinct from 'number'
        or jsonb_typeof(hint->'text') is distinct from 'string'
      then raise exception 'builder_invalid_hints' using detail = stage_number::text; end if;
      hint_id := (hint->>'id')::uuid;
      phase := coalesce(hint->>'phase', '');
      delay := (hint->>'delaySeconds')::numeric;
      body := btrim(hint->>'text', E' \t\r\n');
      asset := madzone.builder_hint_media(p_draft, hint_id, hint->'media');
      if phase not in ('riddle','search') or (phase = 'riddle' and not exists (
          select 1 from madzone.game_stage_points p where p.game_id = p_game and p.stage_position = stage_number and p.riddle is not null))
        or delay <> trunc(delay) or delay < 0 or delay >= duration or char_length(body) > 1200 or (body = '' and asset is null)
      then raise exception 'builder_invalid_hints' using detail = stage_number::text; end if;
      insert into madzone.game_stage_hints values (p_game, stage_number, hint_id, slot_number, phase, delay, body, asset)
        on conflict (game_id, stage_position, id) do nothing;
      if not found then raise exception 'builder_invalid_hints' using detail = stage_number::text; end if;
    end loop;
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
  perform madzone.store_game_preparation(game, item.id, item.payload);
  update madzone.games set published = false where id = game;
  delete from madzone.game_operators where game_id = game;
  update madzone.game_drafts set review_state = 'pending', review_note = null where id = p_draft;
  insert into madzone.platform_moderation_log (request_id, actor_id, subject_id, subject, action)
    values (gen_random_uuid(), item.author_id, item.id, coalesce(item.payload->>'title', ''), 'game_submitted');
  return game;
end;
$$;

create or replace function madzone.game_announcement_details(p_game uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('duration', route.duration_minutes,
    'territory', game.territory, 'equipment', game.equipment, 'lateBonuses', route.late_bonuses,
    'stages', (select count(*) from madzone.game_stages stage where stage.game_id = game.id))
  from madzone.games game
  join madzone.game_routes route on route.game_id = game.id
  where game.id = p_game and game.published and (select auth.uid()) is not null;
$$;

revoke all on function madzone.builder_hint_media(uuid, uuid, jsonb), madzone.validate_draft_sequence_media(),
  madzone.store_game_preparation(uuid, uuid, jsonb) from public, anon, authenticated;

create table madzone.game_stage_hint_views (
  game_id uuid,
  stage_position smallint,
  hint_id uuid,
  player_id uuid,
  primary key (game_id, stage_position, hint_id, player_id),
  foreign key (game_id, stage_position, hint_id)
    references madzone.game_stage_hints (game_id, stage_position, id) on delete cascade,
  foreign key (game_id, player_id) references madzone.game_starters (game_id, player_id) on delete cascade
);
alter table madzone.game_stage_hint_views enable row level security;
revoke all on madzone.game_stage_hint_views from public, anon, authenticated;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required', 'results_confirmed',
  'incident_unlock', 'incident_skip', 'incident_credit', 'incident_time', 'incident_disqualify', 'incident_reinstate',
  'results_reopened', 'stage_complete', 'stage_skip_code', 'stage_surrender', 'sequenced_hint_opened'
));

create function madzone.game_room_route_extras(p_game uuid, p_team uuid, p_snapshot jsonb,
  p_started_at timestamptz, p_effective_at timestamptz, p_run_phase text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  stage_number smallint := (p_snapshot->'stage'->>'position')::smallint;
  crew_phase text := p_snapshot->>'phase';
  hint_phase text := case when p_snapshot->'stage'->>'riddle' is null then 'search' else 'riddle' end;
  stage_started_at timestamptz;
  previous_stage smallint;
  hints jsonb;
begin
  if p_run_phase not in ('active','paused') or crew_phase not in ('active','paused','finished') then return p_snapshot; end if;
  select p.stage_started_at, p.stage_position into stage_started_at, previous_stage
    from madzone.room_progress p where p.game_id = p_game and p.team_id = p_team;
  stage_started_at := coalesce(stage_started_at, p_started_at);
  if stage_number is not null then
    if hint_phase = 'search' then
      select greatest(stage_started_at, s.effective_opened_at) into stage_started_at
      from (select 1) anchor left join madzone.room_riddle_solves s
        on s.game_id = p_game and s.team_id = p_team and s.stage_position = stage_number;
    end if;
    select jsonb_agg(jsonb_build_object('id', h.id, 'position', h.position, 'remaining', visible.remaining,
      'text', case when visible.remaining = 0 then h.body end,
      'media', case when visible.remaining = 0 and m.id is not null
        then jsonb_build_object('id',m.id,'mime',m.mime,'bytes',m.bytes) end)
      order by h.delay_seconds, h.position)
    into hints
    from madzone.game_stage_hints h
    left join madzone.game_media m on m.id = h.medium and m.ready
    cross join lateral (select least(h.delay_seconds, greatest(0, ceil(extract(epoch from stage_started_at
      + make_interval(secs => h.delay_seconds) - p_effective_at))))::integer as remaining) visible
    where h.game_id = p_game and h.stage_position = stage_number and h.phase = hint_phase;
    if hints is not null then p_snapshot := jsonb_set(p_snapshot, '{stage,hints}', hints); end if;
  end if;
  if (crew_phase = 'finished' or stage_number > 1) and exists (
    select 1 from madzone.game_routes route where route.game_id = p_game and route.late_bonuses
      and exists (select 1 from madzone.game_codes c where c.game_id = p_game and c.is_bonus and (
        c.stage_position < coalesce(stage_number, previous_stage)
        or (crew_phase = 'finished' and c.stage_position = previous_stage))))
  then p_snapshot := jsonb_set(p_snapshot, '{bonusEntryStage}', to_jsonb(coalesce(stage_number, previous_stage))); end if;
  return p_snapshot;
end;
$$;

create function public.open_sequenced_stage_hint(game uuid, stage integer, hint uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  member madzone.game_starters;
  room jsonb;
  number integer;
begin
  select * into member from madzone.game_starters s where s.game_id = game and s.player_id = auth.uid();
  if not found then return false; end if;
  perform 1 from madzone.game_routes r where r.game_id = game for share;
  if not found then return false; end if;
  perform 1 from madzone.room_progress p where p.game_id = game and p.team_id = member.team_id for share;
  room := madzone.game_room(game);
  if (room->'stage'->>'position')::integer is distinct from stage then return false; end if;
  select (item->>'position')::integer into number
  from jsonb_array_elements(room->'stage'->'hints') item where item->>'id' = hint::text and item->>'remaining' = '0';
  if not found then return false; end if;
  insert into madzone.game_stage_hint_views values (game, stage, hint, member.player_id) on conflict do nothing;
  if found then
    perform madzone.record_game_audit(game, 'sequenced_hint_opened', member.team_id, member.player_id, stage,
      p_message => 'Подсказка ' || number);
  end if;
  return true;
end;
$$;

create function public.game_sequenced_hint_media(game uuid, stage integer, hint uuid, medium uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with current as (select madzone.game_room(game)->'stage' as stage_data)
  select visible.item->'media' || jsonb_build_object('path', m.draft_id::text || '/' || m.id::text)
  from current
  cross join lateral jsonb_array_elements(current.stage_data->'hints') visible(item)
  join madzone.game_media m on m.id = medium and m.ready
  where (current.stage_data->>'position')::integer = stage and visible.item->>'id' = hint::text
    and visible.item->>'remaining' = '0' and visible.item->'media'->>'id' = m.id::text;
$$;

revoke all on function madzone.game_room_route_extras(uuid, uuid, jsonb, timestamptz, timestamptz, text),
  public.open_sequenced_stage_hint(uuid, integer, uuid), public.game_sequenced_hint_media(uuid, integer, uuid, uuid)
from public, anon, authenticated;
grant execute on function public.open_sequenced_stage_hint(uuid, integer, uuid), public.game_sequenced_hint_media(uuid, integer, uuid, uuid)
to authenticated;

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

create or replace function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when room.snapshot is null then null else madzone.game_room_route_extras(
    p_game, member.team_id, madzone.game_room_stage_completion(
    p_game, member.team_id, madzone.game_room_route_content(p_game, room.snapshot), clock.started_at, clock.effective_at
  ), clock.started_at, clock.effective_at, case when sanction.team_id is null then clock.phase else 'stopped' end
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
