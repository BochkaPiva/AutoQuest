create function madzone.is_city_game_reviewer(p_city text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from madzone.city_admins a
    where a.city_slug = p_city and a.player_id = (select auth.uid())
      and a.factor_id = madzone.admin_mfa_factor(false)
  );
$$;
revoke all on function madzone.is_city_game_reviewer(text) from public, anon, authenticated;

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
      'draft', (select summary || jsonb_build_object('payload',payload,'reviewer',reviewer,
        'canDecide', reviewer and madzone.is_city_game_reviewer(city_slug)) from summaries where id = p_draft)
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
    and (case when writing then d.game_id is null else m.ready end);
$$;

create or replace function madzone.review_game_draft(p_draft uuid, p_version integer, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
  factor uuid := madzone.admin_mfa_factor(false);
  note text := nullif(btrim(p_note),'');
  decision text := case when p_approve then 'approved' else 'changes_requested' end;
begin
  perform madzone.require_player_profile();
  if p_approve is null or p_version is null then raise exception 'invalid_decision'; end if;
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
  if item.review_state = decision and item.version = p_version + (case when p_approve then 0 else 1 end) then return 'ok'; end if;
  if item.review_state is distinct from 'pending' then raise exception 'decision_already_made'; end if;
  if item.version <> p_version then raise exception 'builder_conflict'; end if;
  if p_approve then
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

create function public.city_game_review(city text, item uuid default null, reviewed boolean default false, page_offset integer default 0)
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
      where d.city_slug = city and d.moderated_at is null and d.review_state in ('pending','changes_requested','approved')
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
        where d.id = item and l.action in ('game_approved','game_changes_requested')),'[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.city_game_review(text,uuid,boolean,integer) from public, anon, authenticated;
grant execute on function public.city_game_review(text,uuid,boolean,integer) to authenticated;
