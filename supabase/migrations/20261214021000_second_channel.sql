-- Story documents are private. Only the server projects a player's own part.
create table madzone.second_channels (
  game_id uuid not null,
  position integer not null,
  script jsonb not null,
  primary key (game_id, position),
  foreign key (game_id, position) references madzone.game_stages(game_id, position) on delete cascade
);
create table madzone.channel_teams (
  game_id uuid not null,
  position integer not null,
  team_id uuid not null references madzone.teams on delete cascade,
  first_player uuid references public.profiles on delete set null,
  second_player uuid references public.profiles on delete set null,
  version integer not null default 0,
  attempted_at timestamptz,
  solved_at timestamptz,
  primary key (game_id, position, team_id),
  foreign key (game_id, position) references madzone.second_channels on delete cascade,
  check (first_player <> second_player)
);
alter table madzone.second_channels enable row level security;
alter table madzone.channel_teams enable row level security;
revoke all on madzone.second_channels, madzone.channel_teams from public, anon, authenticated;

create function madzone.compile_second_channels() returns trigger
language plpgsql set search_path = '' as $$
declare
  item record;
  field text;
begin
  for item in select s.ordinality as pos, s.value->'channel' as script, s.value->>'clockGate' as gate
    from jsonb_array_elements(new.payload->'stages') with ordinality s where s.value ? 'channel'
  loop
    if item.gate is not null or jsonb_typeof(item.script) <> 'object' then raise exception 'invalid_channel'; end if;
    foreach field in array array['intro','first','second','answer','ending'] loop
      if jsonb_typeof(item.script->field) is distinct from 'string' or
        (item.script->>field) !~ '[^[:space:]]' or
        length(item.script->>field) > (case when field='answer' then 80 else 1200 end)
      then raise exception 'invalid_channel'; end if;
    end loop;
    if new.review_state='approved' then
      insert into madzone.second_channels values(new.game_id,item.pos,item.script);
    end if;
  end loop;
  return new;
end $$;
revoke all on function madzone.compile_second_channels() from public,anon,authenticated;
create trigger compile_second_channels after update of review_state on madzone.game_drafts
  for each row when (new.review_state in ('pending','approved') and old.review_state is distinct from new.review_state)
  execute function madzone.compile_second_channels();

