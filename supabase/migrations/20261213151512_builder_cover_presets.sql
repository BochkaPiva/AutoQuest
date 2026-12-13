-- An omitted cover keeps automatic selection. Only a preset may supply a public path.
create function madzone.builder_cover_path(p_cover jsonb) returns text
language plpgsql immutable strict set search_path = '' as $$
declare
  preset text := p_cover #>> '{}';
begin
  if preset = 'night-line' then
    return '/images/game-covers/night-line.jpg';
  elsif preset in ('night-city', 'night-crew', 'night-finish', 'night-street', 'night-car') then
    return '/images/game-covers/' || preset || '.webp';
  end if;
  raise exception 'builder_invalid_payload';
end;
$$;
revoke all on function madzone.builder_cover_path(jsonb) from public, anon, authenticated;

create or replace function madzone.validate_game_builder_payload(p_payload jsonb) returns void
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

  perform madzone.builder_cover_path(p_payload -> 'cover');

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
        or char_length(c.value ->> 'difficulty') > 3
        or jsonb_typeof(c.value -> 'isBonus') not in ('boolean', 'null')
        or jsonb_typeof(c.value -> 'camouflaged') not in ('boolean', 'null')
    ) then
      raise exception 'builder_invalid_payload';
    end if;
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
  update madzone.games
  set published = false, cover_path = madzone.builder_cover_path(item.payload -> 'cover')
  where id = game;
  delete from madzone.game_operators where game_id = game;
  update madzone.game_drafts set review_state = 'pending', review_note = null where id = p_draft;
  insert into madzone.platform_moderation_log (request_id, actor_id, subject_id, subject, action)
    values (gen_random_uuid(), item.author_id, item.id, coalesce(item.payload->>'title', ''), 'game_submitted');
  return game;
end;
$$;

create or replace function madzone.game_catalog(city text, since timestamptz, game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(announcement) order by announcement."startsAt", announcement.id), '[]'::jsonb)
  from (
    select g.id, g.title, g.summary, g.cover_path as "coverPath", g.ranked, g.starts_at as "startsAt",
      g.registration_closes_at as "registrationClosesAt", g.registration_closes_at > now() as "registrationOpen",
      g.min_players as "minPlayers", g.max_players as "maxPlayers",
      r.game_id is not null as "hasRoom",
      case when clock.phase in ('active', 'paused') then 'live'
        when clock.phase in ('stopped', 'expired') then 'finished'
        when g.starts_at > now() or clock.phase = 'waiting' then 'upcoming'
        else 'finished' end as phase,
      jsonb_build_object('slug', c.slug, 'name', c.name, 'timeZone', c.time_zone) as city,
      case when g.meeting_point is not null then
        jsonb_build_object('label', g.meeting_point, 'lat', g.meeting_lat, 'lng', g.meeting_lng)
      end as "meetingPoint"
    from madzone.games g
    join madzone.cities c on c.slug = g.city_slug
    left join madzone.game_routes r on r.game_id = g.id
    left join lateral madzone.game_clock(g.id, now()) clock on true
    where g.published and (city is null or g.city_slug = city)
      and ((game is not null and g.id = game) or (game is null and (
        g.starts_at >= coalesce(since, now())
        or (since is null and (
          clock.phase in ('waiting', 'active', 'paused')
          or (clock.phase in ('stopped', 'expired') and clock.started_at >= now() - interval '24 hours')
        ))
      )))
    order by g.starts_at, g.id
    limit 100
  ) announcement;
$$;
