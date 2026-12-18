-- Keep official snapshots, confirmations and season points separate from the live board.
-- game_results_workspace already checks the caller's operator assignment or locked roster.
create or replace function public.game_results_workspace(game uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  snapshot jsonb := madzone.game_results_workspace(game);
  clock record;
  finishers jsonb;
  remaining jsonb;
  own_team uuid;
begin
  if snapshot is null or snapshot->>'state' in ('waiting','confirmed') then return snapshot; end if;
  if snapshot->>'state'='pending' and (snapshot->>'canOperate')::boolean then
    snapshot := snapshot || jsonb_build_object('reviewOpen', exists (
      select 1 from madzone.game_result_revisions r where r.game_id=game
    ));
  end if;
  if not exists (select 1 from madzone.games g where g.id=game and g.published and g.moderated_at is null)
    then return snapshot; end if;

  select * into clock from madzone.game_clock(game,statement_timestamp());
  select s.team_id into own_team from madzone.game_starters s
    join madzone.game_entries e on e.game_id=s.game_id and e.team_id=s.team_id and e.locked_at is not null
    where s.game_id=game and s.player_id=(select auth.uid());

  if (snapshot->>'canOperate')::boolean then
    finishers := snapshot->'standings';
  else
    select madzone.game_stage_result_details(game,coalesce(jsonb_agg(jsonb_build_object(
      'teamId',f.team_id,'name',f.team_name,'place',f.place,'elapsedSeconds',f.elapsed_seconds)
      order by f.place,lower(f.team_name),f.team_id),'[]'::jsonb))
    into finishers from madzone.live_game_result_standings(game,clock.started_at) f;
  end if;

  -- Positions need not be consecutive. Include locked crews even if no phone has
  -- opened the room yet. Only expose counts, never tasks, coordinates or answers.
  with progress as (
    select e.team_id,t.name,
      (select count(*) from madzone.game_stages s where s.game_id=game and s.position<p.stage_position) as completed,
      (select count(*) from madzone.room_finds f
        join madzone.game_codes c on c.game_id=f.game_id and c.code=f.code
        where f.game_id=e.game_id and f.team_id=e.team_id and c.stage_position=p.stage_position and not c.is_bonus) as found
    from madzone.game_entries e join madzone.teams t on t.id=e.team_id
    left join madzone.room_progress p on p.game_id=e.game_id and p.team_id=e.team_id
    where e.game_id=game and e.locked_at is not null and p.finished_at is null
      and not exists (select 1 from madzone.game_disqualifications d where d.game_id=e.game_id and d.team_id=e.team_id)
  ), positions as (
    select progress.*,jsonb_array_length(finishers) + rank() over (order by completed desc,progress.found desc) as place
    from progress
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'teamId',team_id,'name',name,'completed',completed,'found',positions.found,
    'place',case when snapshot->>'state'='running' then place end))
    order by place,lower(name),team_id),'[]'::jsonb) into remaining from positions;

  return snapshot || jsonb_build_object('standings',finishers,'onRoute',remaining,
    'ownTeamId',own_team,'paused',clock.phase='paused',
    'stageCount',(select count(*) from madzone.game_stages s where s.game_id=game));
end $$;

-- Reuse the Mini App's checked chat, starter, game and JWT context. The in-room
-- table needs neither the dispatcher's private reasons nor moderation controls.
do $$
declare
  body text := pg_get_functiondef('public.telegram_mini_room(bigint,uuid,uuid,text,jsonb)'::regprocedure);
  anchor text := 'when ''game_room'' then result := public.game_room(p_game);';
begin
  if strpos(body,anchor)=0 then raise exception 'missing mini room hook'; end if;
  execute replace(body,anchor,anchor || $hook$
    when 'game_results_workspace' then result := public.game_results_workspace(p_game)
      - 'disqualified' - 'reviewOpen' - 'canOperate' - 'canConfirm';$hook$);
end $$;
