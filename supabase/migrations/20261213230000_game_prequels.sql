-- Every prequel owns its own route, clock, applications and results.
alter table madzone.games
  add column game_kind text not null default 'main' check (game_kind in ('main', 'prequel')),
  add column main_game_id uuid references madzone.games(id) on delete set null,
  add constraint games_main_game_check check (main_game_id is null or (game_kind = 'prequel' and main_game_id <> id));

create index games_main_game_idx on madzone.games(main_game_id, starts_at) where main_game_id is not null;

-- One atomic creation, including the initial type. Existing clients omit game_kind.
drop function public.game_builder_create(text);
drop function madzone.game_builder_create(text);
create function madzone.game_builder_create(p_city text, p_game_kind text default 'main') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  new_draft uuid;
begin
  perform madzone.require_builder_city(p_city, true);
  if p_game_kind is null or p_game_kind not in ('main', 'prequel') then raise exception 'builder_invalid_payload'; end if;
  insert into madzone.game_drafts (author_id, city_slug, payload)
  values (actor, p_city, jsonb_build_object(
    'gameKind', p_game_kind,
    'title', '', 'summary', '', 'startsAt', '', 'registrationClosesAt', '', 'meetingPoint', '',
    'durationMinutes', 90, 'minPlayers', 2, 'maxPlayers', 6, 'ranked', false, 'stages', '[]'::jsonb
  ))
  returning id into new_draft;
  return new_draft;
end;
$$;

create function public.game_builder_create(city text, game_kind text default 'main') returns uuid
language sql set search_path = '' as $$ select madzone.game_builder_create(city, game_kind); $$;
revoke all on function madzone.game_builder_create(text,text), public.game_builder_create(text,text) from public, anon;
grant execute on function madzone.game_builder_create(text,text), public.game_builder_create(text,text) to authenticated;

-- Drafts can be saved offline before their link is chosen. Only accept typed fields.
alter table madzone.game_drafts add constraint game_drafts_kind_check check (
  (not (payload ? 'gameKind') or payload -> 'gameKind' in ('"main"'::jsonb, '"prequel"'::jsonb))
  and (payload ->> 'mainGameId' is null or (
    coalesce(payload ->> 'gameKind', 'main') = 'prequel'
    and payload ->> 'mainGameId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  ))
);

-- Check the link both when compiling for review and when publishing.
create function madzone.check_prequel_link() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.published and not new.published and old.main_game_id = new.main_game_id then
    return new; -- Archiving a prequel must still work when its main game is hidden.
  end if;
  perform 1 from madzone.games parent
    where parent.id = new.main_game_id and parent.game_kind = 'main'
      and parent.city_slug = new.city_slug and parent.published and parent.moderated_at is null
      and parent.starts_at > new.starts_at
    for share;
  if not found then raise exception 'builder_invalid_main_game'; end if;
  return new;
end;
$$;
revoke all on function madzone.check_prequel_link() from public, anon, authenticated;
create trigger check_prequel_link before insert or update of main_game_id, game_kind, city_slug, starts_at, published
  on madzone.games for each row when (new.main_game_id is not null)
  execute function madzone.check_prequel_link();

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
  set published = false, game_kind = coalesce(item.payload ->> 'gameKind', 'main'),
    main_game_id = (item.payload ->> 'mainGameId')::uuid,
    cover_path = madzone.builder_cover_path(item.payload -> 'cover')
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
      g.game_kind as "gameKind",
      case when parent.id is not null then
        jsonb_build_object('id', parent.id, 'title', parent.title, 'startsAt', parent.starts_at, 'coverPath', parent.cover_path)
      end as "mainGame",
      coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'startsAt', p.starts_at, 'coverPath', p.cover_path)
          order by p.starts_at, p.id)
        from madzone.games p where p.main_game_id = g.id and p.city_slug = g.city_slug
          and p.published and p.moderated_at is null), '[]'::jsonb) as prequels,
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
    left join madzone.games parent on parent.id = g.main_game_id and parent.city_slug = g.city_slug
      and parent.published and parent.moderated_at is null and parent.game_kind = 'main'
    join madzone.cities c on c.slug = g.city_slug
    left join madzone.game_routes r on r.game_id = g.id
    left join lateral madzone.game_clock(g.id, now()) clock on true
    where g.published and g.moderated_at is null and (city is null or g.city_slug = city)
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

CREATE OR REPLACE FUNCTION madzone.game_builder_workspace(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  return (
    with allowed as (
      select c.slug, c.name, c.time_zone, a.remaining as remaining_games, a.reserved, a.requires_mfa
      from madzone.cities c cross join lateral madzone.builder_city_access(c.slug) a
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
        'gameKind', coalesce(d.payload ->> 'gameKind','main'),
        'version',d.version,'gameId',case when g.published and g.moderated_at is null then d.game_id end,
        'status',case when g.moderated_at is not null then 'archived' when d.review_state = 'pending' then 'pending'
          when d.review_state = 'changes_requested' then 'changes_requested'
          when d.review_state = 'rejected' then 'rejected' when d.game_id is not null then 'published' else 'draft' end,
        'reviewNote',d.review_note,'updatedAt',d.updated_at) as summary
      from own_items d left join madzone.games g on g.id = d.game_id
    ), city_list as (
      select slug,name,time_zone,remaining_games,reserved,requires_mfa,false as review_only from allowed
      union all
      select c.slug,c.name,c.time_zone,0,0,false,true from madzone.cities c join review r on r.city_slug = c.slug
        where not exists (select 1 from allowed a where a.slug = c.slug)
    )
    select jsonb_build_object(
      'cities', coalesce((select jsonb_agg(jsonb_build_object('slug',slug,'name',name,'timeZone',time_zone,
        'remaining',remaining_games,'reserved',reserved,'requiresMfa',requires_mfa,'reviewOnly',review_only) order by name) from city_list), '[]'::jsonb),
      'drafts', coalesce((select jsonb_agg(summary order by updated_at desc,id) from summaries where not reviewer), '[]'::jsonb),
      'draft', (select summary || jsonb_build_object('payload',payload,'reviewer',reviewer,
        'mainGames', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'startsAt', g.starts_at, 'coverPath', g.cover_path)
          order by g.starts_at, g.id)
          from madzone.games g where g.city_slug = summaries.city_slug and g.published and g.moderated_at is null
            and g.game_kind = 'main' and (g.starts_at > now() or g.id::text = summaries.payload ->> 'mainGameId')
            and g.id is distinct from summaries.game_id), '[]'::jsonb),
        'quotaReserved', quota_state in ('reserved','legacy'),
        'canDecide', reviewer and madzone.is_city_game_reviewer(city_slug)) from summaries where id = p_draft)
    )
  );
end;
$function$;

create or replace function public.game_draft_review_preview(draft uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (
    select jsonb_build_object('id', d.id, 'city', d.city_slug, 'title', d.payload->>'title',
      'version', d.version, 'status', d.review_state, 'gameId', d.game_id, 'updatedAt', d.updated_at,
      'mainGame', (select jsonb_build_object('id', g.id, 'title', g.title, 'startsAt', g.starts_at)
        from madzone.games g where g.id = (d.payload ->> 'mainGameId')::uuid and g.city_slug = d.city_slug
          and g.published and g.moderated_at is null and g.game_kind = 'main'),
      'payload', d.payload, 'canDecide', madzone.is_city_game_reviewer(d.city_slug))
    from madzone.pending_game_reviews() d where d.id = draft
  );
end;
$$;
