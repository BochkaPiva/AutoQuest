create table madzone.game_author_cities (
  city_slug text references madzone.cities (slug) on delete cascade,
  player_id uuid references public.profiles (id) on delete cascade,
  primary key (city_slug, player_id)
);

create index game_author_cities_player_idx on madzone.game_author_cities (player_id, city_slug);

create table madzone.game_drafts (
  id uuid primary key default gen_random_uuid(),
  city_slug text not null references madzone.cities (slug),
  author_id uuid not null references public.profiles (id) on delete cascade,
  version integer not null default 1 check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 524288),
  game_id uuid unique references madzone.games (id),
  updated_at timestamptz not null default statement_timestamp()
);

create index game_drafts_author_updated_idx on madzone.game_drafts (author_id, updated_at desc, id);
create index game_drafts_city_idx on madzone.game_drafts (city_slug);

alter table madzone.game_author_cities enable row level security;
alter table madzone.game_drafts enable row level security;
revoke all on madzone.game_author_cities, madzone.game_drafts from public, anon, authenticated;

alter table madzone.game_codes
  add column difficulty text not null default 'A' check (difficulty in ('A', 'B', 'C', 'D', 'E')),
  add column camouflaged boolean not null default false;

create function madzone.game_builder_workspace(p_draft uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  return (
    with allowed_cities as (
      select c.slug, c.name, c.time_zone
      from madzone.game_author_cities a
      join madzone.cities c on c.slug = a.city_slug
      where a.player_id = actor
    ), own_items as (
      select d.*, jsonb_build_object(
        'id', d.id, 'city', d.city_slug, 'title', coalesce(d.payload ->> 'title', ''),
        'status', case when d.game_id is null then 'draft' else 'published' end,
        'version', d.version, 'gameId', d.game_id, 'updatedAt', d.updated_at
      ) as item
      from madzone.game_drafts d
      join allowed_cities c on c.slug = d.city_slug
      where d.author_id = actor
    )
    select jsonb_build_object(
      'cities', coalesce((
        select jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'timeZone', time_zone) order by name)
        from allowed_cities
      ), '[]'::jsonb),
      'drafts', coalesce((select jsonb_agg(item order by updated_at desc, id) from own_items), '[]'::jsonb),
      'draft', (select item || jsonb_build_object('payload', payload) from own_items where id = p_draft)
    )
  );
end;
$$;

