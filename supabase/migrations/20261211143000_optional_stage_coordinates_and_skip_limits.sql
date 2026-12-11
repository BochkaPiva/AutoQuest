alter table madzone.game_stage_points
  alter column latitude drop not null,
  alter column longitude drop not null,
  add constraint game_stage_points_coordinate_pair check ((latitude is null) = (longitude is null));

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

-- Existing games retain their agreed rules. Apply the new cap when compiling a draft.
create or replace function madzone.store_stage_completion(p_game uuid, p_payload jsonb) returns void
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
      or skip_limit <> trunc(skip_limit) or skip_limit not between 0 and least(threshold, required_count - threshold)
      or penalty <> trunc(penalty) or penalty not between (case when skip_limit > 0 then 1 else 0 end) and 1440
      or surrender <> trunc(surrender) or surrender < 1 or surrender >= duration
    then raise exception 'builder_invalid_completion' using detail = at_stage::text; end if;
    insert into madzone.game_stage_completion values (p_game, at_stage, threshold, skip_limit, penalty * 60, surrender * 60);
  end loop;
end;
$$;
