-- Use the existing moderation archive. Entries, finds, media and the audit history
-- stay intact. The game clock and the public feed already require publication.
create or replace function madzone.is_game_operator(p_game uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from madzone.game_operators o join madzone.games g on g.id = o.game_id
    where o.game_id = p_game and o.user_id = (select auth.uid()) and g.moderated_at is null
  );
$$;

-- Read the impact first. A confirmation is valid only for the same draft,
-- version, clock phase, number of registrations and publication state.
create function public.remove_game(target uuid, is_draft boolean, expected jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
  event madzone.games;
  city text;
  administrator boolean;
  factor uuid;
  phase text;
  entries integer := 0;
  details jsonb;
  subject_name text;
begin
  perform madzone.require_player_profile();
  if actor is null or target is null or is_draft is null then raise insufficient_privilege; end if;
  -- Authorize before taking the review, dispatch and registration locks.
  select d.* into item from madzone.game_drafts d
    where (is_draft and d.id = target) or (not is_draft and d.game_id = target);
  if is_draft and item.id is null then raise insufficient_privilege; end if;
  if not is_draft then
    select g.* into event from madzone.games g where g.id = target;
    if not found then raise insufficient_privilege; end if;
  end if;
  city := coalesce(event.city_slug, item.city_slug);
  administrator := exists (select 1 from madzone.platform_admins a
      where a.player_id = actor and madzone.assignment_active(a.expires_at))
    or exists (select 1 from madzone.city_admins a
      where a.player_id = actor and a.city_slug = city and madzone.assignment_active(a.expires_at));
  if administrator then
    if not (madzone.is_platform_owner() or madzone.is_city_game_reviewer(city))
        or madzone.admin_mfa_factor(true) is null then return '{"state":"mfa"}'; end if;
  elsif item.author_id = actor and item.city_slug = city then
    perform madzone.require_builder_city(city,false);
  else
    raise insufficient_privilege;
  end if;

  if item.id is not null then
    select d.* into item from madzone.game_drafts d where d.id = item.id for update;
    if not found or item.city_slug <> city or (not administrator and item.author_id <> actor)
        or (not is_draft and item.game_id is distinct from target) then return '{"state":"stale"}'; end if;
    if item.moderated_at is not null then return '{"state":"removed"}'; end if;
  end if;
  if not is_draft or item.game_id is not null then
    perform 1 from madzone.game_routes r where r.game_id = coalesce(item.game_id,target) for update;
    select g.* into event from madzone.games g where g.id = coalesce(item.game_id,target) for update;
    if not found or event.city_slug <> city then return '{"state":"stale"}'; end if;
    if event.moderated_at is not null then return '{"state":"removed"}'; end if;
    if event.published = is_draft or (is_draft and item.review_state is distinct from 'pending') then
      return '{"state":"stale"}';
    end if;
    select c.phase into phase from madzone.game_clock(event.id,clock_timestamp()) c;
    if phase in ('active','paused') then return '{"state":"running"}'; end if;
    if exists (select 1 from madzone.game_result_snapshots r where r.game_id = event.id)
        or exists (select 1 from madzone.game_result_revisions r where r.game_id = event.id)
      then return '{"state":"official"}'; end if;
    if exists (select 1 from madzone.games child where child.main_game_id = event.id and child.moderated_at is null)
      then return '{"state":"linked"}'; end if;
    select count(*) into entries from madzone.game_entries e where e.game_id = event.id;
    if not administrator and (entries > 0 or phase in ('expired','stopped') or (event.published and event.ranked)
        or exists (select 1 from madzone.game_run_control c where c.game_id = event.id))
      then return '{"state":"admin_only"}'; end if;
  end if;
  subject_name := coalesce(event.title,nullif(item.payload->>'title',''),'Игра без названия');
  details := jsonb_build_object('target',target,'isDraft',is_draft,'actor',actor,'admin',administrator,'version',item.version,
    'game',event.id,'title',subject_name,'entries',entries,'phase',phase,'review',item.review_state,
    'ranked',event.ranked,'parent',event.main_game_id,'startsAt',event.starts_at);
  if expected is null then return jsonb_build_object('state','confirm','details',details); end if;
  if expected is distinct from details then return '{"state":"stale"}'; end if;

  -- A role may have expired or been revoked while waiting on review or
  -- registration. Serialize the final permission check with reassignment.
  if administrator then
    factor := madzone.admin_mfa_factor(true);
    if factor is null then return '{"state":"mfa"}'; end if;
    perform 1 from madzone.platform_admins a where a.player_id = actor and a.factor_id = factor
      and (a.expires_at is null or a.expires_at > clock_timestamp()) for share;
    if not found then
      perform 1 from madzone.city_admins a where a.player_id = actor and a.city_slug = city and a.factor_id = factor
        and (a.expires_at is null or a.expires_at > clock_timestamp()) for share;
      if not found then raise insufficient_privilege; end if;
    end if;
  else
    perform 1 from madzone.game_author_cities a where a.player_id = actor and a.city_slug = city
      and (a.expires_at is null or a.expires_at > clock_timestamp()) for update;
    if not found then raise insufficient_privilege; end if;
  end if;

  if event.id is not null then
    update madzone.games set published = false, moderated_at = statement_timestamp() where id = event.id;
  end if;
  if item.id is not null then
    -- apply_game_review_quota releases a pending reservation, never a charged place.
    update madzone.game_drafts set moderated_at = statement_timestamp(), version = version + 1
      where id = item.id;
  end if;
  insert into madzone.platform_moderation_log(request_id,actor_id,subject_id,subject,action,reason)
    values (gen_random_uuid(),actor,target,subject_name,case when is_draft then 'archive_draft' else 'archive_game' end,
      case when administrator then 'Удалено администратором' else 'Удалено автором' end);
  return '{"state":"removed"}';
end;
$$;
revoke all on function public.remove_game(uuid,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.remove_game(uuid,boolean,jsonb) to authenticated;
