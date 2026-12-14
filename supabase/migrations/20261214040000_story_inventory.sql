-- Story scripts are private. A team sees only earned items through game_room.
create table madzone.story_items (
  game_id uuid not null,
  stage_position smallint not null,
  id uuid not null,
  kind text not null,
  source text not null,
  title text not null,
  body text not null,
  reaction text,
  medium uuid references madzone.game_media(id) on delete set null,
  reveal text,
  secret text,
  requires uuid[],
  primary key (game_id,id),
  unique (game_id,secret),
  foreign key (game_id,stage_position) references madzone.game_stages(game_id,position) on delete cascade
);

create table madzone.story_finds (
  game_id uuid not null,
  team_id uuid not null,
  item_id uuid not null,
  found_at timestamptz not null default clock_timestamp(),
  found_by uuid references public.profiles(id) on delete set null,
  used_at timestamptz,
  used_by uuid references public.profiles(id) on delete set null,
  primary key (game_id,team_id,item_id),
  foreign key (game_id,team_id) references madzone.game_entries(game_id,team_id) on delete cascade,
  foreign key (game_id,item_id) references madzone.story_items(game_id,id) on delete cascade
);
alter table madzone.story_items enable row level security;
alter table madzone.story_finds enable row level security;
revoke all on madzone.story_items,madzone.story_finds from public,anon,authenticated;

-- Validate the whole graph on submission and again on approval. Do not copy
-- arbitrary draft JSON into a room, even for an item the crew already owns.
create function madzone.compile_story_items() returns trigger
language plpgsql set search_path='' as $$
declare
  station record;
  part jsonb;
  key_id uuid;
  keys text[] := '{}';
  code_value text;
  pending jsonb := '{}';
  node record;
  deps uuid[];
  before_count integer;
  total integer := 0;
