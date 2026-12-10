alter table madzone.game_codes drop constraint game_codes_difficulty_check;
alter table madzone.game_codes add constraint game_codes_difficulty_check
  check (difficulty in ('A','B','G','E','N','ABG','C','D'));

alter table madzone.game_drafts drop constraint game_drafts_review_state_check;
alter table madzone.game_drafts add constraint game_drafts_review_state_check
  check (review_state in ('pending','changes_requested','approved','rejected'));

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

create or replace function madzone.validate_draft_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(coalesce(nullif(new.payload -> 'stages', 'null'), '[]')) as stage(value)
    cross join unnest(array['task','riddle','hint']) as slot(name)
    cross join lateral (select stage.value -> 'media' -> slot.name as asset) as ref
    where ref.asset is not null and jsonb_typeof(ref.asset) <> 'null'
      and not exists (
        select 1 from madzone.game_media m
        where m.id = case when ref.asset ->> 'id' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
          then (ref.asset ->> 'id')::uuid end
          and m.draft_id = new.id
          and m.slot = slot.name and m.mime = ref.asset ->> 'mime' and m.ready
      )
  ) then raise exception 'builder_invalid_media'; end if;
  return new;
end;
$$;

create or replace function madzone.lock_game_builder_draft(p_draft uuid) returns madzone.game_drafts
language plpgsql set search_path = '' as $$
declare item madzone.game_drafts;
begin
  perform madzone.require_player_profile();
  select d.* into item
  from madzone.game_drafts d
  join madzone.game_author_cities a on a.city_slug = d.city_slug and a.player_id = d.author_id
  where d.id = p_draft and d.author_id = (select auth.uid()) and d.moderated_at is null
  for key share of a for update of d;
  if not found then raise exception 'builder_forbidden' using errcode = '42501'; end if;
  if item.review_state = 'rejected' then raise exception 'builder_locked'; end if;
  return item;
end;
$$;

