insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('game-stage-media', 'game-stage-media', false, 47185920,
  array['image/jpeg','image/png','image/webp','image/avif','audio/mpeg','audio/mp4','video/mp4','video/webm']);

create table madzone.game_media (
  id uuid primary key,
  draft_id uuid not null references madzone.game_drafts(id) on delete cascade,
  stage_id uuid not null,
  slot text not null check (slot in ('task', 'riddle', 'hint')),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp','image/avif','audio/mpeg','audio/mp4','video/mp4','video/webm')),
  bytes integer not null check (bytes > 0 and bytes <= case split_part(mime, '/', 1)
    when 'image' then 10485760 when 'audio' then 26214400 else 47185920 end),
  created_at timestamptz not null default statement_timestamp(),
  ready boolean not null default false
);
create index game_media_draft_idx on madzone.game_media(draft_id);
alter table madzone.game_media enable row level security;
revoke all on madzone.game_media from public, anon, authenticated;

create table madzone.stage_media (
  game_id uuid not null,
  position smallint not null,
  slot text not null,
  medium uuid not null references madzone.game_media(id),
  primary key (game_id, position, slot),
  foreign key (game_id, position) references madzone.game_stages(game_id, position) on delete cascade
);
create index stage_media_medium_idx on madzone.stage_media(medium);
alter table madzone.stage_media enable row level security;
revoke all on madzone.stage_media from public, anon, authenticated;