alter function madzone.game_room(uuid) rename to game_room_before_channel;
revoke all on function madzone.game_room_before_channel(uuid) from public,anon,authenticated;
create function madzone.game_room(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  room jsonb := madzone.game_room_before_channel(p_game);
  actor uuid := auth.uid();
  script jsonb;
  crew uuid;
  seats madzone.channel_teams;
  pos integer;
  slot integer;
  solo boolean;
begin
  if room is null or room->>'phase' <> 'active' or room#>>'{stage,riddle}' is not null
    or room#>>'{stage,position}' is null then return room; end if;
  pos := (room#>>'{stage,position}')::integer;
  select c.script into script from madzone.second_channels c where c.game_id=p_game and c.position=pos;
  if not found then return room; end if;
  select s.team_id into crew from madzone.game_starters s where s.game_id=p_game and s.player_id=actor;
  if crew is null then return room; end if;
  select * into seats from madzone.channel_teams t where t.game_id=p_game and t.position=pos and t.team_id=crew;
  solo := not exists(select 1 from madzone.game_starters s where s.game_id=p_game and s.team_id=crew and s.player_id<>actor);
  slot := case when seats.first_player=actor then 1 when seats.second_player=actor then 2 else 0 end;
  return room || jsonb_build_object('channel', jsonb_strip_nulls(jsonb_build_object(
    'intro', script->>'intro', 'version',coalesce(seats.version,0), 'slot',slot, 'solo',solo,
    'firstTaken',seats.first_player is not null, 'secondTaken',seats.second_player is not null,
    'first',case when slot=1 or (solo and slot=2) then script->>'first' end,
    'second',case when slot=2 or (solo and slot=1) then script->>'second' end,
    'ending',case when seats.solved_at is not null then script->>'ending' end
  )));
end $$;
revoke all on function madzone.game_room(uuid) from public,anon;
grant execute on function madzone.game_room(uuid) to authenticated;

create function public.game_second_channel(game uuid, stage integer, operation text, version integer, answer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  crew uuid;
  snapshot jsonb;
  channel jsonb;
  expected text;
  verdict text := 'ok';
  last_try timestamptz;
begin
  perform madzone.require_player_profile();
  select s.team_id into crew from madzone.game_starters s where s.game_id=game and s.player_id=actor;
  if crew is null then raise insufficient_privilege; end if;
  if operation is null or operation not in ('first','second','leave','answer') or length(answer)>80
    then return '{"result":"invalid"}'; end if;
  -- Same lock order as code entry. A team has one row per optional episode.
  perform 1 from madzone.game_routes r where r.game_id=game for share;
  perform 1 from madzone.room_progress p where p.game_id=game and p.team_id=crew for update;
  if not exists (select 1 from madzone.second_channels c where c.game_id=game and c.position=stage)
    then return '{"result":"closed"}'; end if;
  snapshot := madzone.game_room(game);
  if snapshot->'channel' is null or snapshot#>>'{stage,position}' is distinct from stage::text
    then return '{"result":"closed"}'; end if;
  insert into madzone.channel_teams(game_id,position,team_id) values(game,stage,crew) on conflict do nothing;
  select t.attempted_at into last_try from madzone.channel_teams t
    where t.game_id=game and t.position=stage and t.team_id=crew for update;
  channel := madzone.game_room(game)->'channel';
  if channel is null or channel ? 'ending' or (channel->>'version')::integer is distinct from version then
    verdict := 'changed';
  elsif operation in ('first','second') and channel->>'slot'='0' and channel->>(operation||'Taken')='false' then
    update madzone.channel_teams t set first_player=case when operation='first' then actor else t.first_player end,
      second_player=case when operation='second' then actor else t.second_player end, version=t.version+1
      where t.game_id=game and t.position=stage and t.team_id=crew;
  elsif operation='leave' and channel->>'slot'<>'0' then
    update madzone.channel_teams t set first_player=nullif(t.first_player,actor),second_player=nullif(t.second_player,actor),
      version=t.version+1 where t.game_id=game and t.position=stage and t.team_id=crew;
  elsif operation='answer' and channel->>'slot'<>'0' and (channel->>'solo'='true' or
    (channel->>'firstTaken'='true' and channel->>'secondTaken'='true')) then
    if last_try > clock_timestamp()-interval '2 seconds' then return '{"result":"slow"}'; end if;
    select c.script->>'answer' into expected from madzone.second_channels c where c.game_id=game and c.position=stage;
    if lower(regexp_replace(answer,'[[:space:]]+','','g')) is distinct from
       lower(regexp_replace(expected,'[[:space:]]+','','g')) then verdict := 'wrong'; end if;
    update madzone.channel_teams t set attempted_at=clock_timestamp(),
      solved_at=case when verdict='ok' then clock_timestamp() end, version=t.version+1
      where t.game_id=game and t.position=stage and t.team_id=crew;
  else verdict := 'changed';
  end if;
  return jsonb_build_object('result',verdict,'room',madzone.game_room(game));
end $$;
revoke all on function public.game_second_channel(uuid,integer,text,integer,text) from public,anon;
grant execute on function public.game_second_channel(uuid,integer,text,integer,text) to authenticated;

-- Keep the existing Telegram session and roster checks around the new action.
do $$
declare
  body text := pg_get_functiondef('public.telegram_mini_room(bigint,uuid,uuid,text,jsonb)'::regprocedure);
  anchor text := 'when ''game_room'' then result := public.game_room(p_game);';
begin
  if strpos(body,anchor)=0 then raise exception 'missing_mini_room'; end if;
  execute replace(body,anchor,anchor || $new$
    when 'game_second_channel' then result := public.game_second_channel(p_game,stage,
      p_args->>'operation',(p_args->>'version')::integer,p_args->>'answer');$new$);
end $$;