create or replace function madzone.game_builder_workspace(p_draft uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  return (
    with allowed as (
      select c.slug, c.name, c.time_zone, a.remaining_games from madzone.game_author_cities a
      join madzone.cities c on c.slug = a.city_slug where a.player_id = actor
    ), review as (
      select d.* from madzone.game_drafts d where d.id = p_draft and d.review_state = 'pending'
        and d.moderated_at is null and d.author_id <> actor
        and (madzone.is_platform_owner() or madzone.is_city_game_reviewer(d.city_slug))
    ), own_items as (
      select d.*, false as reviewer from madzone.game_drafts d
        join allowed a on a.slug = d.city_slug where d.author_id = actor and d.moderated_at is null
      union all select review.*, true from review
    ), summaries as (
      select d.*, jsonb_build_object('id',d.id,'city',d.city_slug,'title',coalesce(d.payload ->> 'title',''),
        'version',d.version,'gameId',case when g.published and g.moderated_at is null then d.game_id end,
        'status',case when g.moderated_at is not null then 'archived' when d.review_state = 'pending' then 'pending'
          when d.review_state = 'changes_requested' then 'changes_requested'
          when d.review_state = 'rejected' then 'rejected' when d.game_id is not null then 'published' else 'draft' end,
        'reviewNote',d.review_note,'updatedAt',d.updated_at) as summary
      from own_items d left join madzone.games g on g.id = d.game_id
    ), city_list as (
      select slug,name,time_zone,remaining_games,false as review_only from allowed
      union all
      select c.slug,c.name,c.time_zone,0,true from madzone.cities c join review r on r.city_slug = c.slug
        where not exists (select 1 from allowed a where a.slug = c.slug)
    )
    select jsonb_build_object(
      'cities', coalesce((select jsonb_agg(jsonb_build_object('slug',slug,'name',name,'timeZone',time_zone,
        'remaining',remaining_games,'reviewOnly',review_only) order by name) from city_list), '[]'::jsonb),
      'drafts', coalesce((select jsonb_agg(summary order by updated_at desc,id) from summaries where not reviewer), '[]'::jsonb),
      'draft', (select summary || jsonb_build_object('payload',payload,'reviewer',reviewer,
        'canDecide', reviewer and madzone.is_city_game_reviewer(city_slug)) from summaries where id = p_draft)
    )
  );
end;
$$;

create or replace function public.city_game_review(city text, item uuid default null, reviewed boolean default false, page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  if not madzone.is_city_game_reviewer(city) then
    raise exception using errcode = '42501', message = 'city_review_forbidden';
  end if;
  return (
    with drafts as (
      select d.id, d.review_state, d.updated_at,
        jsonb_build_object('id',d.id,'name',d.payload->>'title','city',c.name,'citySlug',d.city_slug,'zone',c.time_zone,
          'nickname',p.nickname,'status',d.review_state,'reviewVersion',d.version,'startsAt',d.payload->>'startsAt',
          'createdAt',d.updated_at,'reason',d.review_note) as row
      from madzone.game_drafts d join madzone.cities c on c.slug = d.city_slug
      join public.profiles p on p.id = d.author_id
      where d.city_slug = city and d.moderated_at is null and d.review_state in ('pending','changes_requested','approved','rejected')
    ), listed as (
      select d.* from drafts d where (d.review_state <> 'pending') = reviewed
      order by d.updated_at desc, d.id limit 21 offset greatest(0, least(page_offset, 100000))
    )
    select jsonb_build_object(
      'rows',coalesce((select jsonb_agg(row order by updated_at desc,id) from listed),'[]'::jsonb),
      'item',(select row from drafts where id = item),
      'history',coalesce((select jsonb_agg(jsonb_build_object('action',l.action,'date',l.created_at,'actor',p.nickname,
        'reason',l.reason) order by l.created_at desc,l.request_id) from drafts d
        join madzone.platform_moderation_log l on l.subject_id = d.id
        left join public.profiles p on p.id = l.actor_id
        where d.id = item and l.action in ('game_approved','game_changes_requested','game_rejected')),'[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.game_media_author(draft uuid, medium uuid, writing boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',m.id,'mime',m.mime,'bytes',m.bytes,'ready',m.ready,
    'path',m.draft_id::text || '/' || m.id::text)
  from madzone.game_media m join madzone.game_drafts d on d.id = m.draft_id
  where d.id = draft and m.id = medium and d.moderated_at is null
    and ((d.author_id = (select auth.uid()) and exists (select 1 from madzone.game_author_cities a
      where a.city_slug = d.city_slug and a.player_id = d.author_id))
      or (not writing and d.review_state = 'pending' and d.author_id <> (select auth.uid())
        and (madzone.is_platform_owner() or madzone.is_city_game_reviewer(d.city_slug))))
    and (case when writing then d.game_id is null and d.review_state is distinct from 'rejected' else m.ready end);
$$;

create or replace function madzone.record_platform_audit_context() returns trigger
language plpgsql set search_path = '' as $$
declare
  city text;
  version integer;
begin
  if new.action in ('game_submitted','game_approved','game_changes_requested','game_rejected','archive_draft') then
    select d.city_slug, d.version - case when new.action in ('game_changes_requested','game_rejected') then 1 else 0 end
      into city, version from madzone.game_drafts d where d.id = new.subject_id;
  elsif new.action = 'archive_game' then
    select g.city_slug into city from madzone.games g where g.id = new.subject_id;
  elsif new.action in ('approved','rejected') then
    select q.city_slug into city from madzone.team_creation_requests q where q.id = new.subject_id;
  elsif new.action in ('restrict_player','restore_player') then
    select p.home_city into city from public.profiles p where p.id = new.subject_id;
  end if;
  new.context := jsonb_build_object('city', city, 'version', version,
    'actor', (select p.nickname from public.profiles p where p.id = new.actor_id));
  return new;
end;
$$;

create or replace function madzone.command_event_title(action text) returns text
language sql immutable set search_path = '' as $$
  select case action
    when 'invite' then 'Приглашён комендант' when 'appoint_self' then 'Комендант назначен'
    when 'accept' then 'Комендант назначен' when 'decline' then 'Приглашение отклонено'
    when 'cancel_invite' then 'Приглашение отозвано' when 'revoke_admin' then 'Права коменданта отозваны'
    when 'create_city' then 'Город добавлен' when 'grant_author' then 'Выдан допуск организатора'
    when 'revoke_author' then 'Допуск организатора отозван' when 'grant_operator' then 'Назначен диспетчер'
    when 'revoke_operator' then 'Допуск диспетчера отозван' when 'grant_captain' then 'Выдан допуск капитана'
    when 'revoke_captain' then 'Допуск капитана отозван' when 'restrict_player' then 'Доступ ограничен'
    when 'restore_player' then 'Доступ восстановлен' when 'archive_game' then 'Игра в архиве'
    when 'archive_draft' then 'Черновик в архиве' when 'team_submitted' then 'Заявка экипажа подана'
    when 'approved' then 'Заявка экипажа одобрена' when 'rejected' then 'Заявка экипажа отклонена'
    when 'game_submitted' then 'Маршрут отправлен на проверку' when 'game_approved' then 'Игра опубликована'
    when 'game_rejected' then 'Маршрут отклонён'
    when 'game_changes_requested' then 'Маршрут возвращён автору' else 'Административное действие' end;
$$;

create or replace function public.command_catalog(section text, city text default null, search text default null,
  state text default null, kind text default null, since date default null, until_date date default null,
  page_offset integer default 0, page_size integer default 8, item text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  needle text := lower(ltrim(left(coalesce(btrim(search), ''), 120), '@'));
  result jsonb;
begin
  perform madzone.require_platform_owner(false);
  with catalog as (
    select p.id::text, p.home_city as city_slug, p.nickname as sort_name, null::timestamptz as sort_date,
      case when x.player_id is null then 'active' else 'restricted' end as status, null::text as category,
      concat_ws(' ', p.nickname, p.display_name) as searchable,
      jsonb_build_object('name', p.display_name, 'nickname', p.nickname, 'team', t.name, 'teamId', t.id, 'avatarVersion', s.avatar_version,
        'owner', exists(select 1 from madzone.platform_admins a where a.player_id = p.id),
        'restriction', x.reason) as info
    from public.profiles p left join madzone.team_members m on m.user_id = p.id
    left join madzone.teams t on t.id = m.team_id left join madzone.player_restrictions x on x.player_id = p.id
    left join madzone.player_card_settings s on s.player_id = p.id
    where section = 'players' and p.nickname is not null
    union all
    select q.id::text, q.city_slug, q.name, q.created_at, q.status, null, concat_ws(' ', q.name, p.nickname),
      jsonb_build_object('name', q.name, 'nickname', p.nickname, 'motto', q.motto, 'hasPicture', q.picture is not null,
        'teamId', q.team_id, 'reason', q.reason, 'reviewedAt', q.reviewed_at)
    from madzone.team_creation_requests q join public.profiles p on p.id = q.applicant_id where section = 'requests'
    union all
    select t.id::text, coalesce(t.city_slug, p.home_city), t.name, null, null, null, concat_ws(' ', t.name, p.nickname),
      jsonb_build_object('name', t.name, 'nickname', p.nickname, 'motto', t.motto, 'hasPicture', t.picture is not null,
        'members', (select count(*) from madzone.team_members m where m.team_id = t.id))
    from madzone.teams t left join public.profiles p on p.id = t.captain_id where section = 'teams'
    union all
    select coalesce(case when not g.published and d.review_state = 'pending' then d.id end, g.id)::text,
      g.city_slug, g.title, g.starts_at,
      case when g.moderated_at is not null then 'archived' when g.published then 'published'
        when d.review_state = 'pending' then 'pending' else 'hidden' end,
      case when g.ranked then 'ranked' else 'test' end, g.title,
      jsonb_build_object('name', g.title, 'nickname', p.nickname, 'startsAt', g.starts_at, 'gameId', g.id, 'draftId', d.id,
        'entries', (select count(*) from madzone.game_entries e where e.game_id = g.id))
    from madzone.games g left join madzone.game_drafts d on d.game_id = g.id
    left join public.profiles p on p.id = d.author_id
    where section = 'games'
    union all
    select d.id::text, d.city_slug, d.payload->>'title', null,
      case when d.moderated_at is not null then 'archived' when d.review_state = 'changes_requested' then 'changes_requested' else 'draft' end,
      case when d.payload->>'ranked' = 'true' then 'ranked' else 'test' end, d.payload->>'title',
      jsonb_build_object('name', coalesce(nullif(d.payload->>'title', ''), 'Без названия'), 'nickname', p.nickname,
        'draftId', d.id, 'entries', 0)
    from madzone.game_drafts d left join public.profiles p on p.id = d.author_id
    where section = 'games' and d.game_id is null
    union all
    select d.id::text, d.city_slug, d.payload->>'title', d.updated_at, d.review_state, null,
      concat_ws(' ', d.payload->>'title', p.nickname),
      jsonb_build_object('name', d.payload->>'title', 'nickname', p.nickname, 'reviewVersion', d.version,
        'startsAt', d.payload->>'startsAt', 'reason', d.review_note, 'gameId', d.game_id)
    from madzone.game_drafts d join public.profiles p on p.id = d.author_id
    where section = 'game_review' and d.review_state in ('pending','changes_requested','approved','rejected') and d.moderated_at is null
    union all
    select l.request_id::text, coalesce(d.city_slug, g.city_slug, q.city_slug, p.home_city), l.subject, l.created_at,
      l.action, case when l.action like 'game_%' or l.action like 'archive_%' then 'game'
        when l.action in ('restrict_player','restore_player') then 'access' else 'crew' end,
      concat_ws(' ', l.subject, a.nickname, l.action, l.reason, case l.action
        when 'restrict_player' then 'Доступ ограничен' when 'restore_player' then 'Доступ восстановлен'
        when 'game_approved' then 'Игра опубликована' when 'game_changes_requested' then 'Маршрут возвращён' when 'game_rejected' then 'Маршрут отклонён'
        when 'approved' then 'Заявка экипажа одобрена' when 'rejected' then 'Заявка экипажа отклонена' end),
      jsonb_build_object('name', l.subject, 'nickname', a.nickname, 'reason', l.reason)
    from madzone.platform_moderation_log l left join public.profiles a on a.id = l.actor_id
    left join public.profiles p on p.id = l.subject_id left join madzone.game_drafts d on d.id = l.subject_id
    left join madzone.games g on g.id = l.subject_id left join madzone.team_creation_requests q on q.id = l.subject_id
    where section = 'history'
    union all
    select 'city-' || l.id, l.city_slug, coalesce(p.nickname, g.title, c.name), l.created_at, l.action, 'access',
      concat_ws(' ', p.nickname, a.nickname, g.title, c.name, l.action),
      jsonb_build_object('name', coalesce(p.nickname, g.title, c.name), 'nickname', a.nickname, 'gameId', g.id)
    from madzone.admin_role_log l join madzone.cities c on c.slug = l.city_slug
    left join public.profiles a on a.id = l.actor_id left join public.profiles p on p.id = l.player_id
    left join madzone.games g on g.id = l.game_id where section = 'history'
    union all
    select 'request-' || q.id, q.city_slug, q.name, q.created_at, 'team_submitted', 'crew',
      concat_ws(' ', p.nickname, q.name, 'заявка экипажа подана'),
      jsonb_build_object('name', q.name, 'nickname', p.nickname)
    from madzone.team_creation_requests q join public.profiles p on p.id = q.applicant_id where section = 'history'
  ), filtered as (
    select catalog.*, c.name as city_name, c.time_zone from catalog left join madzone.cities c on c.slug = catalog.city_slug
    where (city is null or catalog.city_slug = city)
      and (item is null or catalog.id = item)
      and (needle = '' or position(needle in lower(catalog.searchable)) > 0)
      and (kind is null or category = kind)
      and (since is null or (sort_date at time zone 'Asia/Omsk')::date >= since)
      and (until_date is null or (sort_date at time zone 'Asia/Omsk')::date <= until_date)
  ), matching as (
    select * from filtered where state is null or (case when state = 'reviewed' then status <> 'pending' else status = state end)
  )
  select jsonb_build_object('total', (select count(*) from matching),
    'pending', (select count(*) from filtered where status = 'pending'),
    'reviewed', (select count(*) from filtered where status <> 'pending'),
    'rows', coalesce((select jsonb_agg(row) from (
      select info || jsonb_build_object('id', id, 'city', city_name, 'citySlug', city_slug, 'zone', time_zone,
        'status', status, 'kind', category, 'createdAt', sort_date) as row
      from matching order by case when section = 'games' then status = 'archived' end,
        sort_date desc nulls last, lower(sort_name), id
      limit greatest(1, least(page_size, 30)) offset greatest(0, least(page_offset, 100000))
    ) rows), '[]'::jsonb)) into result;
  return result;
end;
$$;

create or replace function public.command_item(section text, item uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_platform_owner(false);
  if section = 'players' then
    return (select jsonb_build_object(
      'crewRole', case when t.captain_id = p.id then 'Капитан' when m.is_deputy then 'Заместитель' else 'Участник' end,
      'protectedPlayer', exists(select 1 from madzone.platform_admins a where a.player_id = p.id)
        or exists(select 1 from madzone.city_admins a where a.player_id = p.id)
        or exists(select 1 from madzone.game_operators o cross join lateral madzone.game_clock(o.game_id, statement_timestamp()) clock
          where o.user_id = p.id and clock.phase in ('active','paused')),
      'commands', coalesce((select jsonb_agg(c.name order by c.name) from madzone.city_admins a join madzone.cities c on c.slug = a.city_slug where a.player_id = p.id),'[]'::jsonb),
      'authors', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'remaining', a.remaining_games) order by c.name)
        from madzone.game_author_cities a join madzone.cities c on c.slug = a.city_slug where a.player_id = p.id),'[]'::jsonb),
      'operators', coalesce((select jsonb_agg(jsonb_build_object('name', g.title, 'date', g.starts_at, 'zone', c.time_zone) order by g.starts_at desc)
        from madzone.game_operators o join madzone.games g on g.id = o.game_id join madzone.cities c on c.slug = g.city_slug where o.user_id = p.id and g.moderated_at is null),'[]'::jsonb),
      'decision', (select jsonb_build_object('date', l.created_at, 'actor', a.nickname, 'reason', l.reason)
        from madzone.platform_moderation_log l left join public.profiles a on a.id = l.actor_id
        where l.subject_id = p.id and l.action in ('restrict_player','restore_player') order by l.created_at desc limit 1))
      from public.profiles p left join madzone.team_members m on m.user_id = p.id left join madzone.teams t on t.id = m.team_id where p.id = item);
  elsif section = 'teams' then
    return (select jsonb_build_object('roster', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name,
      'nickname', p.nickname, 'role', case when t.captain_id = p.id then 'Капитан' when m.is_deputy then 'Заместитель' else 'Участник' end)
      order by (t.captain_id = p.id) desc, m.is_deputy desc, p.nickname) from madzone.team_members m join public.profiles p on p.id = m.user_id where m.team_id = t.id),'[]'::jsonb),
      'waiting', (select count(*) from madzone.team_join_requests q where q.team_id = t.id and q.status = 'pending'),
      'captains', coalesce((select jsonb_agg(jsonb_build_object('nickname', p.nickname, 'date', l.created_at) order by l.created_at desc)
        from madzone.team_management_log l left join public.profiles p on p.id = l.target_id where l.team_id = t.id and l.action = 'transfer'),'[]'::jsonb)) from madzone.teams t where t.id = item);
  elsif section = 'requests' then
    return (select jsonb_build_object('decision', jsonb_build_object('date', q.reviewed_at, 'actor', p.nickname, 'reason', q.reason))
      from madzone.team_creation_requests q left join madzone.platform_moderation_log l on l.subject_id = q.id
        and l.action in ('approved','rejected')
      left join public.profiles p on p.id = l.actor_id where q.id = item);
  elsif section = 'games' then
    return (select jsonb_build_object('phase', clock.phase, 'operators', coalesce((select jsonb_agg(p.nickname order by p.nickname)
      from madzone.game_operators o join public.profiles p on p.id = o.user_id where o.game_id = g.id),'[]'::jsonb),
      'operator', madzone.is_game_operator(g.id),
      'runExists', exists(select 1 from madzone.game_run_control r where r.game_id = g.id)) from madzone.games g
      cross join lateral madzone.game_clock(g.id, statement_timestamp()) clock where g.id = item);
  elsif section = 'game_review' then
    return jsonb_build_object('history', coalesce((select jsonb_agg(jsonb_build_object('action', l.action, 'date', l.created_at,
      'actor', p.nickname, 'reason', l.reason) order by l.created_at desc)
      from madzone.platform_moderation_log l left join public.profiles p on p.id = l.actor_id
      where l.subject_id = item and l.action in ('game_approved','game_changes_requested','game_rejected')),'[]'::jsonb));
  end if;
  return null;
