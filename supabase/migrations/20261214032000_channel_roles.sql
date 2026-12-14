-- Keep two-operator scripts and occupied seats from the first release.
alter table madzone.channel_teams add column owners jsonb not null default '{}',
  add column role_attempts jsonb not null default '{}', add column solved_roles jsonb not null default '{}';
update madzone.channel_teams set owners = jsonb_strip_nulls(jsonb_build_object('1',first_player,'2',second_player));

update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'application/pdf')
  where id='game-stage-media' and not ('application/pdf'=any(allowed_mime_types));
alter table madzone.game_media drop constraint game_media_slot_check, drop constraint game_media_mime_check,
  add constraint game_media_slot_check check (slot in ('task','riddle','hint','channel') or (slot='intro' and stage_id=draft_id)),
  add constraint game_media_mime_check check (mime in ('image/jpeg','image/png','image/webp','image/avif',
    'audio/mpeg','audio/mp4','video/mp4','video/webm') or (slot='channel' and mime='application/pdf' and bytes<=10485760));

create function madzone.channel_script(data jsonb) returns jsonb
language sql immutable strict set search_path='' as $$
  select case when data ? 'roles' then data else data || jsonb_build_object(
    'mode','shared','required',false,'roles',jsonb_build_array(
      jsonb_build_object('title','Оператор 1','text',data->'first'),
      jsonb_build_object('title','Оператор 2','text',data->'second'))) end
$$;
revoke all on function madzone.channel_script(jsonb) from public,anon,authenticated;
update madzone.second_channels set script=madzone.channel_script(script);