create function public.game_media_reserve(draft uuid, medium uuid, stage uuid, slot text, mime text, bytes integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(draft);
  asset madzone.game_media;
begin
  if item.game_id is not null then raise exception 'builder_locked'; end if;
  select * into asset from madzone.game_media m where m.id = medium;
  if not found then
    insert into madzone.game_media (id, draft_id, stage_id, slot, mime, bytes)
    values (medium, item.id, stage, slot, mime, bytes) returning * into asset;
  end if;
  if (asset.draft_id, asset.stage_id, asset.slot, asset.mime, asset.bytes)
    is distinct from (item.id, stage, slot, mime, bytes) then
    raise exception 'builder_forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object('id', asset.id, 'mime', asset.mime, 'bytes', asset.bytes, 'ready', asset.ready);
end;
$$;

create function public.game_media_author(draft uuid, medium uuid, writing boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'mime', m.mime, 'bytes', m.bytes, 'ready', m.ready,
    'path', m.draft_id::text || '/' || m.id::text)
  from madzone.game_media m
  join madzone.game_drafts d on d.id = m.draft_id
  join madzone.game_author_cities a on a.city_slug = d.city_slug and a.player_id = d.author_id
  where d.id = draft and d.author_id = (select auth.uid()) and m.id = medium
    and (case when writing then d.game_id is null else m.ready end);
$$;

create function public.game_media_verify(medium uuid)
returns boolean language sql security definer set search_path = '' as $$
  with verified as (
    update madzone.game_media m set ready = true
    from storage.objects o
    where m.id = medium and o.bucket_id = 'game-stage-media'
      and o.name = m.draft_id::text || '/' || m.id::text
      and o.metadata ->> 'mimetype' = m.mime
      and o.metadata ->> 'size' = m.bytes::text
    returning 1
  )
  select exists (select 1 from verified);
$$;

create function public.game_media_room(game uuid, stage integer, purpose text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with access as (select madzone.game_room(game) -> 'stage' as current_stage)
  select jsonb_build_object('id', m.id, 'mime', m.mime, 'bytes', m.bytes)
  from access r
  join madzone.stage_media s on s.game_id = game and s.position = stage and s.slot = purpose
  join madzone.game_media m on m.id = s.medium and m.ready
  where (r.current_stage ->> 'position')::integer = stage and case purpose
    when 'riddle' then r.current_stage ->> 'riddle' is not null
    when 'task' then r.current_stage ->> 'riddle' is null
    when 'hint' then r.current_stage ->> 'hint' is not null
    else false end;
$$;

create function public.game_media_stream(game uuid, stage integer, purpose text, medium uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with access as (select public.game_media_room(game, stage, purpose) as asset)
  select a.asset || jsonb_build_object('path', m.draft_id::text || '/' || m.id::text)
  from access a join madzone.game_media m on m.id = medium
  where a.asset ->> 'id' = medium::text;
$$;

create function madzone.validate_draft_media() returns trigger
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
          and m.draft_id = new.id and m.stage_id::text = stage.value ->> 'id'
          and m.slot = slot.name and m.mime = ref.asset ->> 'mime' and m.ready
      )
  ) then raise exception 'builder_invalid_media'; end if;
  return new;
end;
$$;
create trigger validate_draft_media before update of payload on madzone.game_drafts
for each row execute function madzone.validate_draft_media();

-- Reuse the canonical publishing transaction, including its schedule, point,
-- hint delay and code validation. Preserve the author's original draft fields.
alter function madzone.game_builder_publish(uuid, integer) rename to game_builder_publish_base;
revoke all on function madzone.game_builder_publish_base(uuid, integer) from public, anon, authenticated;

create function madzone.game_builder_publish(p_draft uuid, p_expected_version integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
  game uuid;
  stage record;
  slot text;
  stages jsonb := coalesce(nullif(item.payload -> 'stages', 'null'), '[]');
  stage_value jsonb;
  normalized jsonb := '[]'::jsonb;
begin
  if item.game_id is not null then return item.game_id; end if;
  if item.version is distinct from p_expected_version then raise exception 'builder_conflict'; end if;
  for stage in select a.value, a.ordinality from jsonb_array_elements(stages) with ordinality a loop
    stage_value := stage.value;
    foreach slot in array array['task','riddle','hint'] loop
      if stage.value -> 'media' -> slot ->> 'id' is not null
        and nullif(btrim(stage.value ->> slot, E' \t\n\r'), '') is null then
        stage_value := jsonb_set(stage_value, array[slot], to_jsonb('［Вложение］'::text));
      end if;
    end loop;
    normalized := normalized || jsonb_build_array(stage_value);
  end loop;
  if normalized <> stages then
    update madzone.game_drafts set payload = jsonb_set(item.payload, '{stages}', normalized) where id = item.id;
  end if;
  game := madzone.game_builder_publish_base(p_draft, p_expected_version);
  for stage in select a.value, a.ordinality from jsonb_array_elements(stages) with ordinality a loop
    foreach slot in array array['task','riddle','hint'] loop
      if stage.value -> 'media' -> slot ->> 'id' is not null then
        insert into madzone.stage_media (game_id, position, slot, medium)
        values (game, stage.ordinality, slot, (stage.value -> 'media' -> slot ->> 'id')::uuid);
      end if;
    end loop;
  end loop;
  if normalized <> stages then update madzone.game_drafts set payload = item.payload where id = item.id; end if;
  return game;
end;
$$;

create or replace function public.game_builder_publish(draft uuid, expected_version integer) returns uuid
language sql security invoker set search_path = ''
as $$ select madzone.game_builder_publish(draft, expected_version); $$;

revoke execute on function madzone.validate_draft_media(), madzone.game_builder_publish(uuid, integer),
  public.game_media_reserve(uuid, uuid, uuid, text, text, integer), public.game_media_author(uuid, uuid, boolean),
  public.game_media_room(uuid, integer, text), public.game_media_stream(uuid, integer, text, uuid),
  public.game_media_verify(uuid) from public, anon, authenticated;
grant execute on function madzone.game_builder_publish(uuid, integer),
  public.game_media_reserve(uuid, uuid, uuid, text, text, integer), public.game_media_author(uuid, uuid, boolean),
  public.game_media_room(uuid, integer, text), public.game_media_stream(uuid, integer, text, uuid) to authenticated;
grant execute on function public.game_media_verify(uuid) to service_role;
