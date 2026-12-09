alter table madzone.game_author_cities add column remaining_games integer check (remaining_games >= 0);
alter table madzone.game_drafts
  add column review_state text check (review_state in ('pending','changes_requested','approved')),
  add column review_note text;
create index game_drafts_pending_review_idx on madzone.game_drafts(updated_at,id) where review_state = 'pending';

create function madzone.consume_game_allowance() returns trigger
language plpgsql set search_path = '' as $$
declare allowance integer;
begin
  select remaining_games into allowance from madzone.game_author_cities
    where city_slug = new.city_slug and player_id = new.author_id for update;
  if found and allowance is not null then
    if allowance = 0 then raise exception 'builder_allowance_used'; end if;
    update madzone.game_author_cities set remaining_games = allowance - 1
      where city_slug = new.city_slug and player_id = new.author_id;
  end if;
  return new;
end;
$$;
create trigger consume_game_allowance before insert on madzone.game_drafts
for each row execute function madzone.consume_game_allowance();

create function madzone.grant_one_game(p_city text, p_nickname text, p_request uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
  author uuid;
begin
  if factor is null then return 'mfa'; end if;
  if p_request is null then return 'invalid'; end if;
  perform 1 from madzone.cities where slug = p_city for update;
  if not found then return 'forbidden'; end if;
  if not exists (select 1 from madzone.platform_admins where player_id = actor and factor_id = factor for key share)
    and not exists (select 1 from madzone.city_admins where city_slug = p_city and player_id = actor and factor_id = factor for key share)
    then return 'forbidden'; end if;
  select id into author from public.profiles where nickname = lower(btrim(p_nickname)) and home_city is not null;
  if author is null then return 'invalid_player'; end if;
  if exists (select 1 from madzone.platform_moderation_log where request_id = p_request and actor_id = actor
    and subject_id = author and action = 'grant_one_game') then return 'ok'; end if;
  insert into madzone.game_author_cities(city_slug, player_id, remaining_games) values (p_city, author, 1)
  on conflict (city_slug, player_id) do update set remaining_games = madzone.game_author_cities.remaining_games + 1
    where madzone.game_author_cities.remaining_games is not null;
  if not found then return 'unlimited_author'; end if;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
    values (p_request, actor, author, p_nickname, 'grant_one_game', p_city);
  insert into madzone.admin_role_log(city_slug, actor_id, player_id, action) values (p_city, actor, author, 'grant_author');
  return 'ok';
end;
$$;

create or replace function public.change_city_access(action text, city text default null, nickname text default null,
  game uuid default null, invite uuid default null) returns text language plpgsql set search_path = '' as $$
begin
  if action = 'appoint_self' then return madzone.appoint_owner_to_city(city); end if;
  if action = 'grant_author' then return madzone.grant_one_game(city, nickname, invite); end if;
  return madzone.change_city_access(action, city, nickname, game, invite);
exception when insufficient_privilege then
  if sqlerrm = 'fresh_mfa_required' then return 'mfa'; end if;
  raise;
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
  return item;
end;
$$;

create function madzone.is_platform_owner() returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from madzone.platform_admins where player_id = (select auth.uid())
    and factor_id = madzone.admin_mfa_factor(false));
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
        and d.author_id <> actor and madzone.is_platform_owner()
    ), own_items as (
      select d.*, false as reviewer from madzone.game_drafts d
        join allowed a on a.slug = d.city_slug where d.author_id = actor and d.moderated_at is null
      union all select review.*, true from review
    ), summaries as (
      select d.*, jsonb_build_object('id',d.id,'city',d.city_slug,'title',coalesce(d.payload ->> 'title',''),
        'version',d.version,'gameId',case when g.published and g.moderated_at is null then d.game_id end,
        'status',case when g.moderated_at is not null then 'archived' when d.review_state = 'pending' then 'pending'
          when d.review_state = 'changes_requested' then 'changes_requested'
          when d.game_id is not null then 'published' else 'draft' end,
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
      'draft', (select summary || jsonb_build_object('payload',payload,'reviewer',reviewer) from summaries where id = p_draft)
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
      or (not writing and d.review_state = 'pending' and madzone.is_platform_owner()))
    and (case when writing then d.game_id is null else m.ready end);
$$;

-- Compile the route using the existing validator. Nothing becomes visible until approval.
alter function madzone.game_builder_publish(uuid,integer) rename to compile_game_builder;
revoke all on function madzone.compile_game_builder(uuid,integer) from public, anon, authenticated;

create function madzone.submit_game_review(p_draft uuid, p_version integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
  game uuid;
begin
  if item.game_id is not null then return item.game_id; end if;
  game := madzone.compile_game_builder(p_draft, p_version);
  update madzone.games set published = false where id = game;
  delete from madzone.game_operators where game_id = game;
  update madzone.game_drafts set review_state = 'pending', review_note = null where id = p_draft;
  return game;
end;
$$;
create or replace function public.game_builder_publish(draft uuid, expected_version integer) returns uuid
language sql set search_path = '' as $$ select madzone.submit_game_review(draft, expected_version); $$;

create function madzone.review_game_draft(p_draft uuid, p_version integer, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
  note text := nullif(btrim(p_note),'');
  decision text := case when p_approve then 'approved' else 'changes_requested' end;
begin
  perform madzone.require_platform_owner(true);
  if p_approve is null or p_version is null then raise exception 'invalid_decision'; end if;
  select * into item from madzone.game_drafts where id = p_draft and moderated_at is null for update;
  if not found then raise exception 'item_not_found'; end if;
  if item.review_state = decision and item.version = p_version + (case when p_approve then 0 else 1 end) then return 'ok'; end if;
  if item.review_state is distinct from 'pending' then raise exception 'decision_already_made'; end if;
  if item.version <> p_version then raise exception 'builder_conflict'; end if;
  if p_approve then
    update madzone.games set published = true where id = item.game_id and registration_closes_at > clock_timestamp();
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
create function public.review_game_draft(draft uuid, review_version integer, approve boolean, note text default null) returns text
language sql set search_path = '' as $$ select madzone.review_game_draft(draft,review_version,approve,note); $$;

create function madzone.game_review_queue(p_city text, p_search text, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_platform_owner(false);
  return coalesce((select jsonb_agg(to_jsonb(row)) from (
    select d.id, d.payload ->> 'title' as name, c.name as city, p.nickname, d.updated_at as "createdAt", d.version as "reviewVersion"
    from madzone.game_drafts d join madzone.cities c on c.slug = d.city_slug
    join public.profiles p on p.id = d.author_id where d.review_state = 'pending'
      and (p_city is null or d.city_slug = p_city)
      and position(lower(left(coalesce(btrim(p_search),''),120)) in lower(d.payload ->> 'title')) > 0
    order by d.updated_at, d.id limit 31 offset greatest(0, least(p_offset,100000))
  ) row), '[]'::jsonb);
end;
$$;
create function public.game_review_queue(city text default null, search text default null, page_offset integer default 0)
returns jsonb language sql stable set search_path = '' as $$ select madzone.game_review_queue(city,search,page_offset); $$;

revoke all on function madzone.consume_game_allowance(), madzone.is_platform_owner(),
  madzone.submit_game_review(uuid,integer), madzone.grant_one_game(text,text,uuid),
  madzone.review_game_draft(uuid,integer,boolean,text), public.review_game_draft(uuid,integer,boolean,text),
  madzone.game_review_queue(text,text,integer), public.game_review_queue(text,text,integer)
  from public, anon, authenticated;
grant execute on function madzone.submit_game_review(uuid,integer), madzone.grant_one_game(text,text,uuid),
  madzone.review_game_draft(uuid,integer,boolean,text), public.review_game_draft(uuid,integer,boolean,text),
  madzone.game_review_queue(text,text,integer), public.game_review_queue(text,text,integer) to authenticated;
