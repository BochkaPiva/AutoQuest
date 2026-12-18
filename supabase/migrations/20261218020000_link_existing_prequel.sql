-- A main game can request one existing prequel. The only published link
-- remains games.main_game_id, shared with the prequel-first workflow.
alter table madzone.game_drafts add constraint game_drafts_prequel_id_check check (
  payload ->> 'prequelId' is null or (
    coalesce(payload ->> 'gameKind','main') = 'main'
    and payload ->> 'prequelId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  )
);

-- Both submission (including rollback-only checks) and approval run in
-- the authorized review transaction. Never reserve or expose a pending link.
create function madzone.attach_existing_prequel() returns trigger
language plpgsql set search_path = '' as $$
declare
  target uuid := (new.payload ->> 'prequelId')::uuid;
  launch timestamptz;
begin
  select g.starts_at into launch from madzone.games g
    where g.id = new.game_id and g.game_kind = 'main' and g.city_slug = new.city_slug
      and g.moderated_at is null and g.published = (new.review_state = 'approved');
  if launch is null then raise exception 'builder_invalid_prequel'; end if;

  perform 1 from madzone.games p where p.id = target and p.city_slug = new.city_slug
    and p.game_kind = 'prequel' and p.published and p.moderated_at is null
    and p.main_game_id is null and p.starts_at < launch for update;
  if not found then raise exception 'builder_invalid_prequel'; end if;
  if new.review_state = 'approved' then
    update madzone.games set main_game_id = new.game_id where id = target;
  end if;
  return new;
end $$;
revoke all on function madzone.attach_existing_prequel() from public, anon, authenticated;
create trigger attach_existing_prequel after update of review_state on madzone.game_drafts
  for each row when (new.review_state in ('pending','approved') and old.review_state is distinct from new.review_state
    and new.payload ->> 'prequelId' is not null)
  execute function madzone.attach_existing_prequel();

-- Only enrich the authorized draft. Finished prequels are eligible too.
-- For an already published game, use actual links in either direction,
-- including those created after the draft was locked.
alter function madzone.game_builder_workspace(uuid) rename to game_builder_workspace_before_existing_prequel;
revoke all on function madzone.game_builder_workspace_before_existing_prequel(uuid) from public, anon, authenticated;
create function madzone.game_builder_workspace(p_draft uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  snapshot jsonb := madzone.game_builder_workspace_before_existing_prequel(p_draft);
  draft jsonb := snapshot->'draft';
  related jsonb;
begin
  if draft->>'id' is null then return snapshot; end if;
  if draft->>'status' = 'published' then
    select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'startsAt',p.starts_at,'coverPath',p.cover_path)
      order by p.starts_at,p.id) into related
    from madzone.games g join madzone.games p on p.city_slug = g.city_slug
      and (p.main_game_id = g.id or g.main_game_id = p.id)
    where g.id = (draft->>'gameId')::uuid and p.published and p.moderated_at is null;
    return jsonb_set(snapshot,'{draft,publishedLinks}',coalesce(related,'[]'));
  end if;
  select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'startsAt',p.starts_at,'coverPath',p.cover_path)
    order by p.starts_at desc,p.id) into related
  from madzone.games p where p.city_slug = draft->>'city'
    and p.game_kind = 'prequel' and p.published and p.moderated_at is null and p.main_game_id is null;
  return jsonb_set(snapshot,'{draft,prequelGames}',coalesce(related,'[]'));
end $$;
revoke all on function madzone.game_builder_workspace(uuid) from public, anon;
grant execute on function madzone.game_builder_workspace(uuid) to authenticated;
create or replace function public.game_builder_workspace(draft uuid default null) returns jsonb
language sql stable set search_path = '' as $$ select madzone.game_builder_workspace(draft); $$;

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
      'prequel', (select jsonb_build_object('id', g.id, 'title', g.title, 'startsAt', g.starts_at)
        from madzone.games g where g.id = (d.payload ->> 'prequelId')::uuid and g.city_slug = d.city_slug
          and g.published and g.moderated_at is null and g.game_kind = 'prequel' and g.main_game_id is null),
      'payload', d.payload, 'canDecide', madzone.is_city_game_reviewer(d.city_slug))
    from madzone.pending_game_reviews() d where d.id = draft
  );
end;
$$;