begin
  for station in select s.ordinality as pos,s.value as stage
    from jsonb_array_elements(new.payload->'stages') with ordinality s where s.value ? 'story'
  loop
    if jsonb_typeof(station.stage->'story') is distinct from 'array' then raise exception 'invalid_story'; end if;
    for part in select value from jsonb_array_elements(station.stage->'story') loop
      total := total+1;
      key_id := (part->>'id')::uuid;
      if total>64 or station.stage->>'clockGate' is not null or key_id is null or pending ? key_id::text
        or not madzone.channel_text(part->'title',80) or not madzone.channel_text(part->'text',1200)
        or (part ? 'reaction' and (jsonb_typeof(part->'reaction')<>'string' or length(part->>'reaction')>240))
        or (part ? 'reveal' and (jsonb_typeof(part->'reveal')<>'string' or length(part->>'reveal')>1200))
        or coalesce(part->>'kind','') not in ('clue','key','fragment','tool','token','souvenir')
        or coalesce(part->>'source','') not in ('secret','channel','set')
        or (part->>'source'='channel' and not station.stage ? 'channel')
      then raise exception 'invalid_story'; end if;
      if part ? 'media' and not exists (
        select 1 from madzone.game_media m where m.draft_id=new.id and m.ready and m.slot='channel'
          and m.id::text=part#>>'{media,id}' and m.mime=part#>>'{media,mime}' and m.bytes::text=part#>>'{media,bytes}'
      ) then raise exception 'builder_invalid_media'; end if;

      code_value := null;
      deps := null;
      if part->>'source'='secret' then
        code_value := upper(btrim(part->>'code'));
        if jsonb_typeof(part->'code') is distinct from 'string' or code_value !~ '^[A-Z0-9]{5}$'
          or code_value=any(keys) or exists (
            select 1 from madzone.game_codes c where c.game_id=new.game_id and c.code=code_value)
          or exists (select 1 from madzone.game_stage_clock_gates g where g.game_id=new.game_id and upper(btrim(g.answer))=code_value)
        then raise exception 'invalid_story'; end if;
        keys := array_append(keys,code_value);
      elsif part->>'source'='set' then
        if jsonb_typeof(part->'requires') is distinct from 'array'
          or jsonb_array_length(part->'requires') not between 2 and 64
        then raise exception 'invalid_story'; end if;
        select array_agg(distinct d::uuid) into deps from jsonb_array_elements_text(part->'requires') d;
        if cardinality(deps)<>jsonb_array_length(part->'requires') or array_position(deps,null) is not null
        then raise exception 'invalid_story'; end if;
      end if;
      pending := pending || jsonb_build_object(key_id,jsonb_build_object('pos',station.pos,'deps',coalesce(deps,'{}')));
      if new.review_state='approved' then
        insert into madzone.story_items(game_id,stage_position,id,kind,source,title,body,reaction,medium,reveal,secret,requires)
          values(new.game_id,station.pos,key_id,part->>'kind',part->>'source',part->>'title',part->>'text',
            case when madzone.channel_text(part->'reaction',240) then part->>'reaction' end,(part#>>'{media,id}')::uuid,case when madzone.channel_text(part->'reveal',1200) then part->>'reveal' end,code_value,deps);
      end if;
    end loop;
  end loop;
  if exists (select 1 from jsonb_each(pending) n, jsonb_array_elements_text(n.value->'deps') d
    where not pending ? d or (pending->d->>'pos')::int > (n.value->>'pos')::int)
  then raise exception 'invalid_story'; end if;
  -- Acyclic graphs always have a removable leaf, regardless of editor ordering.
  while pending<>'{}'::jsonb loop
    before_count := total;
    for node in select * from jsonb_each(pending) loop
      if not exists (select 1 from jsonb_array_elements_text(node.value->'deps') d where pending ? d) then
        pending := pending-node.key;
        total := total-1;
      end if;
    end loop;
    if before_count=total then raise exception 'invalid_story'; end if;
  end loop;
  return new;
exception when invalid_text_representation then raise exception 'invalid_story';
end $$;
revoke all on function madzone.compile_story_items() from public,anon,authenticated;
create trigger compile_story_items after update of review_state on madzone.game_drafts
  for each row when (new.review_state in ('pending','approved') and old.review_state is distinct from new.review_state)
  execute function madzone.compile_story_items();

-- All writers already hold the same crew's progress lock. A set is eligible
-- on its own open station only. Consumed tokens still count as discoveries.
create function madzone.collect_story_sets(run_id uuid, crew uuid, pos integer) returns void
language plpgsql set search_path='' as $$
begin
  if not exists (select 1 from madzone.story_items i where i.game_id=run_id and i.stage_position=pos and i.source='set')
    or exists (select 1 from madzone.game_removed_stages x where x.game_id=run_id and x.stage_position=pos)
    or exists (select 1 from madzone.game_stage_points p where p.game_id=run_id and p.stage_position=pos
      and p.riddle is not null and not exists (select 1 from madzone.room_riddle_solves s
        where s.game_id=run_id and s.team_id=crew and s.stage_position=pos))
  then return; end if;
  loop
    insert into madzone.story_finds(game_id,team_id,item_id)
      select run_id,crew,i.id from madzone.story_items i
      where i.game_id=run_id and i.stage_position=pos and i.source='set'
        and not exists (select 1 from unnest(i.requires) d where not exists (
          select 1 from madzone.story_finds f where f.game_id=run_id and f.team_id=crew and f.item_id=d))
      on conflict do nothing;
    exit when not found;
  end loop;
end $$;
revoke all on function madzone.collect_story_sets(uuid,uuid,integer) from public,anon,authenticated;

create function madzone.story_on_open() returns trigger language plpgsql set search_path='' as $$
begin
  perform madzone.collect_story_sets(new.game_id,new.team_id,new.stage_position);
  return new;
end $$;
revoke all on function madzone.story_on_open() from public,anon,authenticated;
create trigger story_on_stage after update of stage_position on madzone.room_progress
  for each row when (new.stage_position<>old.stage_position and new.finished_at is null)
  execute function madzone.story_on_open();
create trigger story_on_riddle after insert on madzone.room_riddle_solves
  for each row execute function madzone.story_on_open();

create function madzone.story_on_channel() returns trigger language plpgsql set search_path='' as $$
begin
  insert into madzone.story_finds(game_id,team_id,item_id,found_by)
    select new.game_id,new.team_id,i.id,auth.uid() from madzone.story_items i
    where i.game_id=new.game_id and i.stage_position=new.position and i.source='channel'
    on conflict do nothing;
  if found then
    perform madzone.collect_story_sets(new.game_id,new.team_id,new.position);
    update madzone.room_progress p set revision=p.revision+1
      where p.game_id=new.game_id and p.team_id=new.team_id;
  end if;
  return new;
end $$;
revoke all on function madzone.story_on_channel() from public,anon,authenticated;
create trigger story_on_channel after update of solved_at on madzone.channel_teams
  for each row when (old.solved_at is null and new.solved_at is not null)
  execute function madzone.story_on_channel();

-- Leave disqualification, attempt throttling, late bonuses, station locks,
-- riddles and scoring in the existing code path. Fail if that path changed.
do $$
declare
  body text := pg_get_functiondef('madzone.submit_game_room_code_before_incidents(uuid,integer,text)'::regprocedure);
  replay text := '-- Recognize a late replay';
  incorrect text := 'if found_code.stage_position is null then';
begin
  if strpos(body,replay)=0 or strpos(body,incorrect)=0 then raise exception 'missing code hook'; end if;
  body := replace(body,replay,$hook$if exists (
    select 1 from madzone.story_items i join madzone.story_finds f on f.game_id=i.game_id and f.item_id=i.id
    where i.game_id=p_game and f.team_id=actor_team and i.secret=normalized
  ) then return 'duplicate'; end if;

  $hook$ || replay);
  execute replace(body,incorrect,incorrect || $hook$
    if progress.finished_at is null then
      insert into madzone.story_finds(game_id,team_id,item_id,found_by,found_at)
        select p_game,actor_team,i.id,actor,checked_at from madzone.story_items i
        join madzone.games g on g.id=i.game_id and g.moderated_at is null
        join madzone.game_entries e on e.game_id=g.id and e.team_id=actor_team and e.locked_at is not null
        where i.game_id=p_game and i.secret=normalized and i.stage_position=p_stage
          and not exists (select 1 from madzone.game_removed_stages x where x.game_id=p_game and x.stage_position=p_stage)
        on conflict do nothing;
      if found then
        perform madzone.collect_story_sets(p_game,actor_team,p_stage);
        update madzone.room_progress p set revision=p.revision+1 where p.game_id=p_game and p.team_id=actor_team;
        return 'secret';
      end if;
    end if;$hook$);
end $$;

create or replace function public.submit_game_room_code(game uuid, stage integer, code text)
returns jsonb language plpgsql set search_path='' as $$
declare verdict text;
begin
  perform madzone.require_player_profile();
  verdict := madzone.submit_game_room_code(game,stage,code);
  return jsonb_build_object('result',verdict,'room',
    case when verdict in ('accepted','bonus','secret','duplicate','stage_changed','ended','paused','riddle_required','disqualified')
      then madzone.game_room(game) end);
end $$;

alter function madzone.game_room(uuid) rename to game_room_before_inventory;
revoke all on function madzone.game_room_before_inventory(uuid) from public,anon,authenticated;
create function madzone.game_room(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  room jsonb := madzone.game_room_before_inventory(p_game);
  items jsonb;
begin
  if room is null or room->>'phase' in ('waiting','disqualified') then return room; end if;
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',i.id,'stage',i.stage_position,'title',i.title,'text',i.body,'kind',i.kind,'source',i.source,
    'reaction',i.reaction,'requires',i.requires,'finder',p.nickname,'foundAt',f.found_at,
    'media',case when m.id is not null then jsonb_build_object('id',m.id,'mime',m.mime,'bytes',m.bytes) end,
    'used',f.used_at is not null,'usable',i.reveal is not null and f.used_at is null,
    'reveal',case when f.used_at is not null then i.reveal end
  )) order by f.found_at,i.id) into items
    from madzone.game_starters s
    join madzone.game_entries e on e.game_id=s.game_id and e.team_id=s.team_id and e.locked_at is not null
    join madzone.games g on g.id=s.game_id and g.moderated_at is null
    join madzone.story_finds f on f.game_id=s.game_id and f.team_id=s.team_id
    join madzone.story_items i on i.game_id=f.game_id and i.id=f.item_id
    left join public.profiles p on p.id=f.found_by
    left join madzone.game_media m on m.id=i.medium and m.ready and m.slot='channel'
    where s.game_id=p_game and s.player_id=auth.uid();
  if items is null then return room; end if;
  return room || jsonb_build_object('inventory',items);