create function madzone.game_builder_create(p_city text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  new_draft uuid;
begin
  perform madzone.require_player_profile();
  perform 1 from madzone.game_author_cities a where a.city_slug = p_city and a.player_id = actor for key share;
  if not found then raise exception 'builder_forbidden' using errcode = '42501'; end if;

  insert into madzone.game_drafts (author_id, city_slug, payload)
  values (actor, p_city, jsonb_build_object(
    'title', '', 'summary', '', 'startsAt', '', 'registrationClosesAt', '', 'meetingPoint', '',
    'durationMinutes', 90, 'minPlayers', 2, 'maxPlayers', 6, 'ranked', false, 'stages', '[]'::jsonb
  ))
  returning id into new_draft;
  return new_draft;
end;
$$;

-- Take the same grant and draft locks for each write. A completed access revocation
-- rejects the next call, even if an author still has the editor open.
create function madzone.lock_game_builder_draft(p_draft uuid) returns madzone.game_drafts
language plpgsql set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
begin
  perform madzone.require_player_profile();
  select d.* into item
  from madzone.game_drafts d
  join madzone.game_author_cities a on a.city_slug = d.city_slug and a.player_id = d.author_id
  where d.id = p_draft and d.author_id = actor
  for key share of a for update of d;
  if not found then raise exception 'builder_forbidden' using errcode = '42501'; end if;
  return item;
end;
$$;

-- Drafts can be incomplete. Reject malformed or oversize values before storing them.
create function madzone.validate_game_builder_payload(p_payload jsonb) returns void
language plpgsql immutable set search_path = ''
as $$
declare
  stage jsonb;
  stages jsonb := coalesce(nullif(p_payload -> 'stages', 'null'), '[]');
  answers jsonb;
  codes jsonb;
begin
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text) > 524288
    or jsonb_typeof(stages) <> 'array' then
    raise exception 'builder_invalid_payload';
  end if;
  if jsonb_array_length(stages) > 99 or exists (
    select 1
    from (values ('title', 100), ('summary', 3000), ('startsAt', 16),
      ('registrationClosesAt', 16), ('meetingPoint', 220)) as f(key, max_length)
    where jsonb_typeof(p_payload -> f.key) not in ('string', 'null')
      or char_length(p_payload ->> f.key) > f.max_length
  ) or exists (
    select 1 from unnest(array['durationMinutes', 'minPlayers', 'maxPlayers']) as f(key)
    where jsonb_typeof(p_payload -> f.key) not in ('number', 'null')
  ) or jsonb_typeof(p_payload -> 'ranked') not in ('boolean', 'null') then
    raise exception 'builder_invalid_payload';
  end if;

  for stage in select value from jsonb_array_elements(stages) loop
    answers := coalesce(nullif(stage -> 'answers', 'null'), '[]');
    codes := coalesce(nullif(stage -> 'codes', 'null'), '[]');
    if jsonb_typeof(stage) <> 'object' or jsonb_typeof(answers) <> 'array' or jsonb_typeof(codes) <> 'array'
      or exists (
        select 1
        from (values ('id', 80), ('title', 100), ('task', 3000), ('hint', 1500),
          ('pointLabel', 220), ('riddle', 1500)) as f(key, max_length)
        where jsonb_typeof(stage -> f.key) not in ('string', 'null')
          or char_length(stage ->> f.key) > f.max_length
      ) or exists (
        select 1 from unnest(array['latitude', 'longitude', 'hintDelaySeconds']) as f(key)
        where jsonb_typeof(stage -> f.key) not in ('number', 'null')
      ) then
      raise exception 'builder_invalid_payload';
    end if;
    if jsonb_array_length(answers) > 10 or jsonb_array_length(codes) > 100 or exists (
      select 1 from jsonb_array_elements(answers) as a(value)
      where jsonb_typeof(a.value) <> 'string' or char_length(a.value #>> '{}') > 120
    ) or exists (
      select 1 from jsonb_array_elements(codes) as c(value)
      where jsonb_typeof(c.value) <> 'object'
        or jsonb_typeof(c.value -> 'value') not in ('string', 'null')
        or char_length(c.value ->> 'value') > 24
        or jsonb_typeof(c.value -> 'difficulty') not in ('string', 'null')
        or char_length(c.value ->> 'difficulty') > 1
        or jsonb_typeof(c.value -> 'isBonus') not in ('boolean', 'null')
        or jsonb_typeof(c.value -> 'camouflaged') not in ('boolean', 'null')
    ) then
      raise exception 'builder_invalid_payload';
    end if;
  end loop;
end;
$$;

create function madzone.game_builder_save(p_draft uuid, p_expected_version integer, p_payload jsonb) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
begin
  if item.game_id is not null then raise exception 'builder_locked'; end if;
  if item.version is distinct from p_expected_version then raise exception 'builder_conflict'; end if;
  perform madzone.validate_game_builder_payload(p_payload);

  update madzone.game_drafts d
  set payload = p_payload, version = d.version + 1, updated_at = statement_timestamp()
  where d.id = item.id
  returning d.version into item.version;
  return item.version;
end;
$$;

create function madzone.game_builder_publish(p_draft uuid, p_expected_version integer) returns uuid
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
      if point_label is null or latitude is null or longitude is null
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
        or difficulty not in ('A', 'B', 'C', 'D', 'E') then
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

create function public.game_builder_workspace(draft uuid default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select madzone.game_builder_workspace(draft); $$;

create function public.game_builder_create(city text) returns uuid
language sql security invoker set search_path = ''
as $$ select madzone.game_builder_create(city); $$;

create function public.game_builder_save(draft uuid, expected_version integer, payload jsonb) returns integer
language sql security invoker set search_path = ''
as $$ select madzone.game_builder_save(draft, expected_version, payload); $$;

create function public.game_builder_publish(draft uuid, expected_version integer) returns uuid
language sql security invoker set search_path = ''
as $$ select madzone.game_builder_publish(draft, expected_version); $$;

revoke all on function madzone.lock_game_builder_draft(uuid), madzone.validate_game_builder_payload(jsonb)
from public, anon, authenticated;
revoke all on function madzone.game_builder_workspace(uuid), madzone.game_builder_create(text),
  madzone.game_builder_save(uuid, integer, jsonb), madzone.game_builder_publish(uuid, integer),
  public.game_builder_workspace(uuid), public.game_builder_create(text),
  public.game_builder_save(uuid, integer, jsonb), public.game_builder_publish(uuid, integer)
from public, anon, authenticated;
grant execute on function madzone.game_builder_workspace(uuid), madzone.game_builder_create(text),
  madzone.game_builder_save(uuid, integer, jsonb), madzone.game_builder_publish(uuid, integer),
  public.game_builder_workspace(uuid), public.game_builder_create(text),
  public.game_builder_save(uuid, integer, jsonb), public.game_builder_publish(uuid, integer)
to authenticated;