create function madzone.channel_text(value jsonb, max_len integer) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(value)='string' and (value#>>'{}') ~ '[^[:space:]]'
    and length(value#>>'{}') <= max_len,false)
$$;
revoke all on function madzone.channel_text(jsonb,integer) from public,anon,authenticated;

create or replace function madzone.compile_second_channels() returns trigger
language plpgsql set search_path='' as $$
declare
  item record;
  part jsonb;
  cfg jsonb;
begin
  for item in select s.ordinality as pos,s.value as stage
    from jsonb_array_elements(new.payload->'stages') with ordinality s where s.value ? 'channel'
  loop
    cfg := madzone.channel_script(item.stage->'channel');
    if item.stage->>'clockGate' is not null or jsonb_typeof(cfg)<>'object'
      or not madzone.channel_text(cfg->'intro',1200) or not madzone.channel_text(cfg->'ending',1200)
      or jsonb_typeof(cfg->'required') is distinct from 'boolean'
      or coalesce(cfg->>'mode','') not in ('shared','individual')
      or (cfg->>'mode'='shared' and not madzone.channel_text(cfg->'answer',80))
      or jsonb_typeof(cfg->'roles') is distinct from 'array' or jsonb_array_length(cfg->'roles') not between 1 and 20
    then raise exception 'invalid_channel'; end if;
    for part in select value from jsonb_array_elements(cfg->'roles') loop
      if not madzone.channel_text(part->'title',60)
        or not madzone.channel_text(part->'text',1200)
        or (cfg->>'mode'='individual' and not madzone.channel_text(part->'answer',80))
      then raise exception 'invalid_channel'; end if;
      if part->'media' is not null and not exists (
        select 1 from madzone.game_media m where m.draft_id=new.id and m.ready and m.slot='channel'
          and m.id::text=part#>>'{media,id}' and m.mime=part#>>'{media,mime}' and m.bytes::text=part#>>'{media,bytes}'
      ) then raise exception 'builder_invalid_media'; end if;
    end loop;
    if new.review_state='approved' then
      insert into madzone.second_channels values(new.game_id,item.pos,cfg);
      -- Even a legacy auto-advance stage must wait for an explicit completion.
      if cfg->>'required'='true' then
        insert into madzone.game_stage_completion(game_id,stage_position,threshold,skip_limit,skip_penalty_seconds)
          select new.game_id,item.pos,count(*),0,0 from madzone.game_codes c
          where c.game_id=new.game_id and c.stage_position=item.pos and not c.is_bonus
          on conflict (game_id,stage_position) do nothing;
      end if;
    end if;
  end loop;
  return new;
end $$;

-- Enough room for every starter to take one role. Small crews can double up.
create function madzone.channel_can_join(owners jsonb, actor text, places integer, players integer)
returns boolean language sql immutable set search_path='' as $$
  select count(*) filter(where value=actor)=0 or
    (count(*) filter(where value=actor)<ceil(places::numeric/players)
     and count(*)-count(distinct value)<places-players)
  from jsonb_each_text(owners)
$$;
revoke all on function madzone.channel_can_join(jsonb,text,integer,integer) from public,anon,authenticated;

create or replace function madzone.game_room(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  room jsonb := madzone.game_room_before_channel(p_game);
  actor text := auth.uid()::text;
  cfg jsonb;
  crew uuid;
  seats madzone.channel_teams;
  pos integer;
  players integer;
  places integer;
  owners jsonb;
  roles jsonb;
  legacy_slot integer;
begin
  if room is null or room->>'phase'<>'active' or room#>>'{stage,riddle}' is not null
    or room#>>'{stage,position}' is null then return room; end if;
  pos := (room#>>'{stage,position}')::integer;
  select madzone.channel_script(c.script) into cfg from madzone.second_channels c where c.game_id=p_game and c.position=pos;
  if not found then return room; end if;
  select s.team_id into crew from madzone.game_starters s where s.game_id=p_game and s.player_id=auth.uid();
  if crew is null then return room; end if;
  select count(*) into players from madzone.game_starters s where s.game_id=p_game and s.team_id=crew;
  select * into seats from madzone.channel_teams t where t.game_id=p_game and t.position=pos and t.team_id=crew;
  owners := coalesce(seats.owners,'{}');
  places := jsonb_array_length(cfg->'roles');
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'title', r.value->>'title','taken', owners ? i::text,'mine', coalesce(owners->>i::text=actor,false),
    'solved',coalesce(seats.solved_roles ? i::text,false),
    'text',case when owners->>i::text=actor then r.value->>'text' end,
    'media',case when owners->>i::text=actor and r.value ? 'media' then jsonb_build_object(
      'id',r.value#>>'{media,id}','bytes',r.value#>'{media,bytes}','mime',r.value#>>'{media,mime}') end
  )) order by i) into roles from jsonb_array_elements(cfg->'roles') with ordinality r(value,i);
  legacy_slot := case when owners->>'1'=actor then 1 when owners->>'2'=actor then 2 else 0 end;
  return room || jsonb_build_object('channel',jsonb_strip_nulls(jsonb_build_object(
    'intro',cfg->>'intro','version',coalesce(seats.version,0),'roles',roles,'required',cfg->'required','mode',cfg->'mode',
    'combine',players<places,'canJoin',madzone.channel_can_join(owners,actor,places,players),
    'ending',case when seats.solved_at is not null then cfg->>'ending' end
  ) || case when cfg ? 'first' then jsonb_build_object(
    'slot',legacy_slot,'solo',players=1,'firstTaken',owners ? '1','secondTaken',owners ? '2',
    'first',case when legacy_slot=1 or (players=1 and legacy_slot=2) then cfg->>'first' end,
    'second',case when legacy_slot=2 or (players=1 and legacy_slot=1) then cfg->>'second' end
  ) else '{}'::jsonb end));
end $$;

create or replace function public.game_media_stream(game uuid, stage integer, purpose text, medium uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  room jsonb;
  asset jsonb;
begin
  if purpose='channel' then
    room := public.game_room(game);
    if room#>>'{stage,position}' is distinct from stage::text then return null; end if;
    select r->'media' into asset from jsonb_array_elements(room#>'{channel,roles}') r
      where r#>>'{media,id}'=medium::text and r->>'mine'='true' limit 1;
  else
    asset := public.game_media_room(game,stage,purpose);
  end if;
  return (select asset || jsonb_build_object('path',m.draft_id::text||'/'||m.id::text)
    from madzone.game_media m where m.id=medium and m.ready and asset->>'id'=medium::text and (purpose<>'channel' or m.slot='channel'));
end $$;

create or replace function public.game_second_channel(game uuid, stage integer, operation text, version integer, answer text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor text := auth.uid()::text;
  crew uuid;
  cfg jsonb;
  room jsonb;
  channel jsonb;
  seats madzone.channel_teams;
  place text := split_part(operation,':',2);
  op text := split_part(operation,':',1);
  expected text;
  verdict text := 'ok';
  done boolean := false;
  individual boolean;
  current_time_at_lock timestamptz;
begin
  perform madzone.require_player_profile();
  select s.team_id into crew from madzone.game_starters s where s.game_id=game and s.player_id=auth.uid();
  if crew is null then raise insufficient_privilege; end if;
  if operation is null or operation !~ '^(first|second|answer|leave|(join|leave|answer):([1-9]|1[0-9]|20))$'
    or length(answer)>80 then return '{"result":"invalid"}'; end if;
  perform 1 from madzone.game_routes r where r.game_id=game for share;
  select madzone.channel_script(c.script) into cfg from madzone.second_channels c where c.game_id=game and c.position=stage;
  if not found then return '{"result":"closed"}'; end if;
  room := madzone.game_room(game);
  if room->'channel' is null or room#>>'{stage,position}' is distinct from stage::text then return '{"result":"closed"}'; end if;

  -- Serialize against the very first code submission too.
  insert into madzone.room_progress(game_id,team_id,stage_position,stage_started_at)
    select game,crew,stage,c.started_at from madzone.game_clock(game,clock_timestamp()) c
    where c.phase='active' on conflict do nothing;
  perform 1 from madzone.room_progress p where p.game_id=game and p.team_id=crew
    and p.stage_position=stage and p.finished_at is null for update;
  if not found then return '{"result":"closed"}'; end if;
  insert into madzone.channel_teams(game_id,position,team_id) values(game,stage,crew) on conflict do nothing;
  select * into seats from madzone.channel_teams t
    where t.game_id=game and t.position=stage and t.team_id=crew for update;
  current_time_at_lock := clock_timestamp();
  room := madzone.game_room(game);
  channel := room->'channel';
  if channel is null or room#>>'{stage,position}' is distinct from stage::text or not exists
    (select 1 from madzone.game_clock(game,current_time_at_lock) c where c.phase='active')
    then return '{"result":"closed"}'; end if;
  if seats.solved_at is not null or seats.version is distinct from version then
    return jsonb_build_object('result','changed','room',room);
  end if;
  if op in ('first','second') then
    place := case op when 'first' then '1' else '2' end;
    op := 'join';
  elsif place='' then
    select key into place from jsonb_each_text(seats.owners) where value=actor limit 1;
  end if;
  if place is null or place::integer>jsonb_array_length(cfg->'roles') then return '{"result":"changed"}'; end if;
  individual := cfg->>'mode'='individual';
  if op='join' and not seats.owners ? place and channel->>'canJoin'='true' then
    seats.owners := seats.owners || jsonb_build_object(place,actor);
    if cfg ? 'first' and operation in ('first','second') and channel->>'solo'='true' then
      seats.owners := jsonb_build_object('1',actor,'2',actor);
    end if;
  elsif seats.owners->>place is distinct from actor then
    return '{"result":"changed"}';
  elsif op='leave' and not seats.solved_roles ? place then
    seats.owners := case when operation='leave' and channel->>'solo'='true' then '{}'::jsonb
      else seats.owners - place end;
  elsif op='answer' and not seats.solved_roles ? place then
    if not individual and exists (select 1 from jsonb_array_elements(channel->'roles') r where r->>'taken'='false')
      then return '{"result":"changed"}'; end if;
    if (case when individual then (seats.role_attempts->>place)::timestamptz else seats.attempted_at end) > current_time_at_lock-interval '2 seconds' then return '{"result":"slow"}'; end if;
    expected := case when individual then cfg->'roles'->(place::integer-1)->>'answer' else cfg->>'answer' end;
    if lower(regexp_replace(answer,'[[:space:]]+','','g')) is distinct from
       lower(regexp_replace(expected,'[[:space:]]+','','g')) then
      verdict := 'wrong';
      seats.attempted_at := current_time_at_lock;
      seats.role_attempts := seats.role_attempts || jsonb_build_object(place,current_time_at_lock);
    else
      seats.solved_roles := seats.solved_roles || jsonb_build_object(place,actor);
      done := not individual or (select count(*) from jsonb_object_keys(seats.solved_roles))=jsonb_array_length(cfg->'roles');
    end if;
  else return '{"result":"changed"}';
  end if;
  update madzone.channel_teams t set owners=seats.owners,role_attempts=seats.role_attempts,solved_roles=seats.solved_roles,
    attempted_at=seats.attempted_at,solved_at=case when done then current_time_at_lock end,
    version=t.version+1 where t.game_id=game and t.position=stage and t.team_id=crew;
  return jsonb_build_object('result',verdict,'room',madzone.game_room(game));
end $$;

-- Count the pending channel as one outstanding requirement for a timed surrender.
alter function madzone.stage_completion_state(uuid,uuid,integer,timestamptz,timestamptz)
  rename to stage_completion_before_channel;
create function madzone.stage_completion_state(p_game uuid,p_team uuid,p_stage integer,p_started_at timestamptz,p_effective_at timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare
  state jsonb := madzone.stage_completion_before_channel(p_game,p_team,p_stage,p_started_at,p_effective_at);
  pending boolean;
  seconds integer;
begin
  if state is null then return null; end if;
  select t.solved_at is null, case when r.charge_surrender_penalty then r.surrender_seconds end
    into pending,seconds from madzone.second_channels c
    join madzone.game_stage_completion r on r.game_id=c.game_id and r.stage_position=c.position
    left join madzone.channel_teams t on t.game_id=c.game_id and t.position=c.position and t.team_id=p_team
    where c.game_id=p_game and c.position=p_stage and c.script->>'required'='true';
  if not found then return state; end if;
  if pending and seconds is not null then
    state := state || jsonb_build_object('surrenderPenaltySeconds',
      greatest((state->>'surrenderPenaltySeconds')::integer,1,round(seconds::numeric/(state->>'threshold')::integer)));
  end if;
  return state || jsonb_build_object('channelPending',pending);
end $$;
revoke all on function madzone.stage_completion_state(uuid,uuid,integer,timestamptz,timestamptz) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION madzone.apply_game_stage_action(p_game uuid, p_stage integer, p_action text, p_request uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  crew uuid;
  clock record;
  progress madzone.room_progress;
  existing madzone.game_stage_actions;
  state jsonb;
  threshold_met boolean;
  next_stage smallint;
  accepted_at timestamptz;
  penalty integer := 0;
begin
  perform madzone.require_player_profile();
  if p_request is null or p_stage is null or p_stage not between 1 and 99
    or p_action is null or p_action not in ('complete', 'skip_code', 'surrender') then return 'format'; end if;
  select s.team_id into crew from madzone.game_starters s
    join madzone.games g on g.id = s.game_id and g.published
    join madzone.game_entries e on e.game_id = s.game_id and e.team_id = s.team_id and e.locked_at is not null
    where s.game_id = p_game and s.player_id = actor;
  if not found then return 'forbidden'; end if;
  perform 1 from madzone.game_routes where game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.started_at is null or clock.phase = 'waiting' then return 'waiting'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    select p_game, crew, min(s.position), clock.started_at from madzone.game_stages s where s.game_id = p_game
    having count(*) > 0 on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p where p.game_id = p_game and p.team_id = crew for update;
  if not found then return 'forbidden'; end if;
  select * into existing from madzone.game_stage_actions a
    where a.game_id = p_game and a.team_id = crew and a.request_id = p_request;
  if found then
    if (existing.actor_id, existing.stage_position, existing.kind) is distinct from (actor, p_stage, p_action)
    then return 'request_conflict'; end if;
    return 'ok';
  end if;
  if madzone.crew_is_disqualified(p_game) then return 'disqualified'; end if;
  accepted_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, accepted_at);
  if progress.finished_at is not null or clock.phase in ('stopped', 'expired') then return 'ended'; end if;
  if clock.phase <> 'active' then return 'paused'; end if;
  if progress.stage_position <> p_stage then return 'stage_changed'; end if;

  state := madzone.stage_completion_state(p_game, crew, p_stage, clock.started_at, clock.effective_at);
  if state is null then return 'unavailable'; end if;
  if not (state->>'isLead')::boolean then return 'lead_required'; end if;
  threshold_met := (state->>'found')::integer + (state->>'skipped')::integer + (state->>'credited')::integer >= (state->>'threshold')::integer;
  if p_action = 'complete' and not threshold_met then return 'threshold_required'; end if;
  if p_action='complete' and state->>'channelPending'='true' then return 'channel_required'; end if;
  if p_action <> 'complete' and threshold_met and not (p_action='surrender' and coalesce(state->>'channelPending','false')='true') then return 'threshold_met'; end if;
  if p_action = 'surrender' and (state->>'surrenderRemaining')::integer is distinct from 0 then return 'timer_required'; end if;
  if p_action = 'skip_code' then
    if (state->>'skipRemaining')::integer <= 0 then return 'skip_limit'; end if;
    penalty := (state->>'skipPenaltySeconds')::integer;
  elsif p_action = 'surrender' then
    penalty := (state->>'surrenderPenaltySeconds')::integer;
  end if;

  insert into madzone.game_stage_actions
    values (p_game, crew, p_request, p_stage, actor, p_action, penalty, accepted_at);
  perform madzone.record_game_audit(p_game, 'stage_' || p_action, crew, actor, p_stage, accepted_at,
    p_message => case when p_action = 'surrender' and state->>'channelPending'='true' then 'Второй канал не решён · +' || to_char(make_interval(secs => penalty), 'HH24:MI:SS')
      when p_action = 'surrender' and penalty > 0 then
      '+' || to_char(make_interval(secs => penalty), 'HH24:MI:SS') || ' · Кодов до порога ' ||
      ((state->>'threshold')::integer - (state->>'found')::integer - (state->>'skipped')::integer - (state->>'credited')::integer)::text
      when penalty > 0 then '+' || (penalty / 60)::text || ' мин' end);
  if p_action = 'skip_code' then
    update madzone.room_progress p set revision = p.revision + 1 where p.game_id = p_game and p.team_id = crew;
  else
    select min(s.position) into next_stage from madzone.game_stages s where s.game_id = p_game and s.position > p_stage;
    update madzone.room_progress p set
      stage_position = coalesce(next_stage, p.stage_position), stage_started_at = clock.effective_at,
      finished_at = case when next_stage is null then accepted_at end, revision = p.revision + 1
      where p.game_id = p_game and p.team_id = crew;
  end if;
  return 'ok';
end;
$function$;