end;
$$;

create function madzone.decide_game_draft(p_draft uuid, p_version integer, decision text, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
  factor uuid := madzone.admin_mfa_factor(false);
  note text := nullif(btrim(p_note),'');
begin
  perform madzone.require_player_profile();
  if (decision is null or decision not in ('approved','changes_requested','rejected')) or p_version is null then raise exception 'invalid_decision'; end if;
  select * into item from madzone.game_drafts where id = p_draft and moderated_at is null for update;
  if not found or item.author_id = actor then
    raise exception using errcode = '42501', message = 'city_review_forbidden';
  end if;
  perform 1 from madzone.city_admins a where a.city_slug = item.city_slug and a.player_id = actor
    and a.factor_id = factor for share;
  if not found then raise exception using errcode = '42501', message = 'city_review_forbidden'; end if;
  if factor is distinct from madzone.admin_mfa_factor(true) then
    raise exception using errcode = '42501', message = 'fresh_mfa_required';
  end if;
  if item.review_state = decision and item.version = p_version + (case when decision = 'approved' then 0 else 1 end) then return 'ok'; end if;
  if item.review_state is distinct from 'pending' then raise exception 'decision_already_made'; end if;
  if item.version <> p_version then raise exception 'builder_conflict'; end if;
  if decision = 'approved' then
    update madzone.games set published = true where id = item.game_id and city_slug = item.city_slug
      and registration_closes_at > clock_timestamp();
    if not found then raise exception 'builder_invalid_schedule'; end if;
    insert into madzone.game_operators(game_id,user_id) values (item.game_id,item.author_id) on conflict do nothing;
    update madzone.game_drafts set review_state = decision where id = p_draft;
  else
    if note is null or char_length(note) not between 3 and 300 then raise exception 'reason_required'; end if;
    update madzone.game_drafts set game_id = null, review_state = decision, review_note = note,
      version = version + 1, updated_at = statement_timestamp() where id = p_draft;
    delete from madzone.games where id = item.game_id;
  end if;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
  values (gen_random_uuid(), actor, p_draft, coalesce(item.payload ->> 'title',''), 'game_' || decision, note);
  return 'ok';
end;
$$;

create or replace function madzone.review_game_draft(p_draft uuid, p_version integer, p_approve boolean, p_note text) returns text
language sql security definer set search_path = '' as $$
  select madzone.decide_game_draft(p_draft, p_version,
    case when p_approve then 'approved' when not p_approve then 'changes_requested' end, p_note);
$$;

create function public.reject_game_draft(draft uuid, review_version integer, reason text)
returns text language sql security definer set search_path = '' as $$
  select madzone.decide_game_draft(draft, review_version, 'rejected', reason);
$$;

revoke all on function madzone.decide_game_draft(uuid, integer, text, text),
  public.reject_game_draft(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.reject_game_draft(uuid, integer, text) to authenticated;

create or replace function madzone.game_room_stage_completion(p_game uuid, p_team uuid, p_snapshot jsonb,
  p_started_at timestamptz, p_effective_at timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select p_snapshot
    || case when totals.penalty > 0 then jsonb_build_object('stagePenaltySeconds',totals.penalty) else '{}'::jsonb end
    || case when stage.state is not null or categories.items <> '[]'::jsonb then jsonb_build_object('stage', p_snapshot->'stage'
      || case when stage.state is not null then jsonb_build_object('completion',stage.state) else '{}'::jsonb end
      || jsonb_build_object('codeClasses',categories.items)) else '{}'::jsonb end
  from (select madzone.stage_completion_state(p_game, p_team, (p_snapshot->'stage'->>'position')::integer,
    p_started_at, p_effective_at) as state) stage
  cross join lateral (
    select sum(a.penalty_seconds)::integer as penalty from madzone.game_stage_actions a
    where a.game_id = p_game and a.team_id = p_team
  ) totals
  cross join lateral (
    select coalesce(jsonb_agg(to_jsonb(counts) order by array_position(array['A','B','G','E','N','ABG','C','D'], counts.class)), '[]'::jsonb) as items
    from (
      select case when code.camouflaged then 'N' else code.difficulty end as class,
        count(*) as total, count(find.code) as found
      from madzone.game_codes code
      left join madzone.room_finds find on find.game_id = code.game_id and find.code = code.code and find.team_id = p_team
      where jsonb_typeof(p_snapshot->'stage') = 'object' and p_snapshot->'stage'->>'riddle' is null
        and code.game_id = p_game
        and code.stage_position = (p_snapshot->'stage'->>'position')::integer and not code.is_bonus
      group by 1
    ) counts
  ) categories;
$$;