end $$;
revoke all on function madzone.game_room(uuid) from public,anon;
grant execute on function madzone.game_room(uuid) to authenticated;

create function public.use_story_item(game uuid,item uuid,stage integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  crew uuid;
  room jsonb;
  verdict text := 'closed';
begin
  perform madzone.require_player_profile();
  select s.team_id into crew from madzone.game_starters s where s.game_id=game and s.player_id=auth.uid();
  if crew is null then raise insufficient_privilege; end if;
  perform 1 from madzone.game_routes r where r.game_id=game for share;
  perform 1 from madzone.room_progress p where p.game_id=game and p.team_id=crew
    and p.stage_position=stage and p.finished_at is null for update;
  if not found then return jsonb_build_object('result','closed','room',madzone.game_room(game)); end if;
  room := madzone.game_room(game);
  if room->>'phase'='active' and room#>>'{stage,position}'=stage::text
    and exists (select 1 from madzone.game_clock(game,clock_timestamp()) c where c.phase='active')
    and exists (select 1 from jsonb_array_elements(room->'inventory') i
      where i->>'id'=item::text and (i->>'usable'='true' or i->>'used'='true'))
  then
    update madzone.story_finds f set used_by=auth.uid(),used_at=clock_timestamp()
      where f.game_id=game and f.team_id=crew and f.item_id=item and f.used_at is null;
    if found then
      verdict := 'ok';
      update madzone.room_progress p set revision=p.revision+1 where p.game_id=game and p.team_id=crew;
      room := madzone.game_room(game);
    else verdict := 'used';
    end if;
  end if;
  return jsonb_build_object('result',verdict,'room',room);
end $$;
revoke all on function public.use_story_item(uuid,uuid,integer) from public,anon;
grant execute on function public.use_story_item(uuid,uuid,integer) to authenticated;

create or replace function public.game_media_stream(game uuid, stage integer, purpose text, medium uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  room jsonb;
  asset jsonb;
begin
  if purpose='story' then
    room := public.game_room(game);
    select r->'media' into asset from jsonb_array_elements(room->'inventory') r
      where r#>>'{media,id}'=medium::text and r->>'stage'=stage::text limit 1;
  elsif purpose='channel' then
    room := public.game_room(game);
    if room#>>'{stage,position}' is distinct from stage::text then return null; end if;
    select r->'media' into asset from jsonb_array_elements(room#>'{channel,roles}') r
      where r#>>'{media,id}'=medium::text and r->>'mine'='true' limit 1;
  else
    asset := public.game_media_room(game,stage,purpose);
  end if;
  return (select asset || jsonb_build_object('path',m.draft_id::text||'/'||m.id::text)
    from madzone.game_media m where m.id=medium and m.ready and asset->>'id'=medium::text
      and (purpose not in ('story','channel') or m.slot='channel'));
end $$;

do $$
declare
  body text := pg_get_functiondef('public.telegram_mini_room(bigint,uuid,uuid,text,jsonb)'::regprocedure);
  anchor text := 'when ''game_room'' then result := public.game_room(p_game);';
begin
  if strpos(body,anchor)=0 then raise exception 'missing mini room hook'; end if;
  execute replace(body,anchor,anchor || $hook$
    when 'use_story_item' then result := public.use_story_item(p_game,(p_args->>'item')::uuid,stage);$hook$);
end $$;
